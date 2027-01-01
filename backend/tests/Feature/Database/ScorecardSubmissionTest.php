<?php

namespace Tests\Feature\Database;

use App\Exceptions\ScorecardConflictException;
use App\Models\Boxer;
use App\Models\BoxingMatch;
use App\Models\MatchScorecardRound;
use App\Models\User;
use App\Services\ScorecardSubmissionService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use RuntimeException;
use Tests\TestCase;

final class ScorecardSubmissionTest extends TestCase
{
    use RefreshDatabase;

    private ScorecardSubmissionService $service;
    private User $user;
    private BoxingMatch $match;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(Carbon::parse('2026-12-30T00:00:00+09:00'));
        $this->service = app(ScorecardSubmissionService::class);
        $this->user = User::factory()->create();
        [$red, $blue] = Boxer::factory()->count(2)->create();
        $this->match = BoxingMatch::factory()->create([
            'red_boxer_id' => $red->id,
            'blue_boxer_id' => $blue->id,
            'match_date' => '2026-12-30',
            'grade_id' => DB::table('grades')->insertGetId(['grade' => '4R']),
            'weight_id' => null,
        ]);
    }

    /** 両色の同点・逆転で優勢側を保ち、再提出時は手動点を自動に戻せる。 */
    public function testStoresNormalizedRoundsAndReplacesOnlyTheOwnersSubmission(): void
    {
        $rows = $this->rounds();
        foreach ($rows as $i => $row) {
            $winner = $i < 2 ? 'red' : 'blue';
            $rows[$i]['winner'] = $winner;
            $rows[$i][$winner]['deductions'] = 1 + $i % 2;
        }
        $rows[0]['blue']['knockdowns'] = 1;
        $rows[0]['manualLoserScore'] = 9;
        $rows[2]['red']['knockdowns'] = 1;
        $rows[2]['manualLoserScore'] = 9;
        $card = $this->service->submit($this->user, $this->match->id, null, 1, 4, $rows, null);
        $this->assertSame('draw', $card->result);
        $this->assertSame(1, $card->version);
        $this->assertSame(1, $card->scoring_rule_version);
        $fields = ['winner', 'red_knockdowns', 'blue_knockdowns', 'red_deductions', 'blue_deductions',
            'manual_loser_score', 'red_score', 'blue_score'];
        $this->assertSame([
            ['red', 0, 1, 1, 0, 9, 9, 9],
            ['red', 0, 0, 2, 0, null, 8, 9],
            ['blue', 1, 0, 0, 1, 9, 9, 9],
            ['blue', 0, 0, 0, 2, null, 9, 8],
        ], $card->fresh('rounds')->rounds->map(fn ($row) => array_values($row->only($fields)))->all());

        $other = User::factory()->create();
        $second = $this->service->submit($other, $this->match->id, null, 1, 4, $rows, null)->fresh('rounds');
        $rows[0]['manualLoserScore'] = 8;
        $rows[1]['winner'] = 'blue';
        $this->travelTo(Carbon::parse('2027-01-06T23:59:59+09:00'));
        $updated = $this->service->submit($this->user, $this->match->id, 1, 1, 4, $rows, null);
        $this->assertSame($card->id, $updated->id);
        $this->assertSame(2, $updated->version);
        $this->assertTrue($updated->submitted_at->equalTo(now()));
        $this->assertSame('blue', $updated->result);
        $this->assertCount(4, $updated->rounds);
        $this->assertNull($updated->rounds[0]->manual_loser_score);
        $this->assertSame(8, $updated->rounds[0]->blue_score);
        $this->assertSame('blue', $updated->rounds[1]->winner);
        $this->assertSame($second->toArray(), $second->fresh('rounds')->toArray());
    }

    /** 決着回だけを未採点に戻せる。決着後の明細は保持し、解除時は通常判定に戻す。 */
    public function testPreservesHiddenRoundsAndClearsFinish(): void
    {
        $rows = $this->rounds();
        $match = $this->match->id;
        $card = $this->service->submit($this->user, $match, null, 1, 4, $rows, null);
        $hidden = $card->rounds->slice(2)->values()->modelKeys();
        $finish = ['round' => 2, 'reason' => 'tko', 'result' => 'blue'];
        $scored = $this->service->submit($this->user, $match, 1, 1, 4, array_slice($rows, 0, 2), $finish);
        $this->assertSame('blue', $scored->result);
        $this->assertCount(4, $scored->rounds);
        $partial = $this->service->submit($this->user, $match, 2, 1, 4, [$rows[0]], $finish);
        $this->assertSame([1, 3, 4], $partial->rounds->pluck('round_number')->all());
        $this->assertSame($hidden, $partial->rounds->slice(1)->values()->modelKeys());

        $ko = ['round' => 1, 'reason' => 'ko', 'result' => 'blue'];
        $this->assertRejected(InvalidArgumentException::class, fn () =>
            $this->service->submit($this->user, $match, 3, 1, 4, [$rows[2]], $ko));
        $this->assertSame($partial->toArray(), $partial->fresh('rounds')->toArray());
        $early = $this->service->submit($this->user, $match, 3, 1, 4, [], $ko);
        $this->assertSame($hidden, $early->rounds->modelKeys());
        $this->assertSame(1, $early->finish_round);
        $this->assertSame('ko', $early->finish_reason);
        $this->assertSame('blue', $early->result);

        $restored = $this->service->submit($this->user, $match, 4, 1, 4, $rows, null);
        $this->assertSame('red', $restored->result);
        $this->assertNull($restored->finish_round);
        $this->assertNull($restored->finish_reason);
        $this->assertCount(4, $restored->rounds);
    }

    /** 受付期間外・予定数不明と、画面の予定数やルールの不一致は区別する。 */
    public function testRejectsClosedUnknownAndMismatchedSettings(): void
    {
        $submit = fn () => $this->service->submit($this->user, $this->match->id, null, 1, 4, $this->rounds(), null);
        foreach (['2026-12-29T14:59:59Z', '2027-01-06T15:00:00Z'] as $time) {
            $this->travelTo(Carbon::parse($time));
            $this->assertRejected(InvalidArgumentException::class, $submit);
        }
        $this->travelTo(Carbon::parse('2026-12-29T15:00:00Z'));
        $this->assertRejected(ScorecardConflictException::class, fn () =>
            $this->service->submit($this->user, $this->match->id, null, 2, 4, $this->rounds(), null));
        $this->match->update(['grade_id' => DB::table('grades')->insertGetId(['grade' => '6R'])]);
        $this->assertRejected(ScorecardConflictException::class, $submit);
        $this->match->update(['grade_id' => DB::table('grades')->insertGetId(['grade' => '未対応'])]);
        $this->assertRejected(InvalidArgumentException::class, $submit);
        $this->match->update(['grade_id' => null]);
        $this->assertRejected(InvalidArgumentException::class, $submit);
        $this->assertDatabaseCount('match_scorecards', 0);
    }

    /** 二重提出、別人の版、古い版、保存済みの未知の採点方式を上書きしない。 */
    public function testRejectsConflictsWithoutChangingSavedData(): void
    {
        $submit = fn (User $user, ?int $version) =>
            $this->service->submit($user, $this->match->id, $version, 1, 4, $this->rounds(), null);
        $submit($this->user, null);
        $this->assertRejected(ScorecardConflictException::class, fn () => $submit($this->user, null));
        $this->assertRejected(ScorecardConflictException::class, fn () => $submit(User::factory()->create(), 1));
        $card = $submit($this->user, 1);
        $this->assertRejected(ScorecardConflictException::class, fn () => $submit($this->user, 1));
        $this->assertSame($card->toArray(), $card->fresh('rounds')->toArray());
        $card->update(['scoring_rule_version' => 2]);
        $this->assertRejected(ScorecardConflictException::class, fn () => $submit($this->user, 2));
        $this->assertSame($card->toArray(), $card->fresh('rounds')->toArray());
    }

    /** 2件目の明細保存で例外が起きても、更新番号と置換前の明細が丸ごと残る。 */
    public function testRollsBackPartialReplacement(): void
    {
        $card = $this->service->submit($this->user, $this->match->id, null, 1, 4, $this->rounds(), null)->fresh('rounds');
        MatchScorecardRound::creating(static function (MatchScorecardRound $round) {
            if ($round->round_number === 2) {
                throw new RuntimeException('明細保存失敗');
            }
        });
        $rows = $this->rounds();
        $rows[0]['winner'] = 'blue';
        try {
            $this->service->submit($this->user, $this->match->id, 1, 1, 4, $rows, null);
            $this->fail('明細保存失敗を検出できませんでした');
        } catch (RuntimeException $error) {
            $this->assertSame('明細保存失敗', $error->getMessage());
        }
        $this->assertSame($card->toArray(), $card->fresh('rounds')->toArray());
    }

    private function rounds(): array
    {
        $counts = ['knockdowns' => 0, 'deductions' => 0];

        return array_map(fn ($round) => [
            'round' => $round, 'winner' => 'red', 'red' => $counts, 'blue' => $counts,
        ], range(1, 4));
    }

    private function assertRejected(string $type, callable $submit): void
    {
        try {
            $submit();
            $this->fail('提出が拒否されませんでした');
        } catch (InvalidArgumentException|ScorecardConflictException $error) {
            $this->assertInstanceOf($type, $error);
        }
    }
}
