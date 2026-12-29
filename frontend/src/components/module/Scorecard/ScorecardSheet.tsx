import { useId, useRef, useState } from 'react';
import type { RefObject } from 'react';
import clsx from 'clsx';
import { MatchResultSummary } from '@/components/module/MatchComponent/component/MatchInfo/components/MatchResultSummary';
import { formatScorecardTime } from '@/hooks/useScorecardWindow';
import type { MatchDataType } from '@/types';
import { FinishScorecardDialog } from './FinishScorecardDialog';
import { RoundScoreDialog } from './RoundScoreDialog';
import { calculateRoundPoints, isValidRoundScore } from './roundScore';
import type { Corner, CornerCounts, Points, RoundScore } from './roundScore';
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
  isScoringAvailable: boolean;
  canEdit: boolean;
  canEditNow: () => boolean;
  pageNotices: ScorecardPageNoticesProps;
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

const cornerHeaderClass =
  'relative grid min-h-[106px] grid-cols-2 border-y border-stone-600 bg-[#202021] pc:min-h-[130px]';
const roundTableRegionClass = 'mx-auto mt-4 max-w-[680px]';
const tableStatusClass = 'flow-root min-h-16';

const issueMessage = {
  load: 'ブラウザに保存された採点を読み込めませんでした。',
  save: 'ブラウザに採点を保存できませんでした。入力を残しています。もう一度お試しください。',
  conflict: '別のタブで採点が更新されました。ブラウザから採点を読み込み直してください。',
};

export const ScorecardSheetLoading = () => (
  <div role="status">
    <span className="sr-only">試合情報を読み込み中…</span>
    <div aria-hidden="true">
      <div className={cornerHeaderClass}>
        <div className="m-auto h-4 w-1/2 rounded bg-stone-700" />
        <div className="m-auto h-4 w-1/2 rounded bg-stone-700" />
      </div>
      <div className={roundTableRegionClass}>
        <div className={tableStatusClass} />
        <div className="divide-y divide-stone-600 border-y border-stone-600 bg-[#202021]">
          {[1, 2, 3, 4].map((row) => (
            <div key={row} className="flex h-16 items-center justify-center">
              <div className="h-4 w-12 rounded bg-stone-700" />
            </div>
          ))}
        </div>
      </div>
    </div>
  </div>
);

