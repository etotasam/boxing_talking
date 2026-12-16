import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import clsx from 'clsx';
import { MatchResultSummary } from '@/components/module/MatchComponent/component/MatchInfo/components/MatchResultSummary';
import type { MatchDataType } from '@/types';
import { FinishScorecardDialog } from './FinishScorecardDialog';
import { RoundScoreDialog } from './RoundScoreDialog';
import { calculateRoundPoints } from './roundScore';
import type { Corner, Points } from './roundScore';
import {
  finishReasons,
  finishResultLabels,
  getFinishCandidate,
  isFinishResult,
} from './scorecardFinish';
import type { FinishRecord } from './scorecardFinish';
import { useRoundScoreDraft } from './useRoundScoreDraft';
import type { DraftChange } from './useRoundScoreDraft';

type Props = {
  match: MatchDataType;
  storageKey: string | undefined;
  scheduledRounds?: number | null;
  canEdit: boolean;
  canEditNow: () => boolean;
  children: ReactNode;
};

type Editor =
  | { type: 'round'; round: number; opener: HTMLButtonElement }
  | { type: 'finish'; reviewedRound: number | null; opener: HTMLButtonElement };

const canScoreRound = (round: number, scheduledRounds: number, finish?: FinishRecord) =>
  round <= Math.min(scheduledRounds, finish?.round ?? scheduledRounds) &&
  !(finish?.reason === 'ko' && round === finish.round);

const scoreColor = (points: Points | undefined, side: Corner) => {
  if (!points) return 'text-stone-400';
  if (points.red === points.blue) return 'text-stone-100';
  if (side === 'red' && points.red > points.blue) return 'text-red-300';
  if (side === 'blue' && points.blue > points.red) return 'text-blue-300';
  return 'text-stone-100';
};

