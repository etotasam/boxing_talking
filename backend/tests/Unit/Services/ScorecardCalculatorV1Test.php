<?php

namespace Tests\Unit\Services;

use App\Services\RoundScoreCalculatorV1;
use App\Services\ScorecardCalculatorV1;
use InvalidArgumentException;
use PHPUnit\Framework\TestCase;

final class ScorecardCalculatorV1Test extends TestCase
{
    private ScorecardCalculatorV1 $calculator;

    protected function setUp(): void
    {
        $this->calculator = new ScorecardCalculatorV1(new RoundScoreCalculatorV1());
    }

    /** 同じ明細で青のKOを優先し、解除すると全回の最終点から再判定する。 */
    public function testFinishAndDecision(): void
    {
        $rounds = [$this->round(2, 'blue'), $this->round(1), $this->round(3), $this->round(4)];
        $rounds[2]['blue']['knockdowns'] = 1;
        $rounds[3]['red']['deductions'] = 1;
        $ko = ['round' => 5, 'reason' => 'ko', 'result' => 'blue'];
        $result = $this->calculator->calculate(6, $rounds, $ko);
        $this->assertSame('blue', $result['result']);
        $this->assertSame(5, $result['finishRound']);
        $this->assertSame('ko', $result['finishReason']);
        $this->assertSame([1, 2, 3, 4], array_column($result['rounds'], 'round'));
        $points = array_column($result['rounds'], 'final');
        $this->assertSame(38, array_sum(array_column($points, 'red')));
        $this->assertSame(36, array_sum(array_column($points, 'blue')));
        $this->assertSame('red', $this->calculator->calculate(4, $rounds, null)['result']);

        $this->reject($rounds, null, 'rounds: 5Rの採点がありません', 6);
        $decision = $this->calculator->calculate(6, [...$rounds, $this->round(5), $this->round(6)], null);
        $this->assertSame('red', $decision['result']);
        $this->assertNull($decision['finishRound']);
        $this->assertNull($decision['finishReason']);
    }

    /** 手動点と反則を合計に反映し、自動値の指定だけを除去する。 */
    public function testDeductionsAndManualScore(): void
    {
        $rounds = [
            $this->round(1) + ['manualLoserScore' => 8],
            $this->round(2, 'blue') + ['manualLoserScore' => 9],
        ];
        foreach ([0 => 'red', 1 => 'draw', 2 => 'blue'] as $deductions => $expected) {
            $rounds[0]['red']['deductions'] = $deductions;
            $card = $this->calculator->calculate(2, $rounds, null);
            $this->assertSame($expected, $card['result']);
            $this->assertSame(8, $card['rounds'][0]['input']['manualLoserScore']);
            $this->assertArrayNotHasKey('manualLoserScore', $card['rounds'][1]['input']);
        }
    }

    /** 1R決着で理由と結果の全20組、決着回の採点有無と決着後の禁止を確認する。 */
    public function testFinishCombinations(): void
    {
        foreach (['ko', 'tko', 'dq', 'td', 'nc'] as $reason) {
            foreach (['red', 'blue', 'draw', 'none'] as $result) {
                $finish = ['round' => 1, 'reason' => $reason, 'result' => $result];
                $allowed = match ($result) {
                    'draw' => $reason === 'td',
                    'none' => $reason === 'nc',
                    default => $reason !== 'nc',
                };
                if (!$allowed) {
                    $this->reject([], $finish, 'finish.result');
                    continue;
                }
                $this->assertSame([
                    'result' => $result, 'finishRound' => 1, 'finishReason' => $reason, 'rounds' => [],
                ], $this->calculator->calculate(2, [], $finish));
                $this->reject([$this->round(2)], $finish, 'rounds.0.round');
                if ($reason === 'ko') {
                    $this->reject([$this->round(1)], $finish, 'rounds.0.round');
                } else {
                    $card = $this->calculator->calculate(2, [$this->round(1)], $finish);
                    $this->assertCount(1, $card['rounds']);
                    $this->assertSame($result, $card['result']);
                }
            }
        }
    }

    /** 決着前の欠番、重複、範囲外、型不正、点数や結果の混入を拒否する。 */
    public function testInvalidRounds(): void
    {
        $first = $this->round(1);
        $finish = ['round' => 2, 'reason' => 'tko', 'result' => 'red'];
        $this->reject([$this->round(2)], $finish, 'rounds: 1Rの採点がありません');
        $this->reject([$first, $first], null, 'rounds.1.round');
        $this->reject([1 => $first], null, 'rounds');
        $this->reject([], null, 'scheduledRounds', 0);
        foreach ([0, 3, null, true, '1', 1.0] as $number) {
            $this->reject([['round' => $number] + $first], null, 'rounds.0.round');
            $this->reject([], ['round' => $number] + $finish, 'finish.round');
        }
        foreach ([null, [], '1'] as $row) {
            $this->reject([$row], null, 'rounds.0.round');
        }
        foreach (['result', 'final', 'total', 'redScore'] as $key) {
            $this->reject([$first + [$key => 10]], null, 'rounds.0.' . $key);
        }
        $this->reject([$first, $this->round(2) + ['manualLoserScore' => null]], null, 'rounds.1.manualLoserScore');
    }

    /** 決着情報の部分欠落、旧コード、余分な項目を拒否する。 */
    public function testInvalidFinish(): void
    {
        $finish = ['round' => 1, 'reason' => 'ko', 'result' => 'red'];
        foreach (array_keys($finish) as $field) {
            $partial = $finish;
            unset($partial[$field]);
            $this->reject([], $partial, 'finish.' . $field);
        }
        foreach (['other', 'noContest', 'technicalDecision', 'disqualification', 'rtd', null, []] as $reason) {
            $this->reject([], ['reason' => $reason] + $finish, 'finish.reason');
        }
        foreach (['unknown', null, true] as $result) {
            $this->reject([], ['result' => $result] + $finish, 'finish.result');
        }
        $this->reject([], $finish + ['extra' => null], 'finish');
    }

    private function round(int $round, string $winner = 'red'): array
    {
        $counts = ['knockdowns' => 0, 'deductions' => 0];

        return compact('round', 'winner') + ['red' => $counts, 'blue' => $counts];
    }

    private function reject(array $rounds, ?array $finish, string $expected, int $scheduled = 2): void
    {
        try {
            $this->calculator->calculate($scheduled, $rounds, $finish);
            $actual = '受理';
        } catch (InvalidArgumentException $error) {
            $actual = $error->getMessage();
        }
        $input = json_encode([$scheduled, $rounds, $finish], JSON_PRESERVE_ZERO_FRACTION);
        $this->assertSame($expected, $actual, "入力：$input\n期待値：$expected\n実際の値：$actual");
    }
}
