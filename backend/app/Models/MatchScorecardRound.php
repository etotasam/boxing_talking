<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class MatchScorecardRound extends Model
{
    protected $fillable = [
        'round_number',
        'winner',
        'red_knockdowns',
        'blue_knockdowns',
        'red_deductions',
        'blue_deductions',
        'manual_loser_score',
        'red_score',
        'blue_score',
    ];

    public function scorecard(): BelongsTo
    {
        return $this->belongsTo(MatchScorecard::class, 'match_scorecard_id');
    }
}
