import { useState } from 'react';
import type { RefObject } from 'react';
import clsx from 'clsx';
import { ScorecardDialog } from './ScorecardDialog';
import { calculateRoundPoints, emptyRound, MAX_ROUND_COUNT } from './roundScore';
import type { Corner, CornerCounts, RoundScore } from './roundScore';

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
  const [draft, setDraft] = useState(() => score ?? emptyRound);
  const { basic, final } = calculateRoundPoints(draft);
  const changeCount = (corner: Corner, field: keyof CornerCounts, delta: number) => {
    setDraft((current) => ({
      ...current,
      [corner]: {
        ...current[corner],
        [field]: Math.max(0, Math.min(MAX_ROUND_COUNT, current[corner][field] + delta)),
      },
    }));
  };

  return (
    <ScorecardDialog
      title={`${round}Rの採点`}
      opener={opener}
      fallbackFocus={fallbackFocus}
      onClose={onClose}
    >
      <p className="mt-3 text-center text-sm font-bold text-stone-300">ラウンドを取った選手</p>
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
            disabled={!canEdit || isSaving}
            onClick={() => setDraft((current) => ({ ...current, winner: corner }))}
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
                disabled={!canEdit || isSaving}
                onChange={(delta) => changeCount(corner, field, delta)}
              />
            ))}
          </div>
        ))}
      </div>
      <dl className="mt-4 space-y-1 rounded-md border border-stone-700 bg-stone-950 px-3 py-2 text-center">
        <ScorePreview label="基本点" red={basic.red} blue={basic.blue} />
        <ScorePreview label="最終点" red={final.red} blue={final.blue} />
      </dl>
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
          disabled={!canEdit || !canSave || isSaving || draft.winner === null}
          onClick={() => {
            if (draft.winner !== null) onConfirm({ ...draft, winner: draft.winner });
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

const ScorePreview = ({ label, red, blue }: { label: string; red: number; blue: number }) => (
  <div className="grid grid-cols-3 items-center" role="group" aria-label={label}>
    <dt className="col-start-2 row-start-1 text-sm text-stone-300">{label}</dt>
    <dd className="col-span-3 col-start-1 row-start-1 grid grid-cols-3 font-bold tabular-nums">
      <span className="text-red-300">
        <span className="sr-only">赤 </span>
        {red}
      </span>
      <span className="col-start-3 text-blue-300">
        <span className="sr-only">青 </span>
        {blue}
      </span>
    </dd>
  </div>
);
