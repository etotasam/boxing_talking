<?php

namespace App\Services;

use InvalidArgumentException;

final class RoundScoreCalculatorV1
{
    /**
     * 提出する1回分の入力を検証し、正規化した内訳と反則適用前後の点数を返す。
     *
     * @return array{input: array, basic: array{red: int, blue: int}, final: array{red: int, blue: int}}
     * @throws InvalidArgumentException 不正な項目のパスをメッセージに設定する。
     */
    public function calculate(array $input): array
    {
        $this->rejectExtraKeys($input, ['winner', 'red', 'blue', 'manualLoserScore']);
        $winner = $input['winner'] ?? null;
        if (!in_array($winner, ['red', 'blue'], true)) {
            throw new InvalidArgumentException('winner');
        }

        foreach (['red', 'blue'] as $corner) {
            $counts = $input[$corner] ?? null;
            if (!is_array($counts)) {
                throw new InvalidArgumentException($corner);
            }
            $this->rejectExtraKeys($counts, ['knockdowns', 'deductions'], $corner . '.');
            foreach (['knockdowns', 'deductions'] as $field) {
                $value = $counts[$field] ?? null;
                if (!is_int($value) || $value < 0 || $value > 3) {
                    throw new InvalidArgumentException($corner . '.' . $field);
                }
            }
        }

        $loser = $winner === 'red' ? 'blue' : 'red';
        $difference = $input[$loser]['knockdowns'] - $input[$winner]['knockdowns'];
        if ($difference < 0) {
            throw new InvalidArgumentException('winner');
        }

        $automatic = 9 - $difference;
        // 省略だけを自動指定として受け付け、明示的な null は拒否する。
        if (array_key_exists('manualLoserScore', $input)) {
            $manual = $input['manualLoserScore'];
            if (!is_int($manual) || $manual < 6 || $manual > 9 || abs($manual - $automatic) > 1) {
                throw new InvalidArgumentException('manualLoserScore');
            }
            if ($manual === $automatic) {
                unset($input['manualLoserScore']);
            }
        }

        $loserScore = $input['manualLoserScore'] ?? $automatic;
        $basic = [
            'red' => $winner === 'red' ? 10 : $loserScore,
            'blue' => $winner === 'blue' ? 10 : $loserScore,
        ];

        // 反則によって同点・逆転になっても、選択した優勢側は変更しない。
        return [
            'input' => $input,
            'basic' => $basic,
            'final' => [
                'red' => $basic['red'] - $input['red']['deductions'],
                'blue' => $basic['blue'] - $input['blue']['deductions'],
            ],
        ];
    }

    private function rejectExtraKeys(array $input, array $allowed, string $prefix = ''): void
    {
        foreach ($input as $key => $value) {
            if (!in_array($key, $allowed, true)) {
                throw new InvalidArgumentException($prefix . $key);
            }
        }
    }
}
