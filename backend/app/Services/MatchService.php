<?php

namespace App\Services;

use Exception;
use App\Models\BoxingMatch;
use App\Models\Grade;
use Illuminate\Validation\ValidationException;
use Illuminate\Support\Carbon;
use \Illuminate\Support\Collection;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use App\Repositories\Interfaces\MatchRepositoryInterface;
use App\Repositories\Interfaces\CommentRepositoryInterface;
use App\Repositories\Interfaces\TitleMatchRepositoryInterface;
use App\Repositories\Interfaces\WinLossPredictionRepositoryInterface;
use App\Repositories\Interfaces\GradeRepositoryInterface;
use App\Repositories\Interfaces\WeightDivisionRepositoryInterface;
use App\Repositories\Interfaces\MatchBoxerSnapshotInterface;
use App\Repositories\Interfaces\BoxerTitleSnapshotInterface;
use App\Repositories\Interfaces\TitleRepositoryInterface;
use App\Services\TitleMatchService;
use App\Services\MatchBoxerSnapshotService;
use Illuminate\Database\QueryException;
use App\Exceptions\NonAdministratorException;


// TODO MatchServiceを廃止しよう(refactor)
/**
 * !単一役割の原則に忠実に・・・
 * !試合結果を登録する役割をもつStoreMatchResultService
 * !試合結果に伴ってBoxerTitleSnapshotを登録、更新するBoxerTittleSnapshotServiceを作成する
 * ?serviceクラスが増える事はあまり問題にならない、それよりもモックのしやすさを考慮するべき
 * ?このままだと見ての通りMatchServiceクラスの依存注入が多すぎてテスト時にモックを作れない
 */
class MatchService
{

  public function __construct(
    protected TitleMatchService $titleMatchService,
    protected MatchBoxerSnapshotService $matchBoxerSnapshotService,
    protected MatchRepositoryInterface $matchRepository,
    protected CommentRepositoryInterface $commentRepository,
    protected TitleMatchRepositoryInterface $titleMatchRepository,
    protected WinLossPredictionRepositoryInterface $predictionRepository,
    protected GradeRepositoryInterface $gradeRepository,
    protected WeightDivisionRepositoryInterface $weightRepository,
    protected MatchBoxerSnapshotInterface $MatchBoxerSnapshotRepository,
    protected BoxerTitleSnapshotInterface $BoxerTitleSnapshotRepository,
    protected TitleRepositoryInterface $TitleRepository,
  ) {}

  /**
   * 試合データの保存
   * errorCode 50 titleMatchesテーブルへの登録が失敗
   * errorCode 51 matchesテーブルへの登録が失敗
   * @param array $matchDataForStore
   *  [
   *    'match_date' => '2023-10-18',
   *    'red_boxer_id' => 45,
   *    'blue_boxer_id' => 43,
   *    'grade' => 'タイトルマッチ',
   *    'country' => 'Mexico',
   *    'venue' => '会場',
   *    'weight' => 'クルーザー',
   *    'titles' => [
   *        0 => 'WBC暫定',
   *        1 => 'WBO暫定',
   *     ],
   *  ]
   *
   * @return void
   */
  public function storeMatch(array $requestMatchData)
  {
    DB::beginTransaction();
    try {
      [$organizationsNameArray, $formattedMatchData] = $this->formatMatchDataForStore($requestMatchData);

      $createdMatch = $this->matchRepository->createMatch($formattedMatchData);
      if (!$createdMatch) {
        throw new Exception("Can not create match", 51);
      }

      //? 試合時の選手の戦歴、保有ベルトのスナップショットをstore
      $isSuccessSnapshot = $this->matchBoxerSnapshotService->storeMatchBoxerSnapshot(["match_id" => $createdMatch['id'], "red_boxer_id" => $createdMatch['red_boxer_id'], "blue_boxer_id" => $createdMatch['blue_boxer_id']]);

      if (!$isSuccessSnapshot) {
        throw new Exception("Failed store snapshot data", 500);
      }

      $titleMatchesArray = $this->titleMatchService->formatForStoreToTitleMatchTable($createdMatch['id'], $organizationsNameArray);
      $isSuccessStoreTitleMatch = $this->titleMatchRepository->insertTitleMatch($titleMatchesArray);
      if (!$isSuccessStoreTitleMatch) {
        throw new Exception("Failed store title match", 50);
      }
    } catch (QueryException $e) {
      DB::rollBack();
      \Log::error("database error with create match or store title match data :" . $e->getMessage());
      throw new Exception("Unexpected error on database :" . $e->getMessage(), 500);
    } catch (Exception $e) {
      DB::rollBack();
      throw new Exception("Failed create match or store title match data :" . $e->getMessage(), 500);
    }

    DB::commit();
  }


