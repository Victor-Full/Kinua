"use client";
import { useState } from "react";
import { FileDown, Info } from "lucide-react";
import { kinua } from "@/engines/api/endpoints";
import type { Analysis, Assessment } from "@/engines/api/types";
import { formatTime } from "@/engines/domain/formatters";
import ROMSummary from "@/features/rom/ROMSummary";
import { queries } from "@/shared/api/queries";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { Button } from "@/shared/ui/Button";
import { SelectField } from "@/shared/ui/Field";
import AnalysisImage from "./AnalysisImage";
import FindingsPanel from "./FindingsPanel";
import InterpretationForm from "./InterpretationForm";
import MeasurementPanel from "./MeasurementPanel";
import MotionTimeline from "./MotionTimeline";
import QualityPanel from "./QualityPanel";
import { useInterpretation } from "./useInterpretation";

const viewName = (view: string) =>
  view
    .replace("lateral_right", "Lateral direita")
    .replace("lateral_left", "Lateral esquerda");

/** Vídeos longos chegam sem os quadros, que são buscados à parte. */
function useFullAnalysis(source: Analysis | undefined) {
  const series = useApiQuery({
    ...queries.analysisSeries(source?.id ?? ""),
    enabled: !!source?.series_deferred,
  });
  const analysis =
    source?.series_deferred && series.data
      ? { ...source, frames: series.data, series_deferred: false }
      : source;
  return { analysis, error: series.error };
}

export default function Results({
  assessment,
  onChanged,
}: {
  assessment: Assessment;
  onChanged: (a: Assessment) => void;
}) {
  const { analyses } = assessment;
  const [selected, setSelected] = useState(0);
  const [frame, setFrame] = useState(0);
  const form = useInterpretation(assessment, onChanged);
  const { analysis, error } = useFullAnalysis(
    analyses[Math.min(selected, analyses.length - 1)],
  );
  if (!analysis)
    return (
      <div className="panel empty">
        <Info size={32} />
        <h3>Nenhuma captura analisada</h3>
        <p>Abra a câmera ou envie uma foto para obter medidas reais.</p>
      </div>
    );
  function locate(index: number) {
    setFrame(index);
    document
      .querySelector(".motion-timeline")
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  return (
    <div>
      <div className="section-heading">
        <div>
          <span className="eyebrow">MEDIÇÃO OBJETIVA</span>
          <h2>Resultados da avaliação</h2>
        </div>
        <Button variant="secondary" onClick={form.report} disabled={form.busy}>
          <FileDown size={17} />
          Baixar relatório PDF
        </Button>
      </div>
      <div className="result-selector">
        <SelectField
          label="Captura"
          value={selected}
          onChange={(e) => {
            setSelected(Number(e.target.value));
            setFrame(0);
          }}
        >
          {analyses.map((a, i) => (
            <option key={a.id} value={i}>
              {i + 1} · {viewName(a.media.view)} · {formatTime(a.created_at)}
            </option>
          ))}
        </SelectField>
        <span className="muted">
          Valores preservados com as versões originais dos motores.
        </span>
      </div>
      <ROMSummary analysis={analysis} frame={frame} onSelect={setFrame} />
      <div
        className={
          "results-layout" + (analysis.motion?.version ? " motion-results" : "")
        }
      >
        <div>
          <div className="panel image-panel">
            {analysis.media.mime.startsWith("video/") ? (
              <MotionTimeline
                key={analysis.id}
                analysis={analysis}
                selected={frame}
                onSelect={setFrame}
              />
            ) : (
              <AnalysisImage analysis={analysis} />
            )}
            <div className="image-caption">
              <span>Imagem + landmarks</span>
              <span>
                {analysis.media.width} × {analysis.media.height}
              </span>
            </div>
          </div>
          <QualityPanel quality={analysis.quality} />
        </div>
        <MeasurementPanel analysis={analysis} />
      </div>
      <FindingsPanel
        key={analysis.id}
        analysis={analysis}
        disabled={form.done}
        onReviewed={async () =>
          onChanged(await kinua.assessment(assessment.id))
        }
        onLocate={locate}
      />
      <InterpretationForm form={form} loadError={error} />
      <details className="panel technical">
        <summary>Limitações e rastreabilidade</summary>
        {analysis.quality.limitations.map((l) => (
          <p key={l}>{l}</p>
        ))}
        <p>
          Pose: {analysis.provider_version} · Biomecânica:{" "}
          {analysis.biomechanics_version} · Regras: {analysis.rules_version}
        </p>
      </details>
    </div>
  );
}
