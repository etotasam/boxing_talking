<?php

namespace Tests\Feature\Database;

use App\Models\Boxer;
use App\Models\BoxingMatch;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class MatchScorecardMigrationTest extends TestCase
{
    use RefreshDatabase;

    public function testPhysicalDeletesCascadeOnlyToRelatedRows(): void
    {
        [$other] = $this->createCard();
        foreach (['users' => 'user_id', 'boxing_matches' => 'match_id', 'match_scorecards' => 'id'] as $table => $key) {
            [$card] = $this->createCard();
            DB::table($table)->where('id', $card[$key])->delete();
            $this->assertDatabaseMissing('match_scorecards', ['id' => $card['id']]);
            $this->assertDatabaseMissing('match_scorecard_rounds', ['match_scorecard_id' => $card['id']]);
            $this->assertDatabaseHas('match_scorecards', ['id' => $other['id']]);
            $this->assertDatabaseHas('match_scorecard_rounds', ['match_scorecard_id' => $other['id']]);
        }
    }

    public function testDuplicateSubmissionIsRejected(): void
    {
        [$card] = $this->createCard();
        unset($card['id']);
        $this->expectException(UniqueConstraintViolationException::class);
        DB::table('match_scorecards')->insert($card);
    }

    public function testDuplicateRoundIsRejected(): void
    {
        [, $round] = $this->createCard();
        $this->expectException(UniqueConstraintViolationException::class);
        DB::table('match_scorecard_rounds')->insert($round);
    }

    /** APIを経由しない書き込みでも範囲外の回番号・カウント・手動点を拒否する。 */
    public function testDatabaseRejectsInvalidRoundInputs(): void
    {
        [, $round] = $this->createCard();
        $table = 'match_scorecard_rounds';
        $row = DB::table($table)->where('match_scorecard_id', $round['match_scorecard_id']);
        foreach ([
            ['round_number' => 0],
            ['red_knockdowns' => 4],
            ['blue_knockdowns' => 4],
            ['red_deductions' => 4],
            ['blue_deductions' => 4],
            ['manual_loser_score' => 5],
            ['manual_loser_score' => 10],
        ] as $invalid) {
            try {
                DB::table($table)->insert($invalid + ['round_number' => 2] + $round);
                $this->fail('範囲外の登録を許可しました ' . json_encode($invalid));
            } catch (QueryException $error) {
                $this->assertStringContainsString('scorecard_round_inputs', $error->getMessage());
            }
            try {
                $row->update($invalid);
                $this->fail('範囲外の更新を許可しました ' . json_encode($invalid));
            } catch (QueryException $error) {
                $this->assertStringContainsString('scorecard_round_inputs', $error->getMessage());
            }
        }
        $this->assertDatabaseHas($table, $round);
    }

    public function testRollbackAndReapplyOnInMemoryDatabase(): void
    {
        if (DB::connection()->getDatabaseName() !== ':memory:') {
            $this->markTestSkipped('テーブルの再作成はインメモリDBに限定する。');
        }
        $cards = require database_path('migrations/2026_12_29_000001_create_match_scorecards_table.php');
        $rounds = require database_path('migrations/2026_12_29_000002_create_match_scorecard_rounds_table.php');
        $constraints = require database_path('migrations/2026_12_29_000004_constrain_match_scorecard_round_inputs.php');
        $this->createCard();
        $constraints->down();
        $rounds->down();
        $cards->down();
        $this->assertFalse(Schema::hasTable('match_scorecard_rounds'));
        $this->assertFalse(Schema::hasTable('match_scorecards'));
        $cards->up();
        $rounds->up();
        $constraints->up();
        [$card] = $this->createCard();
        $this->assertDatabaseHas('match_scorecards', [
            'id' => $card['id'], 'version' => 1, 'scoring_rule_version' => 1,
            'finish_round' => null, 'finish_reason' => null,
        ]);
    }

    private function createCard(): array
    {
        [$red, $blue] = Boxer::factory()->count(2)->create();
        $match = BoxingMatch::factory()->create([
            'red_boxer_id' => $red->id, 'blue_boxer_id' => $blue->id,
            'grade_id' => null, 'weight_id' => null,
        ]);
        $card = [
            'user_id' => User::factory()->create()->id,
            'match_id' => $match->id,
            'submitted_at' => now(),
            'result' => 'red',
        ];
        $card['id'] = DB::table('match_scorecards')->insertGetId($card);
        $round = [
            'match_scorecard_id' => $card['id'], 'round_number' => 1, 'winner' => 'red',
            'red_knockdowns' => 0, 'blue_knockdowns' => 0,
            'red_deductions' => 0, 'blue_deductions' => 0,
            'red_score' => 10, 'blue_score' => 9,
        ];
        DB::table('match_scorecard_rounds')->insert($round);

        return [$card, $round];
    }
}
