import type { ProcessingJob } from "@/engines/api/types";
import { Button } from "@/shared/ui/Button";
import { ErrorMessage, ProgressBar } from "@/shared/ui/feedback";
import { isActive } from "./useVideoJobs";

const stateLabels: Record<string, string> = {
  pending: "Na fila",
  running: "Processando vídeo",
  succeeded: "Análise salva",
  failed: "Não foi possível analisar",
  cancelled: "Cancelado",
};

export default function JobCard({
  job,
  disabled,
  onCancel,
  onRetry,
  onOpen,
}: {
  job: ProcessingJob;
  disabled: boolean;
  onCancel: () => void;
  onRetry: () => void;
  onOpen: () => void;
}) {
  return (
    <div className="job-card">
      <div className="section-heading">
        <strong>{stateLabels[job.state]}</strong>
        {isActive(job) && (
          <Button variant="ghost" onClick={onCancel}>
            Cancelar processamento
          </Button>
        )}
      </div>
      <ProgressBar value={job.progress} label="Progresso do processamento" />
      <ErrorMessage message={job.error ?? ""} />
      {["failed", "cancelled"].includes(job.state) && (
        <Button
          variant="secondary"

          disabled={disabled}
          onClick={onRetry}
        >
          Tentar novamente
        </Button>
      )}
      {job.state === "pending" && (
        <p className="small muted">
          Aguardando o processador de vídeos. Você pode sair desta tela e
          acompanhar pelo histórico.
        </p>
      )}
      {job.state === "succeeded" && (
        <Button
          variant="text"

          onClick={onOpen}
        >
          Abrir resultados
        </Button>
      )}
    </div>
  );
}
