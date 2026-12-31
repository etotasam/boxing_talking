import type { RoundScore } from './roundScore';

export type RoundScores = Partial<Record<number, RoundScore>>;

export const finishReasons = {
  ko: 'KO',
  tko: 'TKO',
  disqualification: '相手の失格',
  technicalDecision: '負傷判定',
  noContest: 'ノーコンテスト',
  other: 'その他',
} as const;

export type FinishReason = keyof typeof finishReasons;
export type FinishResult = 'red' | 'blue' | 'draw' | 'none';
export type FinishRecord = { round: number; reason: FinishReason; result: FinishResult };

export const isFinishReason = (reason: unknown): reason is FinishReason =>
  typeof reason === 'string' && Object.prototype.hasOwnProperty.call(finishReasons, reason);

export const allowsDraw = (reason: FinishReason) =>
  reason === 'technicalDecision' || reason === 'other';

export const isFinishResult = (reason: FinishReason, result: unknown): result is FinishResult => {
  if (reason === 'noContest') return result === 'none';
  return result === 'red' || result === 'blue' || (result === 'draw' && allowsDraw(reason));
};

export const getFinishCandidate = (scores: RoundScores, scheduledRounds: number) => {
  const scoredRounds = Object.keys(scores)
    .map(Number)
    .filter((round) => round <= scheduledRounds);
  const lastScored = Math.max(0, ...scoredRounds);
  const gaps = Array.from({ length: lastScored }, (_, index) => index + 1).filter(
    (round) => !scores[round]
  );
  return { round: lastScored < scheduledRounds ? lastScored + 1 : null, gaps };
};

export const finishResultLabels: Record<FinishResult, string> = {
  red: '赤',
  blue: '青',
  draw: '引き分け',
  none: '勝者なし',
};
