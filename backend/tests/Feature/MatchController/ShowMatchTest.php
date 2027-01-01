<?php

namespace Tests\Feature\MatchController;

use App\Models\Boxer;
use App\Models\BoxerTitleSnapshot;
use App\Models\BoxingMatch;
use App\Models\Grade;
use App\Models\Organization;
use App\Models\WeightDivision;
use Database\Seeders\GradeSeeder;
use Database\Seeders\OrganizationSeeder;
use Database\Seeders\WeightDivisionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class ShowMatchTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed([GradeSeeder::class, WeightDivisionSeeder::class]);
    }

    /** 既存の各グレードと未対応グレードの予定ラウンド数を確認する。 */
    #[DataProvider('scheduledRoundsByGrade')]
    public function testReturnsScheduledRounds(string $grade, ?int $scheduledRounds): void
    {
        if ($scheduledRounds === null) {
            DB::table('grades')->insert(['grade' => $grade]);
        }
        $match = $this->createMatch($grade, '2026-12-30');

        $this->getJson("/api/match/{$match->id}/show")
            ->assertOk()
            ->assertJsonPath('data.id', $match->id)
            ->assertJsonPath('data.grade', $grade)
            ->assertJsonStructure(['scorecard' => ['scheduledRounds']])
            ->assertJsonPath('scorecard.scheduledRounds', $scheduledRounds);
    }

    public static function scheduledRoundsByGrade(): array
    {
        return [
            '4R' => ['4R', 4],
            '6R' => ['6R', 6],
            '8R' => ['8R', 8],
            '10R' => ['10R', 10],
            '12R' => ['12R', 12],
            'タイトルマッチ' => ['タイトルマッチ', 12],
            '未対応グレード' => ['未対応グレード', null],
        ];
    }

    /** 受付開始と締切を試合日の日本時間で計算し、サーバー時刻も返す。 */
    public function testReturnsScorecardWindowAndServerTimeInJapan(): void
    {
        $match = $this->createMatch('12R', '2026-12-30');
        $this->travelTo(Carbon::parse('2027-01-06T14:59:59.250+00:00'));

        $response = $this->getJson("/api/match/{$match->id}/show")
            ->assertOk()
            ->assertJsonPath('scorecard.opensAt', '2026-12-30T00:00:00+09:00')
            ->assertJsonPath('scorecard.closesAt', '2027-01-07T00:00:00+09:00')
            ->assertJsonPath('scorecard.serverNow', '2027-01-06T23:59:59.250+09:00');

        $this->assertTrue($response->headers->hasCacheControlDirective('no-store'));
    }

    /** 過去の試合を直接取得し、一覧と同じ戦績・タイトルのスナップショットを返す。 */
    public function testReturnsSameMatchDataAsPastList(): void
    {
        $this->seed(OrganizationSeeder::class);
        $match = $this->createMatch('8R', now()->subMonth()->toDateString());
        $match->redBoxer->update(['win' => 20]);
        DB::table('match_boxer_snapshots')->insert([
            'match_id' => $match->id,
            'boxer_id' => $match->red_boxer_id,
            'style' => $match->redBoxer->style,
            'win' => 7,
            'ko' => 3,
            'draw' => 0,
            'lose' => 1,
        ]);
        $organization = Organization::query()->where('name', 'WBC')->firstOrFail();
        BoxerTitleSnapshot::create([
            'match_id' => $match->id,
            'boxer_id' => $match->red_boxer_id,
            'organization_id' => $organization->id,
            'weight_division_id' => $match->weight_id,
        ]);

        $list = $this->getJson('/api/match?range=past')->assertOk();
        $listMatch = collect($list->json('data'))->firstWhere('id', $match->id);

        $detail = $this->getJson("/api/match/{$match->id}/show")
            ->assertOk()
            ->assertJsonPath('data.redBoxer.win', 7)
            ->assertJsonPath('data.redBoxer.titles.0.organization', 'WBC');

        $this->assertSame($listMatch, $detail->json('data'));
        $list->assertJsonMissingPath('scorecard');
    }

    /** 存在しない試合や正の整数でないIDは404を返す。 */
    public function testReturnsNotFoundForMissingOrInvalidId(): void
    {
        foreach (['999999', '0', '-1', '1.5', 'invalid'] as $id) {
            $this->getJson("/api/match/{$id}/show")->assertNotFound();
        }
    }

    private function createMatch(string $grade, string $matchDate): BoxingMatch
    {
        return BoxingMatch::factory()->create([
            'red_boxer_id' => Boxer::factory(),
            'blue_boxer_id' => Boxer::factory(),
            'grade_id' => Grade::query()->where('grade', $grade)->firstOrFail()->id,
            'weight_id' => WeightDivision::query()->where('weight', 'ヘビー')->firstOrFail()->id,
            'match_date' => $matchDate,
        ]);
    }
}
