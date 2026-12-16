export type Corner = 'red' | 'blue';
export type CornerCounts = { knockdowns: number; deductions: number };
export type RoundDraft = Record<Corner, CornerCounts> & { winner: Corner | null };
export type RoundScore = RoundDraft & { winner: Corner };
export type Points = Record<Corner, number>;

export const emptyRound: RoundDraft = {
  winner: null,
  red: { knockdowns: 0, deductions: 0 },
  blue: { knockdowns: 0, deductions: 0 },
};

export const MAX_ROUND_COUNT = 3;

export const calculateRoundPoints = ({ winner, red, blue }: RoundDraft) => {
  if (winner === null) return { basic: { red: 0, blue: 0 }, final: { red: 0, blue: 0 } };

  const basic = {
    red: winner === 'red' ? 10 : 9 - Math.max(0, red.knockdowns - blue.knockdowns),
    blue: winner === 'blue' ? 10 : 9 - Math.max(0, blue.knockdowns - red.knockdowns),
  };

  return {
    basic,
    final: { red: basic.red - red.deductions, blue: basic.blue - blue.deductions },
  };
};
