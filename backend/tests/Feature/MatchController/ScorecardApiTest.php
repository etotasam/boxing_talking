<?php

namespace Tests\Feature\MatchController;

use App\Models\Boxer;
use App\Models\BoxingMatch;
use App\Models\GuestUser;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

final class ScorecardApiTest extends TestCase
{
    use RefreshDatabase;

    private User $user;
    private BoxingMatch $match;
    private string $url;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(Carbon::parse('2026-12-30T00:00:00+09:00'));
        $this->user = User::factory()->create();
        $this->match = BoxingMatch::factory()->create([
            'red_boxer_id' => Boxer::factory(),
            'blue_boxer_id' => Boxer::factory(),
            'match_date' => '2026-12-30',
            'grade_id' => DB::table('grades')->insertGetId(['grade' => '4R']),
            'weight_id' => null,
        ]);
        $this->url = "/api/match/{$this->match->id}/scorecard";
    }

    /** 未ログイン・ゲストは本人IDを知っていても取得・更新できない。 */
    public function testRequiresAuthenticatedUser(): void
    {
        $this->withHeader('X-Expected-User-Id', (string) $this->user->id);
        $this->getJson($this->url)->assertUnauthorized()->assertHeaderContains('Cache-Control', 'no-store');
        $this->putJson($this->url, $this->payload())->assertUnauthorized();
        $guest = GuestUser::create([]);
        $this->actingAs($guest, 'guest')->withHeader('X-Expected-User-Id', (string) $guest->id);
        $this->getJson($this->url)->assertUnauthorized();
        $this->putJson($this->url, $this->payload())->assertUnauthorized();
        $this->assertDatabaseCount('match_scorecards', 0);
    }

    /** 別タブでAからBに切り替えた後、Aの画面からBの提出版に触れない。 */
    public function testRequiresMatchingScreenUserOnReadAndWrite(): void
    {
        $this->actingAs($this->user);
        $this->getJson($this->url)->assertForbidden();
        $this->putJson($this->url, $this->payload())->assertForbidden();
        $this->asOwner();
        $this->putJson($this->url, $this->payload())->assertOk();

        $other = User::factory()->create();
        $this->actingAs($other)->withHeader('X-Expected-User-Id', (string) $other->id);
        $this->getJson($this->url)->assertExactJson(['data' => null]);
        $saved = $this->putJson($this->url, $this->payload())->assertOk()->json();
        $this->withHeader('X-Expected-User-Id', (string) $this->user->id);
        $this->getJson($this->url)->assertForbidden()->assertJsonMissingPath('data');
        $this->putJson($this->url, $this->payload(1))->assertForbidden()->assertHeaderContains('Cache-Control', 'no-store');
        $this->withHeader('X-Expected-User-Id', (string) $other->id);
        $this->getJson($this->url)->assertExactJson($saved);
        $this->assertDatabaseCount('match_scorecards', 2);
    }

    /** 提出前はnull。本人にだけ、正規化した入力と保存済みの最終点を同じ形式で返す。 */
    public function testReturnsStoredPointsAndProtectsUnknownRule(): void
    {
        $this->asOwner();
        $this->getJson($this->url)->assertOk()->assertExactJson(['data' => null])
            ->assertHeaderContains('Cache-Control', 'no-store');
        $data = $this->payload();
        $data['rounds'][0]['manualLoserScore'] = 8;
        $data['rounds'][0]['red']['deductions'] = 3;
        $data['rounds'][1]['manualLoserScore'] = 9;
        $response = $this->putJson($this->url, $data)->assertOk()
            ->assertHeaderContains('Cache-Control', 'no-store');
        $expected = $data['rounds'];
        unset($expected[1]['manualLoserScore']);
        foreach ($expected as $index => $row) {
            $expected[$index]['final'] = $index === 0 ? ['red' => 7, 'blue' => 8] : ['red' => 10, 'blue' => 9];
        }
        $response->assertExactJson(['data' => [
            'version' => 1, 'scoringRuleVersion' => 1, 'submittedAt' => '2026-12-30T00:00:00+09:00',
            'result' => 'red', 'finish' => null, 'rounds' => $expected,
        ]]);
        $this->getJson($this->url)->assertExactJson($response->json());

        $card = $this->user->scorecards()->sole();
        $card->update(['scoring_rule_version' => 2]);
        $card->rounds()->where('round_number', 1)->update(['red_score' => 6]);
        $this->putJson($this->url, $this->payload(1))->assertConflict();
        $this->getJson($this->url)->assertOk()->assertJsonPath('data.scoringRuleVersion', 2)
            ->assertJsonPath('data.rounds.0.final.red', 6);
    }

    /** 途中決着5種類と結果4種類の全組み合わせを検証し、不正な再提出では更新しない。 */
    public function testAllFinishCombinations(): void
    {
        $this->asOwner();
        $version = null;
        foreach (['ko', 'tko', 'dq', 'td', 'nc'] as $reason) {
            foreach (['red', 'blue', 'draw', 'none'] as $result) {
                $data = $this->payload($version);
                $data['finish'] = ['round' => 1, 'reason' => $reason, 'result' => $result];
                $data['rounds'] = [];
                $allowed = match ($result) {
                    'draw' => $reason === 'td',
                    'none' => $reason === 'nc',
                    default => $reason !== 'nc',
                };
                $response = $this->putJson($this->url, $data);
                if (!$allowed) {
                    $response->assertUnprocessable();
                    continue;
                }
                $version = ($version ?? 0) + 1;
                $response->assertOk()->assertJsonPath('data.version', $version)
                    ->assertJsonPath('data.result', $result)->assertJsonPath('data.rounds', [])
                    ->assertJsonPath('data.finish', $data['finish']);
            }
        }
        $this->getJson($this->url)->assertJsonPath('data.version', 10)->assertJsonPath('data.result', 'none');
    }

    /** KOへの変更では決着後の明細を保持し、解除時は全回を使って再計算する。 */
    public function testResubmissionAndHiddenRounds(): void
    {
        $this->asOwner();
        $this->putJson($this->url, $this->payload())->assertOk();
        $data = $this->payload(1);
        $data['finish'] = ['round' => 2, 'reason' => 'ko', 'result' => 'blue'];
        $data['rounds'] = [$data['rounds'][0]];
        $saved = $this->putJson($this->url, $data)->assertOk()
            ->assertJsonPath('data.result', 'blue')->assertJsonPath('data.rounds.1.round', 3)
            ->assertJsonPath('data.rounds.2.round', 4)->json();
        $this->putJson($this->url, $data)->assertConflict()->assertHeaderContains('Cache-Control', 'no-store');
        $this->putJson($this->url, $this->payload())->assertConflict();
        $data['version'] = 2;
        $data['rounds'][] = $this->payload()['rounds'][2];
        $this->putJson($this->url, $data)->assertUnprocessable();
        $this->getJson($this->url)->assertExactJson($saved);
        $this->putJson($this->url, $this->payload(2))->assertOk()
            ->assertJsonPath('data.finish', null)->assertJsonPath('data.result', 'red')
            ->assertJsonPath('data.version', 3)->assertJsonCount(4, 'data.rounds');
    }

    /** 通常判定の再計算と、KO以外の決着回の採点・取り消しを確認する。 */
    public function testDecisionAndOptionalFinishRound(): void
    {
        $this->asOwner();
        $data = $this->payload();
        $data['rounds'][0]['winner'] = 'blue';
        $data['rounds'][1]['winner'] = 'blue';
        $this->putJson($this->url, $data)->assertOk()->assertJsonPath('data.result', 'draw');
        $data['version'] = 1;
        $data['rounds'][2]['winner'] = 'blue';
        $this->putJson($this->url, $data)->assertOk()->assertJsonPath('data.result', 'blue');

        $data['version'] = 2;
        $data['finish'] = ['round' => 4, 'reason' => 'tko', 'result' => 'red'];
        $this->putJson($this->url, $data)->assertOk()->assertJsonPath('data.result', 'red')
            ->assertJsonCount(4, 'data.rounds');
        array_pop($data['rounds']);
        $data['version'] = 3;
        $this->putJson($this->url, $data)->assertOk()->assertJsonCount(3, 'data.rounds');
        $data['version'] = 4;
        array_splice($data['rounds'], 1, 1);
        $this->putJson($this->url, $data)->assertUnprocessable();
    }

    /** 欠落、型変換、点数改ざん、余分なキーと不正な決着情報を拒否する。 */
    public function testRejectsInvalidPayloads(): void
    {
        $this->asOwner();
        $payload = $this->payload();
        foreach (array_keys($payload) as $key) {
            $partial = $payload;
            unset($partial[$key]);
            $this->putJson($this->url, $partial)->assertUnprocessable();
        }
        foreach ([
            ['version', ''], ['version', '1'], ['version', 0], ['scoringRuleVersion', true],
            ['scheduledRounds', '4'], ['result', 'red'], ['total', 40], ['redScore', 40],
            ['userId', $this->user->id], ['scoring_rule_version', 1], ['finish', ''],
            ['rounds.0.round', 2], ['rounds.0.winner', 'draw'], ['rounds.0.winner', 'none'],
            ['rounds.0.winner', null], ['rounds.0.manualLoserScore', null],
            ['rounds.0.manualLoserScore', 8.0], ['rounds.0.final', ['red' => 10, 'blue' => 8]],
            ['rounds.0.red.score', 10], ['rounds.0.red.deductions', '1'],
        ] as [$key, $value]) {
            $data = $payload;
            data_set($data, $key, $value);
            $this->putJson($this->url, $data, [], JSON_PRESERVE_ZERO_FRACTION)->assertUnprocessable();
        }
        $ko = ['round' => 1, 'reason' => 'ko', 'result' => 'red'];
        foreach (['other', 'disqualification', 'technicalDecision', 'noContest', 'unknown'] as $reason) {
            $finish = ['reason' => $reason] + $ko;
            $this->putJson($this->url, ['finish' => $finish, 'rounds' => []] + $payload)->assertUnprocessable();
        }
        $this->putJson($this->url, ['finish' => ['result' => 'unknown'] + $ko, 'rounds' => []] + $payload)
            ->assertUnprocessable();
        foreach (array_keys($ko) as $key) {
            $partial = $ko;
            unset($partial[$key]);
            $this->putJson($this->url, ['finish' => $partial, 'rounds' => []] + $payload)->assertUnprocessable();
        }
        $this->putJson($this->url, ['finish' => $ko, 'rounds' => (object) []] + $payload)->assertUnprocessable();
        $this->putJson($this->url, ['finish' => $ko, 'rounds' => [$payload['rounds'][0]]] + $payload)
            ->assertUnprocessable()->assertHeaderContains('Cache-Control', 'no-store');
        $this->putJson($this->url . '?result=blue', $payload)->assertUnprocessable();
        $this->assertDatabaseCount('match_scorecards', 0);
    }

    /** 受付境界と設定変更を区別し、締切後も本人は取得できる。 */
    public function testWindowAndSettings(): void
    {
        $this->asOwner();
        $this->getJson('/api/match/999999/scorecard')->assertNotFound();
        $this->getJson('/api/match/0/scorecard')->assertNotFound();
        $this->putJson($this->url, ['scheduledRounds' => 6] + $this->payload())->assertConflict();
        $this->putJson($this->url, ['scoringRuleVersion' => 2] + $this->payload())->assertConflict();
        $grade = $this->match->grade_id;
        $this->match->update(['grade_id' => null]);
        $this->putJson($this->url, $this->payload())->assertUnprocessable();
        $this->match->update(['grade_id' => $grade]);
        $this->travelTo(Carbon::parse('2026-12-29T23:59:59+09:00'));
        $this->putJson($this->url, $this->payload())->assertUnprocessable();
        $this->travelTo(Carbon::parse('2027-01-06T23:59:59+09:00'));
        $saved = $this->putJson($this->url, $this->payload())->assertOk()->json();
        $this->travelTo(Carbon::parse('2027-01-07T00:00:00+09:00'));
        $this->putJson($this->url, $this->payload(1))->assertUnprocessable();
        $this->getJson($this->url)->assertExactJson($saved);
    }

    /** 開発用の別オリジンから本人確認ヘッダーとCookieを付けて取得・提出できる。 */
    public function testCorsPreflightAndRequests(): void
    {
        $origin = 'http://localhost:3000';
        config(['cors.allowed_origins' => [$origin], 'const.front_app_url' => $origin]);
        foreach (['GET', 'PUT'] as $method) {
            $this->options($this->url, [], [
                'Origin' => $origin,
                'Access-Control-Request-Method' => $method,
                'Access-Control-Request-Headers' => 'content-type,x-expected-user-id,x-xsrf-token',
            ])->assertNoContent()->assertHeader('Access-Control-Allow-Origin', $origin)
                ->assertHeader('Access-Control-Allow-Credentials', 'true')
                ->assertHeaderContains('Access-Control-Allow-Methods', $method)
                ->assertHeaderContains('Access-Control-Allow-Headers', 'x-expected-user-id');
        }
        $this->asOwner();
        $this->putJson($this->url, $this->payload(), ['Origin' => $origin])
            ->assertOk()->assertHeader('Access-Control-Allow-Origin', $origin);
        $this->getJson($this->url, ['Origin' => $origin])
            ->assertOk()->assertHeader('Access-Control-Allow-Credentials', 'true');
    }

    private function asOwner(): void
    {
        $this->actingAs($this->user)->withHeader('X-Expected-User-Id', (string) $this->user->id);
    }

    private function payload(?int $version = null): array
    {
        $counts = ['knockdowns' => 0, 'deductions' => 0];

        return [
            'version' => $version,
            'scoringRuleVersion' => 1,
            'scheduledRounds' => 4,
            'finish' => null,
            'rounds' => array_map(fn ($round) => [
                'round' => $round, 'winner' => 'red', 'red' => $counts, 'blue' => $counts,
            ], range(1, 4)),
        ];
    }
}
