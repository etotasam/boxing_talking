import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type { ScorecardSettings } from '@/types/match';

type Sample = ScorecardSettings & { receivedAt: number };
type WindowState = 'unavailable' | 'upcoming' | 'open' | 'closed';

const MAX_TIMEOUT_MS = 2_147_483_647;

const dateFormat = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo',
  month: 'long',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hourCycle: 'h23',
});

export const formatScorecardTime = (time: number) => dateFormat.format(time);

export const useScorecardWindow = (sample: Sample | undefined) => {
  const windowTime = useMemo(() => {
    if (!sample) return undefined;

    const opensAt = Date.parse(sample.opensAt);
    const closesAt = Date.parse(sample.closesAt);
    const serverNow = Date.parse(sample.serverNow);
    if (![opensAt, closesAt, serverNow].every(Number.isFinite) || opensAt >= closesAt) {
      return undefined;
    }

    // サーバー時刻と受信時点の差から、端末の時計に依存しない時刻を求める。
    return { opensAt, closesAt, clockOffset: serverNow - sample.receivedAt };
  }, [sample]);

  const getSnapshot = useCallback((): WindowState => {
    if (!windowTime) return 'unavailable';

    const now = windowTime.clockOffset + performance.now();
    if (now < windowTime.opensAt) return 'upcoming';
    return now < windowTime.closesAt ? 'open' : 'closed';
  }, [windowTime]);

  const subscribe = useCallback(
    (notify: () => void) => {
      if (!windowTime) return () => {};

      let timer: number | undefined;
      const schedule = () => {
        const now = windowTime.clockOffset + performance.now();
        const next = now < windowTime.opensAt ? windowTime.opensAt : windowTime.closesAt;
        if (now >= next) return;

        timer = window.setTimeout(() => {
          notify();
          schedule();
        }, Math.min(Math.ceil(next - now), MAX_TIMEOUT_MS));
      };

      schedule();
      return () => window.clearTimeout(timer);
    },
    [windowTime]
  );

  return { state: useSyncExternalStore(subscribe, getSnapshot), windowTime, getState: getSnapshot };
};
