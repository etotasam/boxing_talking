<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('match_scorecard_rounds', function (Blueprint $table) {
            $table->id();
            $table->foreignId('match_scorecard_id')->constrained()->cascadeOnDelete();
            $table->unsignedTinyInteger('round_number');
            $table->enum('winner', ['red', 'blue']);
            $table->unsignedTinyInteger('red_knockdowns');
            $table->unsignedTinyInteger('blue_knockdowns');
            $table->unsignedTinyInteger('red_deductions');
            $table->unsignedTinyInteger('blue_deductions');
            $table->unsignedTinyInteger('manual_loser_score')->nullable();
            $table->unsignedTinyInteger('red_score');
            $table->unsignedTinyInteger('blue_score');
            $table->timestamps();

            $table->unique(['match_scorecard_id', 'round_number']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('match_scorecard_rounds');
    }
};
