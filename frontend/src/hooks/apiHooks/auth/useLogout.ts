import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Axios } from '@/api/axios';
import { API_PATH } from '@/constants/apiPath';
import { MESSAGE } from '@/constants/statusesOnToastModal';
import { QUERY_KEY } from '@/constants/queryKeys';
import { useFetchUsersPrediction } from '../prediction';
import { useFullScreenLoading } from '../../useFullScreenLoading';
import { useToastModal } from '../../useToastModal';

export const useLogout = () => {
  const { refetch: refetchMatchPrediction } = useFetchUsersPrediction();
  const queryClient = useQueryClient();
  const { showErrorToast, showGrayBackToast } = useToastModal();
  const { showFullScreenLoading, hideFullScreenLoading } = useFullScreenLoading();

  const api = async () => {
    await Axios.post<void>(API_PATH.USER_LOGOUT).then((result) => result.data);
  };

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

  const logout = () => {
    mutate(undefined, {
      onSuccess: () => {
        void queryClient.cancelQueries({ queryKey: [QUERY_KEY.AUTH] });
        queryClient.removeQueries({ queryKey: [QUERY_KEY.PREDICTION] });
        queryClient.removeQueries({ queryKey: [QUERY_KEY.MATCH_PREDICTIONS] });
        queryClient.setQueryData([QUERY_KEY.AUTH], null);
        queryClient.invalidateQueries({ queryKey: [QUERY_KEY.ADMIN] });
        refetchMatchPrediction();
        showGrayBackToast(MESSAGE.LOGOUT_SUCCESS);
      },
      onError: () => {
        showErrorToast(MESSAGE.LOGOUT_FAILED);
      },
      onSettled: () => {
        hideFullScreenLoading();
      },
    });
  };

  return { logout, isLoading, isSuccess };
};