export const ScorecardSheet = ({
  match,
  storageKey,
  scheduledRounds,
  isScoringAvailable,
  canEdit,
  canEditNow,
  pageNotices,
}: Props) => {
  const [editing, setEditing] = useState<Editor | null>(null);
  const roundCount = scheduledRounds ?? 0;
  const { draft, issue, isSaving, reloadDraft, saveChange, dismissSaveError } = useRoundScoreDraft(
    storageKey,
    (change, current) => {
      if (!canEditNow()) return false;
      if (change.type === 'resume') return Boolean(current.finish);
      if (change.type === 'round') {
        return (
          canScoreRound(change.round, roundCount, current.finish) &&
          (!change.score || isValidRoundScore(change.score))
        );
      }

      const { round, gaps } = getFinishCandidate(current.rounds, roundCount);
      return (
        !current.finish &&
        gaps.length === 0 &&
        change.finish.round === round &&
        isFinishResult(change.finish.reason, change.finish.result)
      );
    },
  );
  const { rounds: scores, finish } = draft;
  const isDraftBlocked = issue === 'load' || issue === 'conflict';
  const canOpenEditor = canEdit && !isDraftBlocked;
  const canShowRoundScoringButtons = isScoringAvailable && !isDraftBlocked;
  const finishCandidate = getFinishCandidate(scores, roundCount);
  const tableSectionRef = useRef<HTMLDivElement>(null);
  const scorecardId = useId();
  const nameIds = { red: `${scorecardId}-red-name`, blue: `${scorecardId}-blue-name` };
  const names = { red: match.redBoxer.name, blue: match.blueBoxer.name };

  const rounds = Array.from(
    { length: Math.min(roundCount, finish?.round ?? roundCount) },
    (_, index) => {
      const round = index + 1;
      const score = scores[round];
      const isScoringRound = canScoreRound(round, roundCount, finish);
      return {
        round,
        score,
        points: score ? calculateRoundPoints(score).final : undefined,
        showRoundScoringButton: canShowRoundScoringButtons && isScoringRound,
        canOpenRound: canOpenEditor && isScoringRound,
      };
    },
  );
  const showRoundHint = rounds.some(({ showRoundScoringButton }) => showRoundScoringButton);
  const totals = rounds.reduce<Points | undefined>((sum, { points }) => {
    if (!points) return sum;
    return { red: (sum?.red ?? 0) + points.red, blue: (sum?.blue ?? 0) + points.blue };
  }, undefined);
  const complete =
    !finish && rounds.length > 0 && rounds.every(({ points }) => points !== undefined);
  const hasHiddenRounds = Object.keys(scores).some(
    (round) => Number(round) > (scheduledRounds ?? 0),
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
      <ScorecardHeader names={names} nameIds={nameIds} totals={totals} />
      <div
        ref={tableSectionRef}
        tabIndex={-1}
        className={roundTableRegionClass}
        aria-label="ラウンド採点"
      >
        <div className={tableStatusClass}>
          <ScorecardPageNotices {...pageNotices} />
          <UserScoringResult finish={finish} complete={complete} />
          <ScorecardNotices
            showRoundHint={showRoundHint}
            issue={editing ? undefined : issue}
            scheduledRoundsUnknown={scheduledRounds === null}
            hasHiddenRounds={hasHiddenRounds}
            onReloadDraft={reloadDraft}
          />
        </div>
        {rounds.length > 0 && (
          <ScorecardRoundTable
            rounds={rounds}
            scorecardId={scorecardId}
            nameIds={nameIds}
            roundButtonsDisabled={isSaving && !editing}
            onOpenRound={(round, opener) => {
              if (!isSaving && canEditNow()) setEditing({ type: 'round', round, opener });
            }}
          />
        )}
        {canOpenEditor && (finish || (roundCount > 0 && !complete)) && (
          <ScorecardActions
            canResume={Boolean(finish)}
            isSaving={isSaving}
            onResume={() => void save({ type: 'resume' })}
            onFinish={(opener) => {
              if (!isSaving && canEditNow()) {
                setEditing({ type: 'finish', reviewedRound: finishCandidate.round, opener });
              }
            }}
          />
        )}
      </div>
      {match.result && <OfficialResult result={match.result} />}
      <ScorecardEditorDialog
        editing={editing}
        names={names}
        scores={scores}
        finishCandidate={finishCandidate}
        fallbackFocus={tableSectionRef}
        canEdit={canEdit}
        canEditRound={(round) => canEdit && canScoreRound(round, roundCount, finish)}
        canSave={issue !== 'conflict'}
        isSaving={isSaving}
        saveError={issue && issueMessage[issue]}
        save={save}
        closeEditor={closeEditor}
        onReviewFinish={setEditing}
      />
    </>
  );
};

type ScorecardPageNoticesProps = {
  checkingDraftOwner: boolean;
  draftOwnerUnavailable: boolean;
  windowUnavailable: boolean;
  opensAt: number | undefined;
  windowClosed: boolean;
  isRetryingWindow: boolean;
  onRetryDraftOwner: () => void;
  onRetryWindow: () => void;
};

const ScorecardPageNotices = ({
  checkingDraftOwner,
  draftOwnerUnavailable,
  windowUnavailable,
  opensAt,
  windowClosed,
  isRetryingWindow,
  onRetryDraftOwner,
  onRetryWindow,
}: ScorecardPageNoticesProps) => (
  <div className="mb-3 text-sm font-bold text-stone-300">
    {checkingDraftOwner && <p role="status">採点の保存先を確認しています…</p>}
    {draftOwnerUnavailable && (
      <>
        <p role="status">採点の保存先を確認できませんでした。</p>
        <button type="button" className="min-h-11 px-4 underline" onClick={onRetryDraftOwner}>
          保存先を再確認
        </button>
      </>
    )}
    {windowUnavailable ? (
      <>
        <p>採点の受付時刻を確認できませんでした。</p>
        <button
          type="button"
          onClick={onRetryWindow}
          disabled={isRetryingWindow}
          className="min-h-11 px-4 underline disabled:opacity-60"
        >
          再試行
        </button>
      </>
    ) : (
      <>
        {opensAt !== undefined && <p>{formatScorecardTime(opensAt)}から採点できます（日本時間）</p>}
        {windowClosed && <p>採点の受付は終了しました。</p>}
      </>
    )}
  </div>
);

const UserScoringResult = ({ finish, complete }: { finish?: FinishRecord; complete: boolean }) => (
  <>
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
  </>
);

