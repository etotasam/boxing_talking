import { describe, expect, test } from 'vitest';
import {
  automaticLoserScore,
  availableLoserScores,
  calculateRoundPoints,
  canSelectWinner,
  emptyRound,
  isValidRoundScore,
  normalizeRoundDraft,
} from '../roundScore';
import type { RoundDraft } from '../roundScore';

describe('ラウンドの基本点', () => {
  const candidates = [
    [9, 8],
    [9, 8, 7],
    [8, 7, 6],
    [7, 6],
  ];
  for (const red of [0, 1, 2, 3]) {
    for (const blue of [0, 1, 2, 3]) {
      test(`赤${red}回・青${blue}回のダウンで選べる勝者と点数`, () => {
        for (const winner of ['red', 'blue'] as const) {
          const draft = {
            winner,
            red: { knockdowns: red, deductions: 0 },
            blue: { knockdowns: blue, deductions: 0 },
          };
          const eligible = winner === 'red' ? red <= blue : blue <= red;
          const difference = Math.abs(red - blue);
          expect(canSelectWinner(draft, winner)).toBe(eligible);
          expect(isValidRoundScore(draft)).toBe(eligible);
          expect(availableLoserScores(draft)).toEqual(eligible ? candidates[difference] : []);
          if (!eligible) {
            expect(normalizeRoundDraft(draft).winner).toBeNull();
            continue;
          }
          expect(automaticLoserScore(draft)).toBe(9 - difference);
          for (const manualLoserScore of candidates[difference]) {
            const adjusted = { ...draft, manualLoserScore };
            expect(isValidRoundScore(adjusted)).toBe(true);
            const { basic } = calculateRoundPoints(adjusted);
            expect(basic[winner]).toBe(10);
            expect(basic[winner === 'red' ? 'blue' : 'red']).toBe(manualLoserScore);
          }
        }
      });
    }
  }

  const draft: RoundDraft = {
    ...emptyRound,
    winner: 'red',
    blue: { knockdowns: 1, deductions: 0 },
    manualLoserScore: 9,
  };

  test.each([5, 6, 7.5, 10, NaN])('範囲外または整数でない手動点 %s は保存不可', (value) => {
    expect(isValidRoundScore({ ...draft, manualLoserScore: value })).toBe(false);
  });

  test('有効な手動点を保ち、自動値と一致または範囲外になった場合は自動に戻す', () => {
    expect(normalizeRoundDraft(draft).manualLoserScore).toBe(9);
    const twoDowns = { ...draft, blue: { knockdowns: 2, deductions: 0 } };
    for (const manualLoserScore of [7, 9]) {
      const next = normalizeRoundDraft({ ...twoDowns, manualLoserScore });
      expect(next.manualLoserScore).toBeUndefined();
      expect(calculateRoundPoints(next).basic).toEqual({ red: 10, blue: 7 });
    }
  });

  test('反則減点は手動の基本点から引き、同点も逆転も認める', () => {
    for (const deductions of [1, 2]) {
      const next = normalizeRoundDraft({ ...draft, red: { knockdowns: 0, deductions } });
      expect(calculateRoundPoints(next)).toEqual({
        basic: { red: 10, blue: 9 },
        final: { red: 10 - deductions, blue: 9 },
      });
    }
  });
});
