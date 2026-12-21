import { apiBlob } from "../http/client";

const REVOKE_AFTER_MS = 10_000;

/** Salva um arquivo pelo navegador e libera a memória em seguida. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}

/** Gera no servidor e baixa o PDF de uma avaliação. */
export async function downloadReport(
  assessmentId: string,
  prefix: "avaliacao" | "protocolo" | "evolucao",
  query: Record<string, string> = {},
): Promise<void> {
  const search = new URLSearchParams(query).toString();
  const blob = await apiBlob(
    `/assessments/${assessmentId}/report${search ? "?" + search : ""}`,
    prefix === "evolucao"
      ? "Não foi possível gerar o relatório de evolução."
      : "Não foi possível gerar o relatório.",
  );
  saveBlob(blob, `${prefix}-${assessmentId}.pdf`);
}
