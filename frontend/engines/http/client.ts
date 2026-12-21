import { notifyAccessDenied, type AccessStatus } from "../session/access";
import { ApiError, messageFromDetail } from "./errors";

const BASE = "/api";

/** Única porta de saída para o backend: sessão, proteção CSRF e erros. */
async function request(
  path: string,
  options: RequestInit = {},
  fallback?: string,
): Promise<Response> {
  const headers = new Headers(options.headers);
  headers.set("X-Requested-With", "Biometria");
  if (!(options.body instanceof FormData) && !headers.has("Content-Type"))
    headers.set("Content-Type", "application/json");

  let response: Response;
  try {
    response = await fetch(BASE + path, {
      ...options,
      credentials: "include",
      headers,
    });
  } catch {
    throw new Error(
      "Não foi possível conectar ao servidor. Confira a conexão e tente novamente.",
    );
  }
  if (response.ok) return response;

  const body = await response.json().catch(() => null);
  const detail: unknown = body
    ? body.detail
    : (fallback ?? "Não foi possível conectar ao servidor.");
  const status =
    detail && typeof detail === "object" && "code" in detail
      ? (detail as AccessStatus)
      : null;
  if (response.status === 401 || (response.status === 403 && status))
    notifyAccessDenied(status ?? { code: "session_expired" });
  throw new ApiError(
    messageFromDetail(detail, fallback),
    response.status,
    status?.code,
  );
}

export async function api<T = unknown>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  return (await request(path, options)).json();
}

export const post = <T>(path: string, body: unknown) =>
  api<T>(path, { method: "POST", body: JSON.stringify(body) });

export const patch = <T>(path: string, body: unknown) =>
  api<T>(path, { method: "PATCH", body: JSON.stringify(body) });

/** Envia arquivos; o navegador define o Content-Type do multipart. */
export const upload = <T>(path: string, form: FormData) =>
  api<T>(path, { method: "POST", body: form });

/** Baixa conteúdo binário (PDF, imagem). */
export async function apiBlob(path: string, fallback: string): Promise<Blob> {
  return (await request(path, {}, fallback)).blob();
}