export const ScorecardSheet = ({
  match,
  storageKey,
  scheduledRounds,
  canEdit,
  canEditNow,
  children,
}: Props) => {
  const [editing, setEditing] = useState<Editor | null>(null);
  const roundCount = scheduledRounds ?? 0;
  const { draft, issue, isSaving, reloadDraft, saveChange, dismissSaveError } = useRoundScoreDraft(
    storageKey,
    (change, current) => {
      if (!canEditNow()) return false;
      if (change.type === 'resume') return Boolean(current.finish);
      if (change.type === 'round') {
        return canScoreRound(change.round, roundCount, current.finish);
      }

      const { round, gaps } = getFinishCandidate(current.rounds, roundCount);
      return (
        !current.finish &&
        gaps.length === 0 &&
        change.finish.round === round &&
        isFinishResult(change.finish.reason, change.finish.result)
      );
    }
  );
  const { rounds: scores, finish } = draft;
  const canOpenEditor = canEdit && issue !== 'load' && issue !== 'conflict';
  const finishCandidate = getFinishCandidate(scores, roundCount);
  const issueMessage = {
    load: 'ブラウザに保存された採点を読み込めませんでした。',
    save: 'ブラウザに採点を保存できませんでした。入力を残しています。もう一度お試しください。',
    conflict: '別のタブで採点が更新されました。ブラウザから採点を読み込み直してください。',
  };
  const tableSectionRef = useRef<HTMLDivElement>(null);
  const names = { red: match.redBoxer.name, blue: match.blueBoxer.name };

  const rounds = Array.from(
    { length: Math.min(roundCount, finish?.round ?? roundCount) },
    (_, index) => {
      const round = index + 1;
      const score = scores[round];
      return { round, points: score ? calculateRoundPoints(score).final : undefined };
    }
  );
  const totals = rounds.reduce<Points | undefined>((sum, { points }) => {
    if (!points) return sum;
    return { red: (sum?.red ?? 0) + points.red, blue: (sum?.blue ?? 0) + points.blue };
  }, undefined);
  const complete =
    !finish && rounds.length > 0 && rounds.every(({ points }) => points !== undefined);
  const hasHiddenRounds = Object.keys(scores).some(
    (round) => Number(round) > (scheduledRounds ?? 0)
  );
  const closeEditor = () => {
    if (isSaving) return;
    dismissSaveError();
    setEditing(null);
  };
  const save = async (change: DraftChange) => {
    if (await saveChange(change)) {
      if (change.type === 'resume') tableSectionRef.current?.focus();
      else setEditing(null);
    }
  };

  return (
    <>
      <div className="relative grid grid-cols-2 border-y border-stone-600 bg-[#202021]">
        <div className="absolute inset-y-4 left-1/2 w-px bg-stone-600" aria-hidden="true" />
        <div className="min-w-0 border-l-4 border-red-500 px-2 py-2.5 pc:px-4">
          <CornerTotal name={names.red} side="red" totals={totals} />
        </div>
        <div className="min-w-0 border-r-4 border-blue-500 px-2 py-2.5 pc:px-4">
          <CornerTotal name={names.blue} side="blue" totals={totals} />
        </div>
      </div>
      {match.result && (
        <section className="mt-5" aria-labelledby="scorecard-official-result">
          <h2 id="scorecard-official-result" className="text-sm font-bold text-yellow-400">
            公式結果
          </h2>
          <MatchResultSummary result={match.result} />
        </section>
      )}
      <div
        ref={tableSectionRef}
        tabIndex={-1}
        className="mx-auto max-w-[680px]"
        aria-label="ラウンド採点"
      >
        {children}
        {finish ? (
          <p className="mb-2 font-bold text-yellow-300" role="status">
            自分の記録：{finish.round}R {finishResultLabels[finish.result]}{' '}
            {finishReasons[finish.reason]}
          </p>
        ) : (
          complete && (
            <p className="mb-2 font-bold text-yellow-300" role="status">
              採点完了
            </p>
          )
        )}
        {canOpenEditor && rounds.some(({ round }) => canScoreRound(round, roundCount, finish)) && (
          <p className="mb-3 text-sm font-bold text-stone-300">ラウンド行を押して採点</p>
        )}
        {!editing && (issue === 'load' || issue === 'conflict') && (
          <div className="mb-3 text-sm text-yellow-300">
            <p role="alert">{issueMessage[issue]}</p>
            <button type="button" className="min-h-11 px-3 underline" onClick={reloadDraft}>
              ブラウザから採点を読み直す
            </button>
          </div>
        )}
        {!editing && issue === 'save' && (
          <p className="mb-3 text-sm text-yellow-300" role="alert">
            ブラウザに変更を保存できませんでした。もう一度お試しください。
          </p>
        )}
        {scheduledRounds === null && <p>予定ラウンド数を取得できませんでした。</p>}
        {hasHiddenRounds && (
          <p className="mb-2 text-sm text-stone-300">
            現在の予定ラウンドを超える点数は集計から外しています。
          </p>
        )}
        {rounds.length > 0 && (
          <table className="w-full table-fixed border-collapse" aria-label="ラウンド採点表">
            <thead>
              <tr className="text-sm">
                <th className="w-1/4 pb-1 text-red-400" scope="col">
                  赤
                </th>
                <th scope="col">
                  <span className="sr-only">ラウンド</span>
                </th>
                <th className="w-1/4 pb-1 text-blue-400" scope="col">
                  青
                </th>
              </tr>
            </thead>
            <tbody className="border-y border-stone-600 bg-[#202021]">
              {rounds.map(({ round, points }) => {
                const canOpenRound = canOpenEditor && canScoreRound(round, roundCount, finish);
                return (
                  <tr
                    key={round}
                    className={clsx(
                      'relative h-14 border-b border-stone-600',
                      canOpenRound && 'cursor-pointer hover:bg-stone-800 focus-within:bg-stone-800'
                    )}
                    onClick={
                      canOpenRound
                        ? (event) => {
                            const opener = event.currentTarget.querySelector('button');
                            if (opener && !isSaving && canEditNow())
                              setEditing({ type: 'round', round, opener });
                          }
                        : undefined
                    }
                  >
                    <td className={clsx('text-2xl font-bold', scoreColor(points, 'red'))}>
                      {points?.red ?? '-'}
                    </td>
                    <th scope="row" className="font-bold">
                      {canOpenRound ? (
                        <button
                          type="button"
                          disabled={isSaving && !editing}
                          aria-label={`${round}Rを採点`}
                          className="h-14 w-full focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-yellow-400"
                        >
                          {round}R
                          <span aria-hidden="true" className="absolute right-2 text-stone-400">
                            ›
                          </span>
                        </button>
                      ) : (
                        `${round}R`
                      )}
                    </th>
                    <td className={clsx('text-2xl font-bold', scoreColor(points, 'blue'))}>
                      {points?.blue ?? '-'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {canOpenEditor && (finish || (roundCount > 0 && !complete)) && (
          <div className="mt-4">
            {finish ? (
              <button
                type="button"
                className="min-h-11 rounded-md border border-stone-500 px-5 font-bold hover:bg-stone-800 disabled:opacity-60"
                disabled={isSaving}
                onClick={() => void save({ type: 'resume' })}
              >
                採点を再開
              </button>
            ) : (
              <button
                type="button"
                className="min-h-11 rounded-md border border-stone-500 px-5 font-bold hover:bg-stone-800 disabled:opacity-60"
                disabled={isSaving}
                onClick={(event) => {
                  if (!isSaving && canEditNow())
                    setEditing({
                      type: 'finish',
                      reviewedRound: finishCandidate.round,
                      opener: event.currentTarget,
                    });
                }}
              >
                ここまでで終了
              </button>
            )}
          </div>
        )}
      </div>
      {editing?.type === 'round' && (
        <RoundScoreDialog
          round={editing.round}
          names={names}
          score={scores[editing.round]}
          opener={editing.opener}
          fallbackFocus={tableSectionRef}
          canEdit={canEdit && canScoreRound(editing.round, roundCount, finish)}
          canSave={issue !== 'conflict'}
          isSaving={isSaving}
          saveError={issue && issueMessage[issue]}
          onConfirm={(score) => void save({ type: 'round', round: editing.round, score })}
          onRemove={() => void save({ type: 'round', round: editing.round })}
          onClose={closeEditor}
        />
      )}
      {editing?.type === 'finish' && (
        <FinishScorecardDialog
          opener={editing.opener}
          fallbackFocus={tableSectionRef}
          reviewedRound={editing.reviewedRound}
          candidateRound={finishCandidate.round}
          gaps={finishCandidate.gaps}
          names={names}
          canEdit={canEdit}
          canSave={issue !== 'conflict'}
          isSaving={isSaving}
          saveError={issue && issueMessage[issue]}
          onReview={(reviewedRound) => setEditing({ ...editing, reviewedRound })}
          onSave={(record) => void save({ type: 'finish', finish: record })}
          onClose={closeEditor}
        />
      )}
    </>
  );
};

const CornerTotal = ({ name, side, totals }: { name: string; side: Corner; totals?: Points }) => (
  <>
    <h2 className="text-sm font-black [overflow-wrap:anywhere] pc:text-xl">{name}</h2>
    <p
      className={clsx(
        'mt-1 text-4xl font-black leading-none pc:text-5xl',
        scoreColor(totals, side)
      )}
    >
      <span className="sr-only">
        {side === 'red' ? '赤' : '青'}の合計点{totals ? ` ${totals[side]}` : 'なし'}
      </span>
      <span aria-hidden="true">{totals?.[side] ?? '-'}</span>
    </p>
  </>
);
