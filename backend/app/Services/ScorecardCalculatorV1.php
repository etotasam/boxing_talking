<?php

namespace App\Services;

use InvalidArgumentException;

final class ScorecardCalculatorV1
{
    private const RESULTS = [
        'ko' => ['red', 'blue'],
        'tko' => ['red', 'blue'],
        'dq' => ['red', 'blue'],
        'td' => ['red', 'blue', 'draw'],
        'nc' => ['none'],
    ];

    public function __construct(private readonly RoundScoreCalculatorV1 $calculator) {}

    /**
     * 各回の round と採点入力を検証し、確定結果と回番号順の正規化済み明細を返す。
     * 不正な明細の例外には、送信時の配列位置と項目名を含める。
     *
     * @return array{result: string, finishRound: ?int, finishReason: ?string, rounds: list<array>}
     */
    public function calculate(int $scheduledRounds, array $rounds, ?array $finish): array
    {
        if ($scheduledRounds < 1) {
            throw new InvalidArgumentException('scheduledRounds');
        }
        if (!array_is_list($rounds)) {
            throw new InvalidArgumentException('rounds');
        }
        if ($finish !== null) {
            $this->validateFinish($finish, $scheduledRounds);
        }

        // 決着前は全回必須。決着回はKOなら採点不可、それ以外は任意。
        $required = $finish === null ? $scheduledRounds : $finish['round'] - 1;
        $last = ($finish['reason'] ?? null) === 'ko' ? $required : ($finish['round'] ?? $scheduledRounds);
        $details = [];
        $difference = 0;
        foreach ($rounds as $index => $input) {
            $number = is_array($input) ? ($input['round'] ?? null) : null;
            if (!is_int($number) || $number < 1 || $number > $last || isset($details[$number])) {
                throw new InvalidArgumentException("rounds.$index.round");
            }
            unset($input['round']);
            try {
                $score = $this->calculator->calculate($input);
            } catch (InvalidArgumentException $error) {
                throw new InvalidArgumentException("rounds.$index." . $error->getMessage(), 0, $error);
            }
            $details[$number] = ['round' => $number, 'input' => $score['input'], 'final' => $score['final']];
            $difference += $score['final']['red'] - $score['final']['blue'];
        }

        for ($number = 1; $number <= $required; $number++) {
            if (!isset($details[$number])) {
                throw new InvalidArgumentException("rounds: {$number}Rの採点がありません");
            }
        }
        ksort($details);

        return [
            'result' => $finish['result'] ?? match ($difference <=> 0) {
                1 => 'red',
                -1 => 'blue',
                0 => 'draw',
            },
            'finishRound' => $finish['round'] ?? null,
            'finishReason' => $finish['reason'] ?? null,
            'rounds' => array_values($details),
        ];
    }

    private function validateFinish(array $finish, int $scheduledRounds): void
    {
        $round = $finish['round'] ?? null;
        if (!is_int($round) || $round < 1 || $round > $scheduledRounds) {
            throw new InvalidArgumentException('finish.round');
        }
        $reason = $finish['reason'] ?? null;
        if (!is_string($reason) || !isset(self::RESULTS[$reason])) {
            throw new InvalidArgumentException('finish.reason');
        }
        if (!in_array($finish['result'] ?? null, self::RESULTS[$reason], true)) {
            throw new InvalidArgumentException('finish.result');
        }
        if (count($finish) !== 3) {
            throw new InvalidArgumentException('finish');
        }
    }
}
