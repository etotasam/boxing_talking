<?php

namespace App\Services;

use App\Exceptions\ScorecardConflictException;
use App\Models\BoxingMatch;
use App\Models\MatchScorecard;
use App\Models\User;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

final class ScorecardSubmissionService
{
    private const RULE_VERSION = 1;

    public function __construct(
        private readonly MatchService $matches,
        private readonly ScorecardCalculatorV1 $calculator,
    ) {}

    /**
     * 認証済みの本人の採点を確定し、再編集用の非表示明細を含めて返す。
     * 初回は version に null、再提出は取得時の更新番号を指定する。
     *
     * @throws ScorecardConflictException 予定数、更新番号、採点方式が一致しない場合
     * @throws InvalidArgumentException 受付期間外、予定数不明、採点入力が不正な場合
     */
    public function submit(
        User $user,
        int $matchId,
        ?int $version,
        int $scoringRuleVersion,
        int $scheduledRounds,
        array $rounds,
        ?array $finish,
    ): MatchScorecard {
        if ($scoringRuleVersion !== self::RULE_VERSION) {
            throw new ScorecardConflictException('scoringRuleVersion');
        }

        return DB::transaction(function () use ($user, $matchId, $version, $scheduledRounds, $rounds, $finish) {
            $match = BoxingMatch::query()->lockForUpdate()->findOrFail($matchId);
            $submittedAt = $this->checkAcceptance($match, $scheduledRounds);
            $score = $this->calculator->calculate($scheduledRounds, $rounds, $finish);

            $card = $this->saveCard($user, $matchId, $version, [
                'submitted_at' => $submittedAt,
                'result' => $score['result'],
                'finish_round' => $score['finishRound'],
                'finish_reason' => $score['finishReason'],
            ]);

            // 決着回を未採点に戻す場合もその回まで置換し、以後の既存明細は復元用に残す。
            if ($version !== null) {
                $card->rounds()->where('round_number', '<=', $score['finishRound'] ?? $scheduledRounds)->delete();
            }
            $card->rounds()->createMany(array_map($this->roundAttributes(...), $score['rounds']));

            return $card->load('rounds');
        });
    }

    /** ロック待ちによる締切超過を防ぐため、ロック取得後の時刻で判定する。 */
    private function checkAcceptance(BoxingMatch $match, int $scheduledRounds): Carbon
    {
        if ($match->getGrade === null) {
            throw new InvalidArgumentException('scheduledRounds');
        }
        $settings = $this->matches->getScorecardSettings($match);
        if ($settings['scheduledRounds'] === null) {
            throw new InvalidArgumentException('scheduledRounds');
        }
        if ($settings['scheduledRounds'] !== $scheduledRounds) {
            throw new ScorecardConflictException('scheduledRounds');
        }

        $now = Carbon::parse($settings['serverNow']);
        if ($now->lt($settings['opensAt']) || $now->gte($settings['closesAt'])) {
            throw new InvalidArgumentException('submissionWindow');
        }

        return $now;
    }

    /** 初回は一意制約、再提出は本人・試合・更新番号・採点方式を条件にして上書きを防ぐ。 */
    private function saveCard(User $user, int $matchId, ?int $version, array $attributes): MatchScorecard
    {
        if ($version === null) {
            try {
                return $user->scorecards()->create($attributes + [
                    'match_id' => $matchId,
                    'version' => 1,
                    'scoring_rule_version' => self::RULE_VERSION,
                ]);
            } catch (UniqueConstraintViolationException $error) {
                throw new ScorecardConflictException('version', previous: $error);
            }
        }

        $card = $user->scorecards()->where('match_id', $matchId);
        $updated = (clone $card)->where('version', $version)
            ->where('scoring_rule_version', self::RULE_VERSION)
            ->increment('version', 1, $attributes);
        if ($updated !== 1) {
            throw new ScorecardConflictException('version');
        }

        return $card->firstOrFail();
    }

    private function roundAttributes(array $round): array
    {
        $input = $round['input'];

        return [
            'round_number' => $round['round'],
            'winner' => $input['winner'],
            'red_knockdowns' => $input['red']['knockdowns'],
            'blue_knockdowns' => $input['blue']['knockdowns'],
            'red_deductions' => $input['red']['deductions'],
            'blue_deductions' => $input['blue']['deductions'],
            'manual_loser_score' => $input['manualLoserScore'] ?? null,
            'red_score' => $round['final']['red'],
            'blue_score' => $round['final']['blue'],
        ];
    }
}
