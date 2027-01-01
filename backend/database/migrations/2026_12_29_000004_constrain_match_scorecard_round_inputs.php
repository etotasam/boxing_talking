<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /** 採点の組み合わせは計算クラスで判定し、各入力の範囲はDBでも保証する。 */
    public function up(): void
    {
        if (DB::getDriverName() === 'sqlite') {
            // SQLiteは既存テーブルへのCHECK追加に対応しないため、登録と更新の両方を検査する。
            $condition = $this->validInputs('NEW.');
            foreach (['insert', 'update'] as $action) {
                DB::unprepared("CREATE TRIGGER scorecard_round_inputs_{$action}
                    BEFORE {$action} ON match_scorecard_rounds
                    WHEN NOT ({$condition}) OR typeof(NEW.round_number) <> 'integer'
                    BEGIN SELECT RAISE(ABORT, 'scorecard_round_inputs'); END");
            }
            return;
        }

        DB::statement('ALTER TABLE match_scorecard_rounds ADD CONSTRAINT scorecard_round_inputs CHECK ('
            . $this->validInputs('') . ')');
    }

    /** 追加した入力制約のみを解除する。 */
    public function down(): void
    {
        if (DB::getDriverName() === 'sqlite') {
            DB::statement('DROP TRIGGER scorecard_round_inputs_insert');
            DB::statement('DROP TRIGGER scorecard_round_inputs_update');
            return;
        }

        DB::statement('ALTER TABLE match_scorecard_rounds DROP CHECK scorecard_round_inputs');
    }

    private function validInputs(string $prefix): string
    {
        return "{$prefix}round_number BETWEEN 1 AND 255
            AND {$prefix}red_knockdowns IN (0, 1, 2, 3)
            AND {$prefix}blue_knockdowns IN (0, 1, 2, 3)
            AND {$prefix}red_deductions IN (0, 1, 2, 3)
            AND {$prefix}blue_deductions IN (0, 1, 2, 3)
            AND ({$prefix}manual_loser_score IS NULL OR {$prefix}manual_loser_score IN (6, 7, 8, 9))";
    }
};
