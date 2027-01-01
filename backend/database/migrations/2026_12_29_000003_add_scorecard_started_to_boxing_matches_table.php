<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** 受付開始後に試合日が未来に変わっても、選手・予定数の固定を維持する。 */
    public function up(): void
    {
        Schema::table('boxing_matches', function (Blueprint $table) {
            $table->boolean('scorecard_started')->default(false);
        });
    }

    /** 延期時の受付開始記録を削除する。 */
    public function down(): void
    {
        Schema::table('boxing_matches', function (Blueprint $table) {
            $table->dropColumn('scorecard_started');
        });
    }
};