  /**
   * @param array $matchData match data before format
   * @return array [$organizationsNameArray, $formattedMatchArray] organizationsName array & formatted match data for store
   */
  private function formatMatchDataForStore(array $matchData): array
  {

    $organizationsNameArray = $this->extractOrganizationsArray($matchData);



    $grade = $matchData['grade'];
    $gradeId = $this->gradeRepository->getGradeId($grade);
    $weight = $matchData['weight'];
    $weightId = $this->weightRepository->getWeightId($weight);

    unset($matchData['weight'], $matchData['grade'], $matchData['titles']);

    $formattedMatchData = array_merge($matchData, ["grade_id" => $gradeId], ["weight_id" => $weightId]);

    return [$organizationsNameArray, $formattedMatchData];
  }

  /**
   * 試合一覧の取得
   * errorCode 41 admin認証なし
   * @param string|null range
   * @return Collection $matches
   */
  public function getMatchesExecute(string|null $range)
  {

    if ($range == "all") {
      /** @var \App\Models\User $user */
      $user = Auth::user();
      if ($user->isAdmin()) {
        $matches = $this->matchRepository->getAllMatches();
      } else {
        throw NonAdministratorException::create();
      }
    } else if ($range == "past") {
      $matches = $this->matchRepository->getPastMatches();
    } else {
      $matches = $this->matchRepository->getMatches();
    }

    $matchesSnapshot = $this->getMatchDataSnapshot($matches);

    return $matchesSnapshot;
  }


  /**
   * ?試合のスナップショットの取得
   * @param Collection $matches
   */
  public function getMatchDataSnapshot($matches)
  {
    return $matches->map($this->withMatchDataSnapshot(...));
  }

  /**
   * 一覧取得と単一取得で共通の戦績・タイトルのスナップショットを設定する。
   */
  public function withMatchDataSnapshot(BoxingMatch $match): BoxingMatch
  {
    $match->boxerRecordSnapshot = $this->MatchBoxerSnapshotRepository->getMatchBoxerSnapshot($match->id);
    $match->titleSnapshot = $this->BoxerTitleSnapshotRepository->getTitleSnapshot($match->id);

    return $match;
  }

  /**
   * 試合グレードと日本時間の試合日から採点の予定ラウンド数と受付時刻を求める。
   */
  public function getScorecardSettings(BoxingMatch $match): array
  {
    $timezone = 'Asia/Tokyo';
    $opensAt = Carbon::parse($match->match_date, $timezone)->startOfDay()->toImmutable();

    return [
      'scheduledRounds' => $this->scheduledRounds($match->getGrade?->grade),
      'opensAt' => $opensAt->toIso8601String(),
      'closesAt' => $opensAt->addDays(8)->toIso8601String(),
      'serverNow' => Carbon::now($timezone)->format('Y-m-d\TH:i:s.vP'),
    ];
  }

  private function scheduledRounds(?string $grade): ?int
  {
    return match ($grade) {
      '4R' => 4,
      '6R' => 6,
      '8R' => 8,
      '10R' => 10,
      '12R', 'タイトルマッチ' => 12,
      default => null,
    };
  }

  /** 採点提出と同じ試合行をロックし、試合情報とタイトルを一括で更新する。 */
  public function updateMatch(int $matchId, array $updateMatchData): void
  {
    DB::transaction(function () use ($matchId, $updateMatchData) {
      $match = BoxingMatch::query()->lockForUpdate()->findOrFail($matchId);
      $titles = $updateMatchData['titles'] ?? null;
      unset($updateMatchData['titles']);

      $this->applyMatchChanges($match, $updateMatchData);
      if ($match->isDirty()) {
        $match->save();
      }
      if ($titles !== null) {
        $this->titleMatchService->updateTitleMatchExecute($matchId, $titles);
      }
    });
  }

