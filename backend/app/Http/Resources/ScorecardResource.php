<?php

namespace App\Http\Resources;

use App\Models\MatchScorecardRound;
use Illuminate\Http\Resources\Json\JsonResource;

final class ScorecardResource extends JsonResource
{
    /** 採点方式が変わっても、取得時は保存された点数をそのまま返す。 */
    public function toArray($request): array
    {
        return [
            'version' => $this->version,
            'scoringRuleVersion' => $this->scoring_rule_version,
            'submittedAt' => $this->submitted_at->toIso8601String(),
            'result' => $this->result,
            'finish' => $this->finish_round === null ? null : [
                'round' => $this->finish_round,
                'reason' => $this->finish_reason,
                'result' => $this->result,
            ],
            'rounds' => $this->rounds->map($this->roundData(...))->all(),
        ];
    }

    private function roundData(MatchScorecardRound $row): array
    {
        $data = [
            'round' => $row->round_number,
            'winner' => $row->winner,
            'red' => ['knockdowns' => $row->red_knockdowns, 'deductions' => $row->red_deductions],
            'blue' => ['knockdowns' => $row->blue_knockdowns, 'deductions' => $row->blue_deductions],
            'final' => ['red' => $row->red_score, 'blue' => $row->blue_score],
        ];
        if ($row->manual_loser_score !== null) {
            $data['manualLoserScore'] = $row->manual_loser_score;
        }

        return $data;
    }
}
