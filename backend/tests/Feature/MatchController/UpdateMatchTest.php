<?php

namespace Tests\Feature\MatchController;

use Illuminate\Support\Carbon;
use Tests\TestCase;
use Illuminate\Foundation\Testing\RefreshDatabase;
use App\Exceptions\CustomErrorCodes;
use App\Helpers\TestHelper;
use App\Models\Boxer;
use App\Models\BoxingMatch;
use App\Models\Grade;
use App\Models\WeightDivision;
use App\Services\TitleMatchService;
use Database\Seeders\WeightDivisionSeeder;
use Database\Seeders\GradeSeeder;


class UpdateMatchTest extends TestCase
{

  use RefreshDatabase;


  /**
   * @var TitleMatchService|\Mockery\MockInterface $mockTitleMatchService
   */
  protected TitleMatchService $mockTitleMatchService;
  protected $boxerNames = ["boxer1", "boxer2"];
  protected $match;

  protected function setUp(): void
  {
    parent::setUp();
    $this->seed([
      WeightDivisionSeeder::class,
      GradeSeeder::class,
    ]);

    $this->mockTitleMatchService = \Mockery::mock(TitleMatchService::class);
    $this->travelTo(Carbon::parse('2026-12-30T00:00:00+09:00'));
    $this->match = BoxingMatch::factory()->create([
      'country' => 'Japan',
      'red_boxer_id' => Boxer::factory(),
      'blue_boxer_id' => Boxer::factory(),
      'match_date' => '2026-12-30',
      'grade_id' => Grade::where('grade', '6R')->firstOrFail()->id,
      'weight_id' => WeightDivision::where('weight', 'ヘビー')->firstOrFail()->id,
    ]);
  }

  private function mockSetUp()
  {
    $this->mockTitleMatchService->shouldReceive('updateTitleMatchExecute')->andReturn(null);
    $this->app->instance(TitleMatchService::class, $this->mockTitleMatchService);
  }

  /**
   * patch '/api/match' 時のboxing_matchesテーブルのupdate確認(それに伴うtitle_matchesテーブルの更新はモックしている)
   */
  public function testUpdateMatchFailedNoAdminUser()
  {
    $this->mockSetUp();

    $updateData = [
      'match_id' => $this->match->id,
      'country' => 'USA',
      'titles' => ['WBA']
    ];

    $response = $this->patch('/api/match', $updateData);
    $response->assertStatus(401);
    $this->assertDatabaseMissing('boxing_matches', ['country' => 'USA']);
  }

  /**
   * patch '/api/match' 時のboxing_matchesテーブルのupdate確認(それに伴うtitle_matchesテーブルの更新はモックしている)
   */
  public function testUpdateMatchWithOnlyTitlesData()
  {
    $this->mockSetUp();

    $updateData = [
      'match_id' => $this->match->id,
      'titles' => ['WBA', 'WBO']
    ];
    //adminユーザーとして実行
    $this->actingAs(TestHelper::createAdminUser());

    $response = $this->patch('/api/match', $updateData);
    // $response->dump();
    $response->assertStatus(200);
  }

  /**
   * patch '/api/match' 時のboxing_matchesテーブルのupdate確認(それに伴うtitle_matchesテーブルの更新はモックしている)
   */
  public function testUpdateMatchWithBothData()
  {
    $this->mockSetUp();

    $updateData = [
      'match_id' => $this->match->id,
      'country' => 'USA',
      'titles' => ['WBA']
    ];
    //adminユーザーとして実行
    $this->actingAs(TestHelper::createAdminUser());

    $response = $this->patch('/api/match', $updateData);
    $response->assertStatus(200);
    $this->assertDatabaseHas('boxing_matches', ['country' => 'USA']);
  }

  /**
   * 試合会場が文字数制限を超えた時は専用のエラーコードを返す
   */
  public function testUpdateMatchReturnsVenueTooLongErrorCode()
  {
    $this->actingAs(TestHelper::createAdminUser());

    $updateData = [
      'match_id' => $this->match->id,
      'venue' => '123456789012345678901'
    ];

    $response = $this->patch('/api/match', $updateData);

    $response
      ->assertStatus(422)
      ->assertJson([
        'success' => false,
        'errorCode' => CustomErrorCodes::MATCH_VENUE_TOO_LONG,
      ]);
    $this->assertDatabaseMissing('boxing_matches', ['venue' => $updateData['venue']]);
  }

