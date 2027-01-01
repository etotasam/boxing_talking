<?php

namespace Tests\Unit\Services;

use App\Services\RoundScoreCalculatorV1;
use InvalidArgumentException;
use PHPUnit\Framework\TestCase;

final class RoundScoreCalculatorV1Test extends TestCase
{
    // roundScore.test.ts と同じダウン差別の仕様表。計算クラスから期待値を生成しない。
    private const RULES = [
        ['automatic' => 9, 'candidates' => [9, 8]],
        ['automatic' => 8, 'candidates' => [9, 8, 7]],
        ['automatic' => 7, 'candidates' => [8, 7, 6]],
        ['automatic' => 6, 'candidates' => [7, 6]],
    ];

    private const INPUT = [
        'winner' => 'red',
        'red' => ['knockdowns' => 0, 'deductions' => 0],
        'blue' => ['knockdowns' => 0, 'deductions' => 0],
    ];

    /** 両色の全カウントについて、自動・手動の基本点、最終点、正規化と拒否条件を照合する。 */
    public function testAllRoundCombinations(): void
    {
        $counts = ['自動' => 0, '手動' => 0, '勝者不正' => 0, '候補外' => 0, '自動と同値' => 0];
        foreach ($this->rounds() as $input) {
            $difference = $input['blue']['knockdowns'] - $input['red']['knockdowns'];
            $rule = self::RULES[$input['winner'] === 'red' ? $difference : -$difference] ?? null;
            if ($rule === null) {
                $this->checkRound($input, 'winner');
                $counts['勝者不正']++;
                continue;
            }

            $automatic = $this->expectedPoints($input, $rule['automatic']);
            $this->checkRound($input, $automatic);
            $counts['自動']++;
            foreach ([6, 7, 8, 9] as $score) {
                $manual = $input + ['manualLoserScore' => $score];
                if (!in_array($score, $rule['candidates'], true)) {
                    $this->checkRound($manual, 'manualLoserScore');
                    $counts['候補外']++;
                } elseif ($score === $rule['automatic']) {
                    $this->checkRound($manual, $automatic);
                    $counts['自動と同値']++;
                } else {
                    $this->checkRound($manual, $this->expectedPoints($manual, $score));
                    $counts['手動']++;
                }
            }
        }

        $this->assertSame([
            '自動' => 320, '手動' => 480, '勝者不正' => 192, '候補外' => 480, '自動と同値' => 320,
        ], $counts, '採点パターン別の検証件数');
    }

    /** 必須項目の欠落、型の違い、範囲外の数値を補正せずに拒否する。 */
    public function testRejectsInvalidFields(): void
    {
        foreach (['winner', 'red', 'blue'] as $field) {
            $input = self::INPUT;
            unset($input[$field]);
            $this->checkRound($input, $field);
        }
        foreach (['draw', 'none', null, true, 1, []] as $winner) {
            $this->checkRound(['winner' => $winner] + self::INPUT, 'winner');
        }
        foreach (['red', 'blue'] as $corner) {
            foreach ([null, 0, '0', false] as $value) {
                $this->checkRound([$corner => $value] + self::INPUT, $corner);
            }
            foreach (['knockdowns', 'deductions'] as $field) {
                $input = self::INPUT;
                unset($input[$corner][$field]);
                $this->checkRound($input, "$corner.$field");
                foreach ([-1, 4, null, '1', 1.0, 1.5, true, false, []] as $value) {
                    $input[$corner][$field] = $value;
                    $this->checkRound($input, "$corner.$field");
                }
            }
        }
        foreach ([null, '8', 8.0, 8.5, true, false, [], 10] as $score) {
            $this->checkRound(self::INPUT + ['manualLoserScore' => $score], 'manualLoserScore');
        }
        // 自動点が6でも、1点下の5は許容範囲外。
        $input = self::INPUT;
        $input['blue']['knockdowns'] = 3;
        $this->checkRound($input + ['manualLoserScore' => 5], 'manualLoserScore');
    }

    /** クライアントからの点数指定を含めて、内訳の外側・内側の余分なキーを拒否する。 */
    public function testRejectsUnexpectedKeys(): void
    {
        foreach (['redScore', 'blueScore', 'basic', 'final', 'total', 'other'] as $key) {
            $this->checkRound(self::INPUT + [$key => 10], $key);
        }
        foreach (['red', 'blue'] as $corner) {
            $input = self::INPUT;
            $input[$corner]['score'] = 10;
            $this->checkRound($input, "$corner.score");
        }
    }

    private function rounds(): iterable
    {
        $options = [];
        foreach (range(0, 3) as $knockdowns) {
            foreach (range(0, 3) as $deductions) {
                $options[] = compact('knockdowns', 'deductions');
            }
        }

        foreach (['red', 'blue'] as $winner) {
            foreach ($options as $red) {
                foreach ($options as $blue) {
                    yield compact('winner', 'red', 'blue');
                }
            }
        }
    }

    private function expectedPoints(array $input, int $loserScore): array
    {
        $basic = $input['winner'] === 'red'
            ? ['red' => 10, 'blue' => $loserScore]
            : ['red' => $loserScore, 'blue' => 10];

        return [
            'input' => $input,
            'basic' => $basic,
            'final' => [
                'red' => $basic['red'] - $input['red']['deductions'],
                'blue' => $basic['blue'] - $input['blue']['deductions'],
            ],
        ];
    }

    /** 正常時は採点結果、拒否時は不正な項目のパスを比較する。 */
    private function checkRound(array $input, array|string $expected): void
    {
        try {
            $actual = (new RoundScoreCalculatorV1())->calculate($input);
        } catch (InvalidArgumentException $exception) {
            $actual = $exception->getMessage();
        }

        $this->assertSame($expected, $actual, sprintf(
            "入力：%s\n期待値：%s\n実際の値：%s",
            json_encode($input, JSON_PRESERVE_ZERO_FRACTION),
            json_encode($expected),
            json_encode($actual),
        ));
    }
}
