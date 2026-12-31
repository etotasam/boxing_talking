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
import type { Points, RoundDraft, RoundScore } from '../roundScore';

// ダウン差を添字にした仕様表。実装の計算結果から期待値を生成しない。
const rules = [
  { automatic: 9, candidates: [9, 8] },
  { automatic: 8, candidates: [9, 8, 7] },
  { automatic: 7, candidates: [8, 7, 6] },
  { automatic: 6, candidates: [7, 6] },
];
const counts = [0, 1, 2, 3];
const corners = ['red', 'blue'] as const;
const names = { red: '赤', blue: '青' };

const ruleFor = ({ red, blue, winner }: RoundScore) => {
  const diff =
    winner === 'red' ? blue.knockdowns - red.knockdowns : red.knockdowns - blue.knockdowns;
  return diff < 0 ? undefined : rules[diff];
};

const describeInput = ({ winner, red, blue, manualLoserScore }: RoundDraft) =>
  [
    `勝者：${winner ? names[winner] : '未選択'}`,
    `赤：ダウン${red.knockdowns}回、反則減点${red.deductions}点`,
    `青：ダウン${blue.knockdowns}回、反則減点${blue.deductions}点`,
    `手動指定：${manualLoserScore === undefined ? 'なし' : '敗者' + manualLoserScore + '点'}`,
  ].join('\n');

const displayValue = (value: unknown) => {
  if (value === undefined || value === null) return 'なし';
  if (typeof value === 'boolean') return value ? '可' : '不可';
  return JSON.stringify(value);
};

const check = <T>(
  message: string,
  actual: T,
  expected: T,
  format: (value: T) => string = displayValue
) => {
  expect(actual, `${message}\n期待値：${format(expected)}\n実際の値：${format(actual)}`).toEqual(
    expected
  );
};

const scoreText = ({ red, blue }: Points) => `赤${red}点・青${blue}点`;

const checkPoints = (input: RoundDraft, expectedBasic: Points, context: string) => {
  const expectedFinal =
    input.winner === null
      ? { red: 0, blue: 0 }
      : {
          red: expectedBasic.red - input.red.deductions,
          blue: expectedBasic.blue - input.blue.deductions,
        };
  const { basic, final } = calculateRoundPoints(input);
  check(`${context}\n基本点`, basic, expectedBasic, scoreText);
  check(`${context}\n最終点`, final, expectedFinal, scoreText);
};

const basicPoints = (winner: RoundScore['winner'], loser: number) =>
  winner === 'red' ? { red: 10, blue: loser } : { red: loser, blue: 10 };

const inputs: RoundScore[] = [];
const cornerInputs = counts.flatMap((knockdowns) =>
  counts.map((deductions) => ({ knockdowns, deductions }))
);
for (const winner of corners) {
  for (const red of cornerInputs) {
    for (const blue of cornerInputs) inputs.push({ winner, red, blue });
  }
}
const automatic = inputs.filter((input) => ruleFor(input));
const manual = automatic.flatMap((input) => {
  const rule = ruleFor(input)!;
  return rule.candidates
    .filter((score) => score !== rule.automatic)
    .map((manualLoserScore) => ({ ...input, manualLoserScore }));
});

