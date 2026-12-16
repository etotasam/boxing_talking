import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { QueryFunctionContext } from '@tanstack/react-query';
import { Axios } from '@/api/axios';
import { API_PATH } from '@/constants/apiPath';
import { QUERY_KEY } from '@/constants/queryKeys';

export const useGuest = (verifySession = false) => {
  const api = useCallback(
    async ({ signal }: QueryFunctionContext) => {
      try {
        const res = await Axios.get(API_PATH.GUEST, { signal }).then((result) => result.data);
        return Boolean(res);
      } catch (error) {
        if (verifySession) throw error;
        return false;
      }
    },
    [verifySession]
  );

  const { data, isLoading, isFetching, isFetchedAfterMount, isError, refetch } = useQuery<boolean>({
    queryKey: [QUERY_KEY.GUEST],
    queryFn: api,
    retry: false,
    staleTime: Infinity,
    refetchOnMount: verifySession ? 'always' : true,
    refetchOnWindowFocus: verifySession ? 'always' : false,
  });

  return { data, isLoading, isFetching, isFetchedAfterMount, isError, refetch };
};