const ScorecardNotices = ({
  showRoundHint,
  issue,
  scheduledRoundsUnknown,
  hasHiddenRounds,
  onReloadDraft,
}: {
  showRoundHint: boolean;
  issue: ReturnType<typeof useRoundScoreDraft>['issue'];
  scheduledRoundsUnknown: boolean;
  hasHiddenRounds: boolean;
  onReloadDraft: () => void;
}) => {
  return (
    <>
      {showRoundHint && (
        <p className="mb-3 text-sm font-bold text-stone-300">ラウンド行を押して採点</p>
      )}
      {(issue === 'load' || issue === 'conflict') && (
        <div className="mb-3 text-sm text-yellow-300">
          <p role="alert">{issueMessage[issue]}</p>
          <button type="button" className="min-h-11 px-3 underline" onClick={onReloadDraft}>
            ブラウザから採点を読み直す
          </button>
        </div>
      )}
      {issue === 'save' && (
        <p className="mb-3 text-sm text-yellow-300" role="alert">
          ブラウザに変更を保存できませんでした。もう一度お試しください。
        </p>
      )}
      {scheduledRoundsUnknown && <p>予定ラウンド数を取得できませんでした。</p>}
      {hasHiddenRounds && (
        <p className="mb-2 text-sm text-stone-300">
          現在の予定ラウンドを超える点数は集計から外しています。
        </p>
      )}
    </>
  );
};

const ScorecardActions = ({
  canResume,
  isSaving,
  onResume,
  onFinish,
}: {
  canResume: boolean;
  isSaving: boolean;
  onResume: () => void;
  onFinish: (opener: HTMLButtonElement) => void;
}) => (
  <div className="mt-4">
    {canResume ? (
      <button
        type="button"
        className="min-h-11 rounded-md border border-stone-500 px-5 font-bold hover:bg-stone-800 disabled:opacity-60"
        disabled={isSaving}
        onClick={onResume}
      >
        採点を再開
      </button>
    ) : (
      <button
        type="button"
        className="min-h-11 rounded-md border border-stone-500 px-5 font-bold hover:bg-stone-800 disabled:opacity-60"
        disabled={isSaving}
        onClick={(event) => onFinish(event.currentTarget)}
      >
        ここまでで終了
      </button>
    )}
  </div>
);

const OfficialResult = ({ result }: { result: NonNullable<MatchDataType['result']> }) => (
  <section className="mt-5" aria-labelledby="scorecard-official-result">
    <h2 id="scorecard-official-result" className="text-sm font-bold text-yellow-400">
      公式結果
    </h2>
    <MatchResultSummary result={result} />
  </section>
);

const ScorecardEditorDialog = ({
  editing,
  names,
  scores,
  finishCandidate,
  fallbackFocus,
  canEdit,
  canEditRound,
  canSave,
  isSaving,
  saveError,
  save,
  closeEditor,
  onReviewFinish,
}: {
  editing: Editor | null;
  names: Record<Corner, string>;
  scores: ReturnType<typeof useRoundScoreDraft>['draft']['rounds'];
  finishCandidate: ReturnType<typeof getFinishCandidate>;
  fallbackFocus: RefObject<HTMLDivElement>;
  canEdit: boolean;
  canEditRound: (round: number) => boolean;
  canSave: boolean;
  isSaving: boolean;
  saveError?: string;
  save: (change: DraftChange) => Promise<void>;
  closeEditor: () => void;
  onReviewFinish: (editor: Extract<Editor, { type: 'finish' }>) => void;
}) => (
  <>
    {editing?.type === 'round' && (
      <RoundScoreDialog
        round={editing.round}
        names={names}
        score={scores[editing.round]}
        opener={editing.opener}
        fallbackFocus={fallbackFocus}
        canEdit={canEditRound(editing.round)}
        canSave={canSave}
        isSaving={isSaving}
        saveError={saveError}
        onConfirm={(score) => void save({ type: 'round', round: editing.round, score })}
        onRemove={() => void save({ type: 'round', round: editing.round })}
        onClose={closeEditor}
      />
    )}
    {editing?.type === 'finish' && (
      <FinishScorecardDialog
        opener={editing.opener}
        fallbackFocus={fallbackFocus}
        reviewedRound={editing.reviewedRound}
        candidateRound={finishCandidate.round}
        gaps={finishCandidate.gaps}
        names={names}
        canEdit={canEdit}
        canSave={canSave}
        isSaving={isSaving}
        saveError={saveError}
        onReview={(reviewedRound) => onReviewFinish({ ...editing, reviewedRound })}
        onSave={(record) => void save({ type: 'finish', finish: record })}
        onClose={closeEditor}
      />
    )}
  </>
);

