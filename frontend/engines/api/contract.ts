import * as z from "zod/mini";
import { ContractError } from "../http/errors";

// Sem geração de código em tempo de execução: compatível com CSP restrita.
z.config({ jitless: true });

/** Confere a resposta e devolve só os campos conhecidos. */
export function parseResponse<S extends z.ZodMiniType>(
  schema: S,
  data: unknown,
  path: string,
): z.output<S> {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  // Só nomes de campos: valores podem conter dados de paciente.
  const fields = [
    ...new Set(result.error.issues.map((i) => i.path.join(".") || "(raiz)")),
  ].slice(0, 10);
  console.error("Resposta fora do contrato", path, fields);
  throw new ContractError(path, fields);
}
