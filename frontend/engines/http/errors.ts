const FALLBACK = "Falha na solicitação.";

/** Erro de resposta da API, com o status HTTP e o código de acesso, se houver. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Texto seguro para mostrar ao usuário, qualquer que seja o valor lançado. */
export function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : FALLBACK;
}

/** Traduz o corpo de erro do FastAPI para uma mensagem em português. */
export function messageFromDetail(
  detail: unknown,
  fallback: string = FALLBACK,
): string {
  if (typeof detail === "string" && detail) return detail;
  if (Array.isArray(detail))
    return "Confira os campos informados e seus limites antes de salvar.";
  if (detail && typeof detail === "object" && "code" in detail)
    return "Acesso indisponível. Consulte o administrador.";
  return fallback;
}

/** O servidor respondeu com sucesso, mas fora do formato combinado. */
export class ContractError extends Error {
  constructor(
    readonly path: string,
    readonly fields: string[],
  ) {
    super(
      "O servidor respondeu em um formato inesperado. Atualize a página e, se continuar, avise o suporte.",
    );
    this.name = "ContractError";
  }
}
