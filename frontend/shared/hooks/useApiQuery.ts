import {
  useQuery,
  type DefaultError,
  type QueryKey,
  type UseQueryOptions,
} from "@tanstack/react-query";
import { errorMessage } from "@/engines/http/errors";

/** Leitura do backend com o erro já em texto para a tela. */
export function useApiQuery<TData, TKey extends QueryKey>(
  options: UseQueryOptions<TData, DefaultError, TData, TKey>,
) {
  const query = useQuery(options);
  return {
    data: query.data,
    loading: query.isLoading,
    refreshing: query.isFetching,
    reload: query.refetch,
    error: query.error ? errorMessage(query.error) : "",
  };
}