  /** 変更前後のどちらかで受付が始まる場合、選手と予定数の変更を禁止する。 */
  private function applyMatchChanges(BoxingMatch $match, array $data): void
  {
    if (isset($data['match_date'])) {
      $data['match_date'] = Carbon::parse($data['match_date'], 'Asia/Tokyo')->toDateString();
    }
    if (isset($data['weight'])) {
      $data['weight_id'] = $this->weightRepository->getWeightId($data['weight']);
      unset($data['weight']);
    }
    if (isset($data['grade'])) {
      $grade = Grade::query()->where('grade', $data['grade'])->first();
      if (!$grade) {
        throw ValidationException::withMessages(['grade' => '試合グレードが見つかりません。']);
      }
      $data['grade_id'] = $grade->id;
      unset($data['grade']);
    }

    $today = Carbon::today('Asia/Tokyo')->toDateString();
    $started = $match->scorecard_started || $match->match_date <= $today;
    $match->fill($data);
    if (!$started && $match->match_date > $today) {
      return;
    }

    foreach (['red_boxer_id', 'blue_boxer_id'] as $field) {
      if ($match->isDirty($field)) {
        throw ValidationException::withMessages([$field => '採点受付開始後は出場選手とコーナーを変更できません。']);
      }
    }
    if ($match->isDirty('grade_id')) {
      $previous = Grade::find($match->getOriginal('grade_id'));
      if ($this->scheduledRounds($previous?->grade) !== $this->scheduledRounds($match->getGrade?->grade)) {
        throw ValidationException::withMessages(['grade' => '採点受付開始後は予定ラウンド数を変更できません。']);
      }
    }

    // 延期後は試合日だけでは開始済みと判別できない。締切後や再延期でも解除しない。
    if ($match->match_date > $today) {
      $match->scorecard_started = true;
    }
  }

  /**
   * @param array $matchDataForStore
   *  [
   *    'match_date' => '2023-10-18',
   *    'red_boxer_id' => 45,
   *    'blue_boxer_id' => 43,
   *    'grade' => 'タイトルマッチ',
   *    'country' => 'Mexico',
   *    'venue' => '会場',
   *    'weight' => 'クルーザー',
   *    'titles' => [
   *        0 => 'WBC暫定',
   *        1 => 'WBO暫定',
   *     ],
   *  ]
   *
   * @return  array organizationsNameArray
   */
  protected function extractOrganizationsArray(array $matchDataForStore): array
  {
    if (array_key_exists('titles', $matchDataForStore)) {
      $organizationsArray = $matchDataForStore['titles'];
    } else {
      \Log::error("Titles(organizations) is not exists in match data");
      throw new Exception("titles(organizations) is not exists in match data", 406);
    }
    return $organizationsArray;
  }


  /**
   * 試合データ削除の実行メソッド
   * @errorCode 44 targetの試合データがない
   * @param int $matchId
   * @return void
   */
  public function deleteMatchExecute(int $matchId): void
  {
    if (!$this->matchRepository->isMatch($matchId)) {
      throw new Exception("Can not found match to delete", 44);
    }
    DB::beginTransaction();
    try {
      $this->titleMatchRepository->deleteTitleMatch($matchId);
      $this->commentRepository->deleteAllCommentOnMatch($matchId);
      $this->predictionRepository->deletePredictionOnMatch($matchId);
      // WinLossPredictionRepository::delete($matchId);
      $this->matchRepository->deleteMatch($matchId);
    } catch (QueryException $e) {
      DB::rollBack();
      \Log::error("database error with delete match : " . $e->getMessage());
      throw new Exception("Unexpected error on database :" . $e->getMessage());
    } catch (Exception $e) {
      DB::rollBack();
      throw new Exception("Failed delete match :" . $e->getMessage());
    }

    DB::commit();
  }

  public function isMatchDateInPastOrToday(int $matchId): bool
  {
    $match = $this->matchRepository->getMatchById($matchId);
    $matchDate = strtotime($match['match_date']);
    $nowDate = strtotime('now');

    return $nowDate > $matchDate;
  }

  // public function matchPredictionCountUpdate(int $matchId, string $prediction): void
  // {
  //   $match = $this->matchRepository->getMatchById($matchId);
  //   if (!$match) {
  //     throw new Exception("Match not found", 404);
  //   }
  //   if ($prediction == "red") {
  //     $match->increment("count_red");
  //   } else if ($prediction == "blue") {
  //     $match->increment("count_blue");
  //   }
  //   $match->save();
  // }
}
