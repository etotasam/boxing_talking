export type Corner = 'red' | 'blue';
export type CornerCounts = { knockdowns: number; deductions: number };
export type RoundDraft = Record<Corner, CornerCounts> & {
  winner: Corner | null;
  manualLoserScore?: number;
};
export type RoundScore = RoundDraft & { winner: Corner };
export type Points = Record<Corner, number>;

export const emptyRound: RoundDraft = {
  winner: null,
  red: { knockdowns: 0, deductions: 0 },
  blue: { knockdowns: 0, deductions: 0 },
};

export const MAX_ROUND_COUNT = 3;

export const canSelectWinner = ({ red, blue }: RoundDraft, corner: Corner) =>
  corner === 'red' ? red.knockdowns <= blue.knockdowns : blue.knockdowns <= red.knockdowns;

// 旧下書きの閲覧時は、勝者のダウンが多い場合も従来の10–9を維持する。
export const automaticLoserScore = ({ red, blue, winner }: RoundDraft) => {
  const difference = blue.knockdowns - red.knockdowns;
  return 9 - Math.max(0, winner === 'red' ? difference : -difference);
};

export const availableLoserScores = (draft: RoundDraft) => {
  if (!draft.winner || !canSelectWinner(draft, draft.winner)) return [];
  const automatic = automaticLoserScore(draft);
  return [9, 8, 7, 6].filter((score) => Math.abs(score - automatic) <= 1);
};

export const isValidRoundScore = (draft: RoundDraft): draft is RoundScore =>
  draft.winner !== null &&
  canSelectWinner(draft, draft.winner) &&
  (draft.manualLoserScore === undefined ||
    availableLoserScores(draft).includes(draft.manualLoserScore));

export const normalizeRoundDraft = (draft: RoundDraft): RoundDraft => {
  if (!draft.winner || !canSelectWinner(draft, draft.winner)) {
    return { ...draft, winner: null, manualLoserScore: undefined };
  }
  const manual = draft.manualLoserScore;
  if (manual === undefined) return draft;
  if (manual === automaticLoserScore(draft) || !availableLoserScores(draft).includes(manual)) {
    return { ...draft, manualLoserScore: undefined };
  }
  return draft;
};

export const calculateRoundPoints = (draft: RoundDraft) => {
  const { winner, red, blue, manualLoserScore } = draft;
  if (winner === null) return { basic: { red: 0, blue: 0 }, final: { red: 0, blue: 0 } };

  const loserScore = manualLoserScore ?? automaticLoserScore(draft);
  const basic = winner === 'red' ? { red: 10, blue: loserScore } : { red: loserScore, blue: 10 };
  return {
    basic,
    final: { red: basic.red - red.deductions, blue: basic.blue - blue.deductions },
  };
};
