import { useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import clsx from 'clsx';
import { ScorecardDialog } from './ScorecardDialog';
import {
  automaticLoserScore,
  availableLoserScores,
  calculateRoundPoints,
  canSelectWinner,
  emptyRound,
  isValidRoundScore,
  MAX_ROUND_COUNT,
  normalizeRoundDraft,
} from './roundScore';
import type { Corner, CornerCounts, RoundDraft, RoundScore } from './roundScore';

type Props = {
  round: number;
  names: Record<Corner, string>;
  score: RoundScore | undefined;
  opener: HTMLButtonElement;
  fallbackFocus: RefObject<HTMLElement>;
  canEdit: boolean;
  canSave: boolean;
  isSaving: boolean;
  saveError?: string;
  onConfirm: (score: RoundScore) => void;
  onRemove: () => void;
  onClose: () => void;
};

const cornerNames = { red: '赤', blue: '青' };
const cornerStyle = {
  red: 'border-red-400 text-red-300',
  blue: 'border-blue-400 text-blue-300',
};
const countLabels = { knockdowns: 'ダウン', deductions: '減点' };

export const RoundScoreDialog = ({
  round,
  names,
  score,
  opener,
  fallbackFocus,
  canEdit,
  canSave,
  isSaving,
  saveError,
  onConfirm,
  onRemove,
  onClose,
}: Props) => {
  const [draft, setDraft] = useState(() => normalizeRoundDraft(score ?? emptyRound));
  const disabled = !canEdit || isSaving;
  const changeCount = (corner: Corner, field: keyof CornerCounts, delta: number) => {
    setDraft((current) => {
      const count = Math.max(0, Math.min(MAX_ROUND_COUNT, current[corner][field] + delta));
      return normalizeRoundDraft({
        ...current,
        [corner]: { ...current[corner], [field]: count },
      });
    });
  };

  return (
    <ScorecardDialog
      title={`${round}Rの採点`}
      opener={opener}
      fallbackFocus={fallbackFocus}
      onClose={onClose}
    >
      <p className="mt-3 text-center text-sm font-bold text-stone-300">ラウンドを取った選手</p>
      {draft.winner === null && draft.red.knockdowns !== draft.blue.knockdowns && (
        <p role="status" className="mt-1 text-center text-sm text-yellow-300">
          ダウンが少ない選手を選んでください。
        </p>
      )}
      <div className="mt-2 grid grid-cols-2 gap-2 pc:gap-4">
        {(['red', 'blue'] as const).map((corner) => (
          <button
            key={corner}
            type="button"
            aria-label={`${cornerNames[corner]}コーナーの${names[corner]}を勝者に選ぶ`}
            aria-pressed={draft.winner === corner}
            className={clsx(
              'min-h-11 min-w-0 rounded-md border px-1.5 py-2 text-sm font-bold [overflow-wrap:anywhere] focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-300 disabled:opacity-60 pc:text-base',
              cornerStyle[corner],
              draft.winner === corner ? 'bg-stone-700 ring-1 ring-inset' : 'bg-stone-950'
            )}
            disabled={disabled || !canSelectWinner(draft, corner)}
            onClick={() =>
              setDraft((current) =>
                current.winner === corner
                  ? current
                  : { ...current, winner: corner, manualLoserScore: undefined }
              )
            }
          >
            {names[corner]}
          </button>
        ))}
        {(['red', 'blue'] as const).map((corner) => (
          <div key={corner} className="space-y-2">
            {(['knockdowns', 'deductions'] as const).map((field) => (
              <CountControl
                key={field}
                label={countLabels[field]}
                boxer={`${cornerNames[corner]}コーナーの${names[corner]}`}
                count={draft[corner][field]}
                color={corner}
                disabled={disabled}
                onChange={(delta) => changeCount(corner, field, delta)}
              />
            ))}
          </div>
        ))}
      </div>
      <RoundPointsEditor
        draft={draft}
        disabled={disabled || !canSave}
        onChange={(manualLoserScore) =>
          setDraft((current) => normalizeRoundDraft({ ...current, manualLoserScore }))
        }
      />
      {!canEdit && (
        <p className="mt-3 text-center text-sm text-yellow-300" role="status">
          現在このラウンドは編集できません。
        </p>
      )}
      {saveError && (
        <p role="alert" className="mt-3 text-center text-sm text-yellow-300">
          {saveError}
        </p>
      )}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          className="min-h-11 rounded-md border border-stone-500 px-2 text-sm font-bold hover:bg-stone-800 focus-visible:outline-yellow-300"
          onClick={onClose}
          disabled={isSaving}
        >
          キャンセル
        </button>
        <button
          type="button"
          className="min-h-11 rounded-md bg-yellow-400 px-2 text-sm font-bold text-stone-950 hover:bg-yellow-300 focus-visible:outline-yellow-300 disabled:bg-stone-700 disabled:text-stone-400"
          disabled={disabled || !canSave || !isValidRoundScore(draft)}
          onClick={() => {
            if (isValidRoundScore(draft)) onConfirm(draft);
          }}
        >
          採点を反映
        </button>
      </div>
      {score && (
        <button
          type="button"
          className="mx-auto mt-1 block min-h-11 px-3 text-sm text-stone-300 underline focus-visible:outline-yellow-300 disabled:opacity-50"
          disabled={!canEdit || !canSave || isSaving}
          onClick={onRemove}
        >
          採点を取り消す
        </button>
      )}
    </ScorecardDialog>
  );
};

type CountProps = {
  label: string;
  boxer: string;
  count: number;
  color: Corner;
  disabled: boolean;
  onChange: (delta: number) => void;
};

const CountControl = ({ label, boxer, count, color, disabled, onChange }: CountProps) => (
  <div
    className={clsx(
      'rounded-md border bg-stone-950 px-0.5 pb-0.5 pt-1 text-center',
      count ? cornerStyle[color] : 'border-stone-700 text-stone-300'
    )}
    role="group"
    aria-label={`${boxer}の${label}`}
  >
    <span className="text-xs font-bold">{label}</span>
    <div className="grid grid-cols-[44px_1fr_44px] items-center pc:gap-2">
      <button
        type="button"
        className="h-11 rounded text-xl hover:bg-stone-800 focus-visible:outline-yellow-300 disabled:opacity-40"
        aria-label={`${boxer}の${label}を減らす`}
        disabled={disabled || count === 0}
        onClick={() => onChange(-1)}
      >
        −
      </button>
      <span className="text-lg font-bold tabular-nums">{count}</span>
      <button
        type="button"
        className="h-11 rounded text-xl hover:bg-stone-800 focus-visible:outline-yellow-300 disabled:opacity-40"
        aria-label={`${boxer}の${label}を増やす`}
        disabled={disabled || count >= MAX_ROUND_COUNT}
        onClick={() => onChange(1)}
      >
        +
      </button>
    </div>
  </div>
);

type RoundPointsEditorProps = {
  draft: RoundDraft;
  disabled: boolean;
  onChange: (score?: number) => void;
};

const RoundPointsEditor = ({ draft, disabled, onChange }: RoundPointsEditorProps) => {
  const [expanded, setExpanded] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const { basic, final } = calculateRoundPoints(draft);
  const automatic = automaticLoserScore(draft);
  const isManual = draft.manualLoserScore !== undefined;
  const open = expanded && draft.winner !== null;
  const select = (score?: number) => {
    onChange(score);
    setExpanded(false);
    toggle.current?.focus();
  };

  return (
    <div className="mt-4 space-y-1 rounded-md border border-stone-700 bg-stone-950 px-3 py-2 text-center">
      <ScorePreview label="基本点" {...basic}>
        <button
          type="button"
          ref={toggle}
          aria-expanded={open}
          disabled={disabled || !draft.winner}
          className="min-h-11 min-w-11 text-sm font-bold text-yellow-300 underline underline-offset-4 focus-visible:outline-yellow-300 disabled:opacity-40"
          onClick={() => setExpanded(!open)}
        >
          {open ? '閉じる' : '変更'}
        </button>
      </ScorePreview>
      {open && (
        <div className="flex gap-2" role="group" aria-label="基本点の候補">
          {availableLoserScores(draft).map((score) => {
            const red = draft.winner === 'red' ? 10 : score;
            const blue = draft.winner === 'blue' ? 10 : score;
            const selected = score === (draft.manualLoserScore ?? automatic);
            return (
              <button
                key={score}
                type="button"
                aria-label={`赤${red}点、青${blue}点${score === automatic ? '（自動計算）' : ''}`}
                aria-pressed={selected}
                disabled={disabled}
                className={clsx(
                  'min-h-11 flex-1 rounded-md border py-1 font-bold tabular-nums focus-visible:outline-yellow-300 disabled:opacity-50',
                  selected ? 'border-yellow-400 bg-stone-800' : 'border-stone-600'
                )}
                onClick={() => select(score)}
              >
                <span className="text-red-300">{red}</span> –{' '}
                <span className="text-blue-300">{blue}</span>
                {score === automatic && (
                  <span className="block text-xs font-normal text-stone-300">自動計算</span>
                )}
              </button>
            );
          })}
        </div>
      )}
      <div className="grid min-h-11 grid-cols-[1fr_auto_1fr] items-center text-sm">
        <span
          role="status"
          aria-label="基本点の計算方法"
          className={clsx('col-start-2', isManual ? 'text-yellow-400' : 'text-stone-300')}
        >
          {draft.winner && (isManual ? '手動変更' : '自動計算')}
        </span>
        {isManual && (
          <button
            type="button"
            className="min-h-11 justify-self-start pl-3 text-yellow-300 underline underline-offset-4 focus-visible:outline-yellow-300 disabled:opacity-50"
            disabled={disabled}
            onClick={() => select()}
          >
            自動に戻す
          </button>
        )}
      </div>
      <ScorePreview label="最終点" {...final} />
    </div>
  );
};

type ScorePreviewProps = { label: string; red: number; blue: number; children?: ReactNode };

const ScorePreview = ({ label, red, blue, children }: ScorePreviewProps) => (
  <div
    className="grid min-h-8 grid-cols-[1fr_7rem_1fr] items-center font-bold tabular-nums"
    role="group"
    aria-label={label}
  >
    <span className="text-red-300">
      <span className="sr-only">赤 </span>
      {red}
    </span>
    <div className="flex items-center justify-center gap-1 text-sm font-normal text-stone-300">
      {label}
      {children}
    </div>
    <span className="text-blue-300">
      <span className="sr-only">青 </span>
      {blue}
    </span>
  </div>
);
