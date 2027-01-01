<?php

namespace Tests\Feature\Database;

use App\Models\Boxer;
use App\Models\BoxingMatch;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class MatchScorecardRelationsTest extends TestCase
{
    use RefreshDatabase;

    public function testCardsBelongToTheirUserAndMatchAndStayOutOfPublicData(): void
    {
        $user = User::factory()->create()->refresh();
        $other = User::factory()->create();
        $match = $this->createMatch();
        $data = ['match_id' => $match->id, 'submitted_at' => now(), 'result' => 'red'];
        $card = $user->scorecards()->create($data)->refresh();
        $second = $other->scorecards()->create($data);
        $other->scorecards()->create(['match_id' => $this->createMatch()->id] + $data);

        $this->assertTrue($card->user->is($user));
        $this->assertTrue($card->boxingMatch->is($match));
        $this->assertSame([$card->id], $user->scorecards->modelKeys());
        $this->assertEqualsCanonicalizing([$card->id, $second->id], $match->scorecards->modelKeys());
        $this->assertArrayNotHasKey('scorecards', $user->toArray());
        $this->assertArrayNotHasKey('scorecards', $match->toArray());
        $this->assertArrayNotHasKey('user_id', $card->toArray());
        $this->assertArrayNotHasKey('user', $card->toArray());
    }

    public function testRoundsLoadInRoundOrderAndKeepTheirParent(): void
    {
        $card = User::factory()->create()->scorecards()->create([
            'match_id' => $this->createMatch()->id,
            'submitted_at' => now(),
            'result' => 'red',
        ]);
        $points = [
            'winner' => 'red',
            'red_knockdowns' => 0,
            'blue_knockdowns' => 0,
            'red_deductions' => 0,
            'blue_deductions' => 0,
            'red_score' => 10,
            'blue_score' => 9,
        ];
        $card->rounds()->createMany([
            ['round_number' => 2, 'manual_loser_score' => 8, 'blue_score' => 8] + $points,
            ['round_number' => 1] + $points,
        ]);

        $rounds = $card->fresh('rounds')->rounds;
        $this->assertSame([1, 2], $rounds->pluck('round_number')->all());
        $this->assertSame([null, 8], $rounds->pluck('manual_loser_score')->all());
        $this->assertTrue($rounds->first()->scorecard->is($card));
    }

    private function createMatch(): BoxingMatch
    {
        [$red, $blue] = Boxer::factory()->count(2)->create();

        return BoxingMatch::factory()->create([
            'red_boxer_id' => $red->id,
            'blue_boxer_id' => $blue->id,
            'grade_id' => null,
            'weight_id' => null,
        ]);
    }
}
