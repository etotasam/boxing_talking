<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class MatchScorecard extends Model
{
    protected $fillable = [
        'match_id',
        'version',
        'scoring_rule_version',
        'submitted_at',
        'result',
        'finish_round',
        'finish_reason',
    ];

    protected $hidden = ['user_id', 'user'];

    protected $casts = [
        'submitted_at' => 'datetime',
        'version' => 'integer',
        'scoring_rule_version' => 'integer',
        'finish_round' => 'integer',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function boxingMatch(): BelongsTo
    {
        return $this->belongsTo(BoxingMatch::class, 'match_id');
    }

    public function rounds(): HasMany
    {
        return $this->hasMany(MatchScorecardRound::class)->orderBy('round_number');
    }
}