const ScorecardRoundTable = ({
  rounds,
  scorecardId,
  nameIds,
  roundButtonsDisabled,
  onOpenRound,
}: {
  rounds: {
    round: number;
    score?: RoundScore;
    points?: Points;
    showRoundScoringButton: boolean;
    canOpenRound: boolean;
  }[];
  scorecardId: string;
  nameIds: Record<Corner, string>;
  roundButtonsDisabled: boolean;
  onOpenRound: (round: number, opener: HTMLButtonElement) => void;
}) => (
  <table className="w-full table-fixed border-collapse" aria-label="ラウンド採点表">
    <colgroup>
      <col className="w-[35%]" />
      <col className="w-[30%]" />
      <col className="w-[35%]" />
    </colgroup>
    <tbody className="border-y border-stone-600 bg-[#202021]">
      {rounds.map(({ round, score, points, showRoundScoringButton, canOpenRound }) => (
        <tr
          key={round}
          className={clsx(
            'relative h-16 border-b border-stone-600',
            canOpenRound && 'cursor-pointer hover:bg-stone-800',
          )}
          onClick={
            canOpenRound
              ? (event) => {
                  const opener = event.currentTarget.querySelector('button');
                  if (opener) onOpenRound(round, opener);
                }
              : undefined
          }
        >
          <RoundScoreCell
            id={`${scorecardId}-${round}-red`}
            nameId={nameIds.red}
            corner="red"
            points={points}
            counts={score?.red}
          />
          <th scope="row" className="font-bold">
            <div className="flex h-14 items-center justify-center">
              {showRoundScoringButton ? (
                <button
                  type="button"
                  disabled={!canOpenRound || roundButtonsDisabled}
                  aria-label={`${round}Rを採点`}
                  className="h-full w-full focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-yellow-400"
                >
                  {round}R
                  <span
                    aria-hidden="true"
                    className="absolute right-2 top-1/2 -translate-y-full leading-4 text-stone-400"
                  >
                    ›
                  </span>
                </button>
              ) : (
                `${round}R`
              )}
            </div>
          </th>
          <RoundScoreCell
            id={`${scorecardId}-${round}-blue`}
            nameId={nameIds.blue}
            corner="blue"
            points={points}
            counts={score?.blue}
          />
        </tr>
      ))}
    </tbody>
  </table>
);

type RoundScoreCellProps = {
  id: string;
  nameId: string;
  corner: Corner;
  points?: Points;
  counts?: CornerCounts;
};

const RoundScoreCell = ({ id, nameId, corner, points, counts }: RoundScoreCellProps) => (
  <td id={id} aria-labelledby={`${nameId} ${id}`}>
    <div className={clsx('text-2xl font-bold', scoreColor(points, corner))}>
      {points?.[corner] ?? '-'}
    </div>
    <div className="flex h-4 justify-center gap-1.5 whitespace-nowrap text-xs font-medium text-stone-300">
      {counts && counts.knockdowns > 0 && <span>ダウン{counts.knockdowns}</span>}
      {counts && counts.deductions > 0 && <span>減点{counts.deductions}</span>}
    </div>
  </td>
);

const ScorecardHeader = ({
  names,
  nameIds,
  totals,
}: {
  names: Record<Corner, string>;
  nameIds: Record<Corner, string>;
  totals?: Points;
}) => (
  <div className={cornerHeaderClass}>
    <div className="absolute inset-y-4 left-1/2 w-px bg-stone-600" aria-hidden="true" />
    <div className="min-w-0 border-l-4 border-red-500 px-2 py-2.5 pc:px-4">
      <CornerTotal name={names.red} nameId={nameIds.red} side="red" totals={totals} />
    </div>
    <div className="min-w-0 border-r-4 border-blue-500 px-2 py-2.5 pc:px-4">
      <CornerTotal name={names.blue} nameId={nameIds.blue} side="blue" totals={totals} />
    </div>
  </div>
);

const CornerTotal = ({
  name,
  nameId,
  side,
  totals,
}: {
  name: string;
  nameId: string;
  side: Corner;
  totals?: Points;
}) => (
  <>
    <h2 id={nameId} className="text-sm font-black [overflow-wrap:anywhere] pc:text-xl">
      {name}
    </h2>
    <p
      className={clsx(
        'mt-1 text-4xl font-black leading-none pc:text-5xl',
        scoreColor(totals, side),
      )}
    >
      <span className="sr-only">
        {side === 'red' ? '赤' : '青'}の合計点{totals ? ` ${totals[side]}` : 'なし'}
      </span>
      <span aria-hidden="true">{totals?.[side] ?? '-'}</span>
    </p>
  </>
);
