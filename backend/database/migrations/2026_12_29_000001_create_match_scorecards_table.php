<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('match_scorecards', function (Blueprint $table) {
            $table->id();
            $table->foreignUuid('user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('match_id')->constrained('boxing_matches')->cascadeOnDelete();
            $table->unsignedInteger('version')->default(1);
            $table->unsignedSmallInteger('scoring_rule_version')->default(1);
            $table->timestamp('submitted_at');
            $table->enum('result', ['red', 'blue', 'draw', 'none']);
            $table->unsignedTinyInteger('finish_round')->nullable();
            $table->enum('finish_reason', ['ko', 'tko', 'dq', 'td', 'nc'])->nullable();
            $table->timestamps();

            $table->unique(['user_id', 'match_id']);
            $table->index('match_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('match_scorecards');
    }
};
