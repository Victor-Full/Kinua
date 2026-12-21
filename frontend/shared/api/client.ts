import { QueryClient } from "@tanstack/react-query";
import { ApiError, ContractError } from "@/engines/http/errors";

/** Só repete quando a rede falhou; erro respondido pelo servidor é definitivo. */
export function shouldRetry(failures: number, error: Error): boolean {
  if (error instanceof ApiError || error instanceof ContractError) return false;
  return failures < 1;
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Intranet: o servidor responde mesmo quando o Windows diz "sem internet".
        networkMode: "always",
        retry: shouldRetry,
        // Nada recarrega sozinho enquanto o profissional está escrevendo.
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
      },
      mutations: { networkMode: "always", retry: false },
    },
  });
}
