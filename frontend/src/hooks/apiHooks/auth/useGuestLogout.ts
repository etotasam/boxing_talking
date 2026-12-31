import { useCallback } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Axios } from '@/api/axios';
import { API_PATH } from '@/constants/apiPath';
import { MESSAGE } from '@/constants/statusesOnToastModal';
import { QUERY_KEY } from '@/constants/queryKeys';
import { useFetchUsersPrediction } from '../prediction';
import { useFullScreenLoading } from '../../useFullScreenLoading';
import { useToastModal } from '../../useToastModal';

export const useGuestLogout = () => {
  const { refetch: refetchMatchPrediction } = useFetchUsersPrediction();
  const queryClient = useQueryClient();
  const { showErrorToast, showSuccessToast } = useToastModal();
  const { showFullScreenLoading, hideFullScreenLoading } = useFullScreenLoading();

  const api = useCallback(async () => {
    await Axios.post<void>(API_PATH.GUEST_LOGOUT).then((result) => result.data);
  }, []);

  const {
    mutate,
    isPending: isLoading,
    isSuccess,
  } = useMutation({
    mutationFn: api,
    onMutate: () => {
      showFullScreenLoading();
    },
  });

  const guestLogout = useCallback(() => {
    mutate(undefined, {
      onSuccess: () => {
        void queryClient.cancelQueries({ queryKey: [QUERY_KEY.GUEST] });
        queryClient.removeQueries({ queryKey: [QUERY_KEY.PREDICTION] });
        queryClient.removeQueries({ queryKey: [QUERY_KEY.MATCH_PREDICTIONS] });
        refetchMatchPrediction();
        queryClient.setQueryData<boolean>([QUERY_KEY.GUEST], false);
        showSuccessToast(MESSAGE.LOGOUT_SUCCESS);
      },
      onError: () => {
        showErrorToast(MESSAGE.LOGOUT_FAILED);
      },
      onSettled: () => {
        hideFullScreenLoading();
      },
    });
  }, [
    hideFullScreenLoading,
    mutate,
    queryClient,
    refetchMatchPrediction,
    showErrorToast,
    showSuccessToast,
  ]);

  return { guestLogout, isLoading, isSuccess };
};