  /** 日本時間の開始直前は変更可能で、開始時刻から締切後も両コーナーと予定数を固定する。 */
  public function testLocksBoxersAndRoundsFromMidnightInJapan(): void
  {
    $this->actingAs(TestHelper::createAdminUser());
    $this->travelTo(Carbon::parse('2026-12-29T14:59:59Z'));
    $next = Boxer::factory()->create();
    $this->updateMatch(['redBoxerId' => $next->id, 'grade' => '4R'])->assertOk();
    $this->match->refresh();
    $this->assertSame($next->id, $this->match->red_boxer_id);
    $this->assertSame('4R', $this->match->getGrade->grade);
    $this->updateMatch(['grade' => '6R'])->assertOk();

    $this->travelTo(Carbon::parse('2026-12-29T15:00:00Z'));
    $this->mockTitleMatchService->shouldNotReceive('updateTitleMatchExecute');
    $this->app->instance(TitleMatchService::class, $this->mockTitleMatchService);
    $replacement = Boxer::factory()->create();
    $this->updateMatch(['redBoxerId' => $replacement->id])->assertUnprocessable();
    $this->updateMatch(['blueBoxerId' => $replacement->id])->assertUnprocessable();
    $this->updateMatch([
      'redBoxerId' => $this->match->blue_boxer_id,
      'blueBoxerId' => $next->id,
    ])->assertUnprocessable();
    $this->updateMatch(['grade' => '4R', 'country' => 'USA', 'titles' => ['WBA']])
      ->assertUnprocessable()->assertJsonStructure(['message' => ['grade']]);

    $this->travelTo(Carbon::parse('2027-01-07T00:00:00+09:00'));
    $this->updateMatch(['grade' => '4R'])->assertUnprocessable();
    $this->updateMatch(['blueBoxerId' => $replacement->id])->assertUnprocessable();
    $this->assertDatabaseHas('boxing_matches', [
      'id' => $this->match->id, 'red_boxer_id' => $next->id,
      'blue_boxer_id' => $this->match->blue_boxer_id, 'country' => 'Japan',
      'grade_id' => Grade::where('grade', '6R')->firstOrFail()->id,
    ]);
  }

  /** 同じIDの再送、12Rとタイトルマッチ間の変更、会場変更は引き続き受け付ける。 */
  public function testAllowsEquivalentSettings(): void
  {
    $this->actingAs(TestHelper::createAdminUser());
    $this->match->update(['grade_id' => Grade::where('grade', '12R')->firstOrFail()->id]);
    $this->updateMatch([
      'redBoxerId' => (string) $this->match->red_boxer_id,
      'blueBoxerId' => $this->match->blue_boxer_id,
      'venue' => '大阪',
      'grade' => 'タイトルマッチ',
    ])->assertOk();
    $this->match->refresh();
    $this->assertSame('大阪', $this->match->venue);
    $this->assertSame('タイトルマッチ', $this->match->getGrade->grade);
    $this->updateMatch(['grade' => '12R'])->assertOk();
    $this->updateMatch(['grade' => '未登録'])->assertUnprocessable();
  }

  /** 開始前の延期では固定せず、繰り上げで受付が始まる更新では変更後の試合日も判定する。 */
  public function testChecksBothDatesWhenRescheduling(): void
  {
    $this->actingAs(TestHelper::createAdminUser());
    $this->travelTo(Carbon::parse('2026-12-20T12:00:00+09:00'));
    $this->updateMatch(['matchDate' => '2027-01-05', 'grade' => '4R'])->assertOk();
    $this->assertFalse($this->match->refresh()->scorecard_started);
    $this->updateMatch(['matchDate' => '2026-12-20', 'grade' => '6R'])->assertUnprocessable();
    $this->updateMatch(['matchDate' => '2026-12-19', 'redBoxerId' => Boxer::factory()->create()->id])
      ->assertUnprocessable();
    $this->assertSame('2027-01-05', $this->match->refresh()->match_date);
    $this->updateMatch(['matchDate' => '2026-12-20'])->assertOk();
    $this->updateMatch(['grade' => '6R'])->assertUnprocessable();
  }

  /** 提出がなくても、開始後の延期や再延期で固定を解除できない。 */
  public function testPreservesLockAcrossPostponements(): void
  {
    $this->actingAs(TestHelper::createAdminUser());
    $this->updateMatch(['matchDate' => '2027-01-05', 'grade' => '4R'])->assertUnprocessable();
    $this->assertSame('2026-12-30', $this->match->refresh()->match_date);
    $this->updateMatch(['matchDate' => '2027-01-05'])->assertOk();
    $this->updateMatch(['matchDate' => '2027-02-10', 'scorecardStarted' => false])->assertOk();
    $this->match->refresh();
    $this->assertTrue($this->match->scorecard_started);
    $this->assertArrayNotHasKey('scorecard_started', $this->match->toArray());
    $this->updateMatch(['grade' => '4R'])->assertUnprocessable();
    $this->updateMatch(['redBoxerId' => Boxer::factory()->create()->id])->assertUnprocessable();
    $this->getJson("/api/match/{$this->match->id}/show")->assertOk()
      ->assertJsonPath('scorecard.opensAt', '2027-02-10T00:00:00+09:00');
  }

  /** タイトルの更新失敗で試合日・受付開始記録も一緒に戻る。 */
  public function testTitleFailureRollsBackPostponement(): void
  {
    $this->actingAs(TestHelper::createAdminUser());
    $this->mockTitleMatchService->shouldReceive('updateTitleMatchExecute')->once()
      ->andThrow(new \RuntimeException('タイトル更新失敗'));
    $this->app->instance(TitleMatchService::class, $this->mockTitleMatchService);
    $this->updateMatch(['matchDate' => '2027-01-05', 'titles' => ['WBA']])->assertStatus(500);
    $this->assertSame('2026-12-30', $this->match->refresh()->match_date);
    $this->assertFalse($this->match->scorecard_started);
  }

  private function updateMatch(array $changes): \Illuminate\Testing\TestResponse
  {
    return $this->patchJson('/api/match', ['matchId' => $this->match->id] + $changes);
  }
}
