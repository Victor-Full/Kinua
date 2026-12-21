import { useState } from "react";
import {
  useMutation,
  useQueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { errorMessage } from "@/engines/http/errors";

/**
 * Ação do usuário com estado de ocupado e erro em texto.
 *
 * `run` nunca lança: devolve se deu certo. `then` recebe o resultado depois que
 * as leituras em `invalidates` foram atualizadas.
 */
export function useApiMutation<TInput, TResult>(
  action: (input: TInput) => Promise<TResult>,
  { invalidates = [] }: { invalidates?: QueryKey[] } = {},
) {
  const client = useQueryClient();
  const [error, setError] = useState("");
  const { mutateAsync, isPending } = useMutation({
    mutationFn: async ({
      input,
      then,
    }: {
      input: TInput;
      then?: (result: TResult) => unknown;
    }) => {
      const result = await action(input);
      await Promise.all(
        invalidates.map((queryKey) => client.invalidateQueries({ queryKey })),
      );
      await then?.(result);
    },
  });

  async function run(
    input: TInput,
    then?: (result: TResult) => unknown,
  ): Promise<boolean> {
    setError("");
    try {
      await mutateAsync({ input, then });
      return true;
    } catch (reason) {
      setError(errorMessage(reason));
      return false;
    }
  }

  return { run, busy: isPending, error, setError };
}

/** Para telas com várias ações que não podem rodar ao mesmo tempo. */
export function useApiAction(options?: { invalidates?: QueryKey[] }) {
  return useApiMutation((task: () => Promise<unknown>) => task(), options);
}
