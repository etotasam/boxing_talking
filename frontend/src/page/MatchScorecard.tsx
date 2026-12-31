import { useEffect } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ScorecardSheet, ScorecardSheetLoading } from '@/components/module/Scorecard/ScorecardSheet';
import { ROUTE_PATH } from '@/constants/routePath';
import { useAuth, useGuest } from '@/hooks/apiHooks/auth';
import { useFetchMatchById } from '@/hooks/apiHooks/match';
import { useScorecardWindow } from '@/hooks/useScorecardWindow';

const siteTitle = import.meta.env.VITE_APP_SITE_TITLE;

export const MatchScorecard = () => {
  const { matchId: rawMatchId } = useParams();
  const matchId = rawMatchId && /^[1-9]\d*$/.test(rawMatchId) ? Number(rawMatchId) : 0;
  const { state: locationState } = useLocation();
  const {
    data: match,
    scorecard,
    isLoading,
    isError,
    isNotFound,
    isRefetching,
    refetch,
  } = useFetchMatchById(matchId);
  const hasValidMatchId = Number.isSafeInteger(matchId) && matchId > 0;
  const showMatchNotFound = !hasValidMatchId || isNotFound;
  const { state, windowTime, getState } = useScorecardWindow(scorecard);
  const auth = useAuth(true);
  const guest = useGuest(true);
  const userId = auth.data?.id;
  const owner =
    typeof userId === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(userId)
      ? `user:${userId}`
      : auth.data === null && guest.data === true
      ? 'guest'
      : undefined;
  const ownerVerified =
    auth.isFetchedAfterMount &&
    !auth.isError &&
    (userId !== undefined || (guest.isFetchedAfterMount && !guest.isError));
  const storageKey =
    owner && ownerVerified ? `boxing-talking:scorecard:v1:${owner}:${matchId}` : undefined;
  const checkingOwner = auth.isFetching || (auth.data === null && guest.isFetching);
  const canSaveDraft = Boolean(storageKey) && !checkingOwner;
  const isScoringAvailable = Boolean(storageKey) && !isError && state === 'open';
  const from = locationState?.from;
  const isFromMatchDetail = from === ROUTE_PATH.MATCH || from === ROUTE_PATH.PAST_MATCH_SINGLE;

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [matchId]);

  const retryButton = (
    <button
      type="button"
      onClick={() => void refetch()}
      disabled={isRefetching}
      className="min-h-11 px-4 underline disabled:opacity-60"
    >
      再試行
    </button>
  );

  const renderScorecardContent = () => {
    if (showMatchNotFound) {
      return <p role="status">試合が見つかりませんでした。</p>;
    }

    if (isLoading) {
      return <ScorecardSheetLoading />;
    }

    if (!match) {
      return (
        <div role="status">
          <p>試合情報を取得できませんでした。</p>
          {retryButton}
        </div>
      );
    }

    return (
      <ScorecardSheet
        key={storageKey ?? match.id}
        match={match}
        storageKey={storageKey}
        scheduledRounds={scorecard?.scheduledRounds}
        isScoringAvailable={isScoringAvailable}
        canEdit={canSaveDraft && !isError && state === 'open'}
        canEditNow={() => canSaveDraft && !isError && getState() === 'open'}
        pageNotices={{
          checkingDraftOwner: checkingOwner && !storageKey,
          draftOwnerUnavailable: !checkingOwner && (!storageKey || auth.isError),
          windowUnavailable: isError || state === 'unavailable',
          opensAt: state === 'upcoming' ? windowTime?.opensAt : undefined,
          windowClosed: state === 'closed',
          isRetryingWindow: isRefetching,
          onRetryDraftOwner: () => {
            void auth.refetch();
            void guest.refetch();
          },
          onRetryWindow: () => void refetch(),
        }}
      />
    );
  };

  return (
    <div className="relative mx-auto px-2 pb-10 pt-2 text-stone-100 pc:px-0">
      <Helmet>
        <title>{`試合を採点 | ${siteTitle}`}</title>
      </Helmet>
      <Link
        className="inline-flex min-h-11 items-center text-sm font-bold text-stone-300 hover:text-white hover:underline"
        to={isFromMatchDetail ? `${from}?match_id=${matchId}` : ROUTE_PATH.HOME}
      >
        <span className="mr-1" aria-hidden="true">
          ‹
        </span>
        {isFromMatchDetail ? '試合詳細に戻る' : '試合一覧へ'}
      </Link>

      <h1 className="mb-2 flex items-center justify-center gap-3 text-2xl font-black text-yellow-400 pc:text-3xl">
        <span className="h-0.5 w-8 bg-yellow-400" aria-hidden="true" />
        試合を採点
        <span className="h-0.5 w-8 bg-yellow-400" aria-hidden="true" />
      </h1>

      <div className="mx-auto max-w-[808px] text-center">
        {renderScorecardContent()}
      </div>
    </div>
  );
};
