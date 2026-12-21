import type { Analysis } from "@/engines/api/types";
import { formatPercent } from "@/engines/domain/formatters";
import { ProgressBar } from "@/shared/ui/feedback";

export default function QualityPanel({
  quality,
}: {
  quality: Analysis["quality"];
}) {
  return (
    <div className="panel quality-panel">
      <h3>Qualidade técnica</h3>
      <div className="quality-number">
        {(quality.landmark_visibility_mean * 100).toFixed(0)}
        <span>%</span>
      </div>
      <p>Visibilidade média dos landmarks disponíveis</p>
      <ProgressBar value={quality.coverage} label="Cobertura corporal" />
      <p className="small muted">
        Cobertura corporal: {formatPercent(quality.coverage)}. Não é uma
        estimativa de acurácia clínica.
      </p>
      {quality.messages.map((m) => (
        <p key={m} className="warning">
          {m}
        </p>
      ))}
    </div>
  );
}
