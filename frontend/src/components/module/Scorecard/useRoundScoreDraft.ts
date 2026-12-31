import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isValidRoundScore, MAX_ROUND_COUNT } from './roundScore';
import type { CornerCounts, RoundScore } from './roundScore';
import { isFinishReason, isFinishResult } from './scorecardFinish';
import type { FinishRecord, RoundScores } from './scorecardFinish';

type Draft = { rounds: RoundScores; finish?: FinishRecord };
type Snapshot = { raw: string | null; draft: Draft };
export type DraftChange =
  | { type: 'round'; round: number; score?: RoundScore }
  | { type: 'finish'; finish: FinishRecord }
  | { type: 'resume' };
type WriteIssue = 'save' | 'conflict';

const emptyDraft: Draft = { rounds: {} };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_ROUND_COUNT;

const isCornerCounts = (value: unknown): value is CornerCounts =>
  isRecord(value) && isCount(value.knockdowns) && isCount(value.deductions);

const isRoundScore = (value: unknown): value is RoundScore =>
  isRecord(value) &&
  (value.winner === 'red' || value.winner === 'blue') &&
  isCornerCounts(value.red) &&
  isCornerCounts(value.blue);

const isFinishRecord = (value: unknown): value is FinishRecord =>
  isRecord(value) &&
  typeof value.round === 'number' &&
  Number.isSafeInteger(value.round) &&
  value.round > 0 &&
  isFinishReason(value.reason) &&
  isFinishResult(value.reason, value.result);

const readDraft = (key: string | undefined): Snapshot | undefined => {
  if (!key) return undefined;

  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return { raw, draft: emptyDraft };

    const data: unknown = JSON.parse(raw);
    if (!isRecord(data) || !isRecord(data.rounds)) return undefined;

    const rounds: RoundScores = {};
    for (const [round, score] of Object.entries(data.rounds)) {
      if (
        !/^[1-9]\d*$/.test(round) ||
        !Number.isSafeInteger(Number(round)) ||
        !isRoundScore(score)
      ) {
        return undefined;
      }
      // 手動値のない旧採点は、新しい勝者制限に合わなくても閲覧できる。
      if (score.manualLoserScore !== undefined && !isValidRoundScore(score)) return undefined;
      rounds[Number(round)] = score;
    }

    const { finish } = data;
    if (finish === undefined) return { raw, draft: { rounds } };
    if (!isFinishRecord(finish) || (finish.reason === 'ko' && rounds[finish.round]))
      return undefined;
    return { raw, draft: { rounds, finish } };
  } catch {
    return undefined;
  }
};

const applyChange = (draft: Draft, change: DraftChange): Draft => {
  if (change.type === 'resume') return { rounds: draft.rounds };
  if (change.type === 'finish') return { ...draft, finish: change.finish };

  const rounds = { ...draft.rounds };
  if (change.score) rounds[change.round] = change.score;
  else delete rounds[change.round];
  return { ...draft, rounds };
};

export const useRoundScoreDraft = (
  storageKey: string | undefined,
  canApply: (change: DraftChange, draft: Draft) => boolean
) => {
  const [snapshot, setSnapshot] = useState(() => readDraft(storageKey));
  const [writeIssue, setWriteIssue] = useState<WriteIssue>();
  const [isSaving, setIsSaving] = useState(false);
  const saving = useRef(false);
  const active = useRef(false);
  const currentPermission = useRef(canApply);

  useLayoutEffect(() => {
    currentPermission.current = canApply;
  }, [canApply]);

  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  useEffect(() => {
    if (!storageKey || !snapshot) return;
    const onStorage = (event: StorageEvent) => {
      if (event.key !== storageKey && event.key !== null) return;
      try {
        if (window.localStorage.getItem(storageKey) !== snapshot.raw) setWriteIssue('conflict');
      } catch {
        setWriteIssue('save');
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [storageKey, snapshot]);

  const reloadDraft = () => {
    setSnapshot(readDraft(storageKey));
    setWriteIssue(undefined);
  };

  const saveChange = async (change: DraftChange) => {
    if (!storageKey || !snapshot || writeIssue === 'conflict' || saving.current) return false;

    const write = () => {
      if (!active.current || !currentPermission.current(change, snapshot.draft)) return false;
      const storage = window.localStorage;
      if (storage.getItem(storageKey) !== snapshot.raw) {
        setWriteIssue('conflict');
        return false;
      }

      const draft = applyChange(snapshot.draft, change);
      const raw = JSON.stringify(draft);
      storage.setItem(storageKey, raw);
      setSnapshot({ raw, draft });
      setWriteIssue(undefined);
      return true;
    };

    saving.current = true;
    setIsSaving(true);
    try {
      // 対応ブラウザでは、別タブと同時に下書きを書き込まないようにする。
      if (navigator.locks) {
        return await navigator.locks.request(storageKey, { ifAvailable: true }, (lock) => {
          if (lock) return write();
          if (active.current) setWriteIssue('conflict');
          return false;
        });
      }
      return write();
    } catch {
      if (active.current) setWriteIssue('save');
      return false;
    } finally {
      saving.current = false;
      if (active.current) setIsSaving(false);
    }
  };

  const issue: 'load' | WriteIssue | undefined = storageKey && !snapshot ? 'load' : writeIssue;
  const dismissSaveError = () =>
    setWriteIssue((current) => (current === 'save' ? undefined : current));
  return {
    draft: snapshot?.draft ?? emptyDraft,
    issue,
    isSaving,
    reloadDraft,
    saveChange,
    dismissSaveError,
  };
};
