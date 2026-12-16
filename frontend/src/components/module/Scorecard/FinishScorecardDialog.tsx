import { useState } from 'react';
import type { ComponentProps } from 'react';
import clsx from 'clsx';
import { ScorecardDialog } from './ScorecardDialog';
import { allowsDraw, finishReasons, isFinishReason, isFinishResult } from './scorecardFinish';
import type { FinishReason, FinishRecord, FinishResult } from './scorecardFinish';
import type { Corner } from './roundScore';

type Props = Omit<ComponentProps<typeof ScorecardDialog>, 'title' | 'children'> & {
  reviewedRound: number | null;
  candidateRound: number | null;
  gaps: number[];
  names: Record<Corner, string>;
  canEdit: boolean;
  canSave: boolean;
  isSaving: boolean;
  saveError?: string;
  onReview: (round: number) => void;
  onSave: (record: FinishRecord) => void;
};

const optionClass =
  'min-h-11 rounded-md border px-2 py-2 text-sm font-bold [overflow-wrap:anywhere] focus-visible:outline-yellow-300 disabled:opacity-60';
const neutralButton =
  'min-h-11 rounded-md border border-stone-500 px-3 text-sm font-bold hover:bg-stone-800 focus-visible:outline-yellow-300 disabled:opacity-60';
const saveButton =
  'min-h-11 rounded-md bg-yellow-400 px-3 text-sm font-bold text-stone-950 hover:bg-yellow-300 focus-visible:outline-yellow-300 disabled:bg-stone-700 disabled:text-stone-400';
const corners = ['red', 'blue'] as const;

export const FinishScorecardDialog = ({
  reviewedRound,
  candidateRound,
  gaps,
  names,
  canEdit,
  canSave,
  isSaving,
  saveError,
  onReview,
  onSave,
  ...dialog
}: Props) => {
  const [reason, setReason] = useState<FinishReason>();
  const [winner, setWinner] = useState<Exclude<FinishResult, 'none'>>();
  const result = reason === 'noContest' ? 'none' : winner;
  const needsReview = reviewedRound !== candidateRound;
  const hasGaps = gaps.length > 0;
  const disabled = !canEdit || isSaving;
  const canConfirm =
    !disabled &&
    canSave &&
    !needsReview &&
    candidateRound !== null &&
    reason !== undefined &&
    isFinishResult(reason, result);
  const title = hasGaps
    ? '未採点のラウンド'
    : candidateRound === null
    ? '試合の終了記録'
    : `${candidateRound}R決着`;

  return (
    <ScorecardDialog title={title} {...dialog}>
      {hasGaps ? (
        <p className="mt-4 text-center text-sm" role="alert">
          {gaps.map((round) => `${round}R`).join('、')}が未採点です。
        </p>
      ) : candidateRound === null ? (
        <p className="mt-4 text-center text-sm" role="alert">
          現在の採点内容では決着を記録できません。採点表を確認してください。
        </p>
      ) : (
        <>
          {needsReview && (
            <div className="mt-4 text-center text-sm text-yellow-300" role="status">
              <p>決着ラウンドが変わりました。もう一度確認してください。</p>
              <button
                type="button"
                className={neutralButton}
                disabled={disabled || !canSave}
                onClick={() => onReview(candidateRound)}
              >
                {candidateRound}R決着を確認
              </button>
            </div>
          )}
          <fieldset className="mt-4" disabled={disabled}>
            <legend className="text-sm font-bold text-stone-300">勝者</legend>
            {reason === 'noContest' ? (
              <p className="mt-2 rounded-md border border-stone-600 p-2 text-center text-sm">
                勝者なし
              </p>
            ) : (
              <div className="mt-2 grid grid-cols-2 gap-2">
                {corners.map((corner) => (
                  <button
                    key={corner}
                    type="button"
                    aria-pressed={winner === corner}
                    aria-label={`${corner === 'red' ? '赤' : '青'}コーナーの${
                      names[corner]
                    }を勝者に選ぶ`}
                    className={clsx(
                      optionClass,
                      corner === 'red'
                        ? 'border-red-400 text-red-300'
                        : 'border-blue-400 text-blue-300',
                      winner === corner ? 'bg-stone-700 ring-1 ring-inset' : 'bg-stone-950'
                    )}
                    onClick={() => setWinner(corner)}
                  >
                    {names[corner]}
                  </button>
                ))}
                {reason && allowsDraw(reason) && (
                  <button
                    type="button"
                    aria-pressed={winner === 'draw'}
                    className={clsx(
                      optionClass,
                      'col-span-2 border-stone-500',
                      winner === 'draw' && 'bg-stone-700'
                    )}
                    onClick={() => setWinner('draw')}
                  >
                    引き分け
                  </button>
                )}
              </div>
            )}
          </fieldset>
          <fieldset className="mt-4" disabled={disabled}>
            <legend className="text-sm font-bold text-stone-300">決着理由</legend>
            <div className="mt-2 grid grid-cols-2 gap-2 pc:grid-cols-3">
              {Object.keys(finishReasons)
                .filter(isFinishReason)
                .map((key) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={reason === key}
                    className={clsx(
                      optionClass,
                      reason === key
                        ? 'border-yellow-400 bg-stone-800 text-yellow-300'
                        : 'border-stone-600 bg-stone-950'
                    )}
                    onClick={() => {
                      setReason(key);
                      if (key === 'noContest' || (winner === 'draw' && !allowsDraw(key)))
                        setWinner(undefined);
                    }}
                  >
                    {finishReasons[key]}
                  </button>
                ))}
            </div>
          </fieldset>
        </>
      )}
      {!canEdit && (
        <p className="mt-3 text-center text-sm text-yellow-300" role="status">
          現在は決着を保存できません。
        </p>
      )}
      {saveError && (
        <p role="alert" className="mt-3 text-center text-sm text-yellow-300">
          {saveError}
        </p>
      )}
      {hasGaps || candidateRound === null ? (
        <button
          type="button"
          className={clsx(neutralButton, 'mx-auto mt-4 block')}
          onClick={dialog.onClose}
        >
          採点表に戻る
        </button>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            className={neutralButton}
            onClick={dialog.onClose}
            disabled={isSaving}
          >
            キャンセル
          </button>
          <button
            type="button"
            className={saveButton}
            disabled={!canConfirm}
            onClick={() => {
              if (canConfirm) onSave({ round: candidateRound, reason, result });
            }}
          >
            保存
          </button>
        </div>
      )}
    </ScorecardDialog>
  );
};
