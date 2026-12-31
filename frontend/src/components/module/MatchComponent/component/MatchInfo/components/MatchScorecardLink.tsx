import { generatePath, Link, matchPath, useLocation } from 'react-router-dom';
import { ROUTE_PATH } from '@/constants/routePath';
import { useFetchMatchById } from '@/hooks/apiHooks/match';
import { formatScorecardTime, useScorecardWindow } from '@/hooks/useScorecardWindow';
import clsx from 'clsx';

export const MatchScorecardLink = ({ matchId }: { matchId: number }) => {
  const { pathname } = useLocation();
  const from = matchPath(ROUTE_PATH.PAST_MATCH_SINGLE, pathname)
    ? ROUTE_PATH.PAST_MATCH_SINGLE
    : ROUTE_PATH.MATCH;
  const { scorecard, isLoading, isError, isRefetching, refetch } = useFetchMatchById(matchId);
  const { state, windowTime } = useScorecardWindow(scorecard);

  const isClosed = state === 'closed';
  const className =
    'mt-2 flex min-h-[88px] flex-col items-center justify-center gap-1 text-sm text-stone-100';
  if (isLoading) {
    return (
      <div className={className} role="status">
        採点の受付情報を読み込み中…
      </div>
    );
  }

  if (isError || !windowTime) {
    return (
      <div className={className}>
        <p>採点の受付情報を確認できませんでした。</p>
        <button
          type="button"
          className="min-h-11 px-3 underline disabled:opacity-60"
          onClick={() => void refetch()}
          disabled={isRefetching}
        >
          再試行
        </button>
      </div>
    );
  }

  if (state === 'upcoming') {
    return (
      <p className={className}>
        {formatScorecardTime(windowTime.opensAt)}から採点できます（日本時間）
      </p>
    );
  }

  return (
    <div className={className}>
      <Link
        className={clsx(
          'flex min-h-11 w-full max-w-[280px] items-center justify-center rounded-md border px-4 font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300',
          isClosed
            ? 'border-stone-500 bg-stone-900 text-stone-100 hover:bg-stone-800'
            : 'border-yellow-400 bg-yellow-400 text-stone-950 hover:bg-yellow-300'
        )}
        to={generatePath(ROUTE_PATH.MATCH_SCORECARD, { matchId: String(matchId) })}
        state={{ from }}
      >
        {isClosed ? '採点を見る' : '試合を採点する'}
      </Link>
      <p className="text-xs text-stone-300">
        {isClosed
          ? '閲覧のみ'
          : `${formatScorecardTime(windowTime.closesAt - 60_000)}まで（日本時間）`}
      </p>
    </div>
  );
};