describe('ラウンドの基本点', () => {
  for (const red of counts) {
    for (const blue of counts) {
      test(`赤${red}回・青${blue}回のダウンで選べる勝者と点数`, () => {
        for (const winner of corners) {
          const draft = {
            winner,
            red: { knockdowns: red, deductions: 0 },
            blue: { knockdowns: blue, deductions: 0 },
          };
          const rule = ruleFor(draft);
          const context = describeInput(draft);
          check(`${context}\n勝者を選べるか`, canSelectWinner(draft, winner), Boolean(rule));
          check(
            `${context}\n基本点の候補（敗者側）`,
            availableLoserScores(draft),
            rule?.candidates ?? []
          );
          if (rule) {
            check(`${context}\n敗者の自動計算値`, automaticLoserScore(draft), rule.automatic);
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
    const input = { ...draft, manualLoserScore: value };
    check(`${describeInput(input)}\n不正な手動点の保存可否`, isValidRoundScore(input), false);
  });

  test('勝者未選択では候補がなく、保存できず、両者とも0点', () => {
    check('勝者未選択時の候補', availableLoserScores(emptyRound), []);
    check('勝者未選択時の保存可否', isValidRoundScore(emptyRound), false);
    checkPoints(emptyRound, { red: 0, blue: 0 }, describeInput(emptyRound));
  });

  test('反則減点は手動の基本点から引き、同点も逆転も認める', () => {
    for (const deductions of [1, 2]) {
      const input = { ...draft, red: { knockdowns: 0, deductions } };
      const next = normalizeRoundDraft(input);
      checkPoints(next, { red: 10, blue: 9 }, describeInput(input));
    }
  });
});

describe('ダウンと反則減点の全組み合わせ', () => {
  test('自動計算320通りの基本点と最終点', () => {
    check('自動計算の検証件数', automatic.length, 320);
    for (const input of automatic) {
      const context = describeInput(input);
      check(`${context}\n自動採点の保存可否`, isValidRoundScore(input), true);
      checkPoints(input, basicPoints(input.winner, ruleFor(input)!.automatic), context);
    }
  });

  test('手動変更480通りで反則減点を変えても指定した基本点を保つ', () => {
    check('手動変更の検証件数', manual.length, 480);
    for (const input of manual) {
      const context = describeInput(input);
      check(`${context}\n手動採点の保存可否`, isValidRoundScore(input), true);
      const next = normalizeRoundDraft({
        ...input,
        red: { ...input.red },
        blue: { ...input.blue },
      });
      check('反則減点を反映した後も勝者・カウント・手動点を維持', next, input, describeInput);
      checkPoints(next, basicPoints(input.winner, input.manualLoserScore), context);
    }
  });

  test('ダウンが多い選手を勝者とする192通りを拒否する', () => {
    const invalid = inputs.filter((input) => !ruleFor(input));
    check('無効な勝者の検証件数', invalid.length, 192);
    for (const input of invalid) {
      const context = describeInput(input);
      check(`${context}\n保存可否`, isValidRoundScore(input), false);
      check(`${context}\n勝者の解除`, normalizeRoundDraft(input).winner, null);
    }
  });

  test('6〜9点でも候補外の480通りは保存できない', () => {
    let checked = 0;
    for (const input of automatic) {
      for (const score of [6, 7, 8, 9]) {
        if (ruleFor(input)!.candidates.includes(score)) continue;
        const invalid = { ...input, manualLoserScore: score };
        check(
          `${describeInput(invalid)}\n候補外の点数の保存可否`,
          isValidRoundScore(invalid),
          false
        );
        checked++;
      }
    }
    check('候補外の手動点の検証件数', checked, 480);
  });

  test('自動と同じ点数を選ぶと手動指定だけを解除する', () => {
    check('自動点を選び直す検証件数', automatic.length, 320);
    for (const input of automatic) {
      const chosen = { ...input, manualLoserScore: ruleFor(input)!.automatic };
      check(
        `${describeInput(chosen)}\n自動に戻した後の採点`,
        normalizeRoundDraft(chosen),
        input,
        describeInput
      );
    }
  });

  test('赤青を入れ替えると自動・手動800通りの基本点と最終点が反転する', () => {
    for (const input of [...automatic, ...manual]) {
      const { basic, final } = calculateRoundPoints(input);
      const swapped: RoundScore = {
        ...input,
        winner: input.winner === 'red' ? 'blue' : 'red',
        red: input.blue,
        blue: input.red,
      };
      const result = calculateRoundPoints(swapped);
      const context = `${describeInput(input)}\n赤青の入れ替え後`;
      check(`${context}の基本点`, result.basic, { red: basic.blue, blue: basic.red }, scoreText);
      check(`${context}の最終点`, result.final, { red: final.blue, blue: final.red }, scoreText);
    }
  });

  test('手動採点からダウンを1回増減した1,472通りで勝者と点数を再判定する', () => {
    let checked = 0;
    for (const input of manual) {
      for (const side of corners) {
        for (const step of [-1, 1]) {
          const knockdowns = input[side].knockdowns + step;
          if (!counts.includes(knockdowns)) continue;
          const changed = { ...input, [side]: { ...input[side], knockdowns } };
          const rule = ruleFor(changed);
          const context = `${describeInput(input)}\n操作：${names[side]}のダウンを1回${
            step === 1 ? '増やす' : '減らす'
          }（変更後${knockdowns}回）`;
          // 1回刻みでは手動点が新しい自動値と一致するか、候補から外れる。
          const next = normalizeRoundDraft(changed);
          check(
            `${context}\n勝者・手動指定・カウント`,
            next,
            {
              ...changed,
              winner: rule ? input.winner : null,
              manualLoserScore: undefined,
            },
            describeInput
          );
          checkPoints(
            next,
            rule ? basicPoints(input.winner, rule.automatic) : { red: 0, blue: 0 },
            context
          );
          checked++;
        }
      }
    }
    check('ダウン増減の検証件数', checked, 1472);
  });
});
