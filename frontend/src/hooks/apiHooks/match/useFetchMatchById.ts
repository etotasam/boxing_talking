import { useQuery } from '@tanstack/react-query';
import { Axios } from '@/api/axios';
import { API_PATH } from '@/constants/apiPath';
import { QUERY_KEY } from '@/constants/queryKeys';
import type { MatchDataType } from '@/types';
import type { ScorecardSettings } from '@/types/match';

type MatchResponse = { data: MatchDataType; scorecard: ScorecardSettings };

export const useFetchMatchById = (matchId: number) => {
  const { data, error, isLoading, isError, isRefetching, refetch } = useQuery({
    queryKey: [QUERY_KEY.MATCH_SINGLE, { id: matchId }],
    queryFn: async ({ signal }) => {
      const { data: response } = await Axios.get<MatchResponse>(
        `${API_PATH.MATCH}/${matchId}/show`,
        { signal }
      );
      if (response.data?.id !== matchId) throw new Error('試合IDが一致しません');

      return {
        match: response.data,
        scorecard: response.scorecard && { ...response.scorecard, receivedAt: performance.now() },
      };
    },
    refetchOnWindowFocus: true,
    enabled: Number.isSafeInteger(matchId) && matchId > 0,
  });

  const isNotFound =
    typeof error === 'object' && error !== null && 'status' in error && error.status === 404;

  return {
    data: data?.match,
    scorecard: data?.scorecard,
    isLoading,
    isError,
    isNotFound,
    isRefetching,
    refetch,
  };
};
