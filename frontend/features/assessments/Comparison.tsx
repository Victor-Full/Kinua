"use client";
import { downloadReport } from "@/engines/media/download";
import { useState } from "react";
import { kinua } from "@/engines/api/endpoints";
import { formatDateTime } from "@/engines/domain/formatters";
import type {
  AssessmentSummary,
  Comparison as Result,
} from "@/engines/api/types";
import { useApiAction } from "@/shared/hooks/useApiMutation";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { queries } from "@/shared/api/queries";
import AnalysisImage from "./results/AnalysisImage";
import { Button } from "@/shared/ui/Button";
import { DataTable } from "@/shared/ui/DataTable";
import { ErrorMessage, Warning } from "@/shared/ui/feedback";
import {
  assessmentStatusLabels,
  labelOf,
  movementLabels,
  viewLabels,
} from "@/engines/domain/labels";
import { SelectField } from "@/shared/ui/Field";
export default function Comparison({
  history,
}: {
  history: AssessmentSummary[];
}) {
  const [a, setA] = useState(""),
    [b, setB] = useState(""),
    [result, setResult] = useState<Result | null>(null),
    [selecting, setSelecting] = useState(false);
  const details = useApiQuery({
    ...queries.comparisonOptions(history.map((h) => h.id)),
    enabled: selecting,
  });
  const action = useApiAction();
  const options = (details.data ?? []).flatMap((assessment) =>
    assessment.analyses.map((analysis) => ({ analysis, assessment })),
  );
  const opened = selecting && !!details.data,
    busy = action.busy || details.loading,
    error = action.error || details.error;
  function compare() {
    setResult(null);
    void action.run(async () => setResult(await kinua.compare(a, b)));
  }
  const report = () =>
    action.run(() => {
      const target = options.find((o) => o.analysis.id === b)!;
      return downloadReport(target.assessment.id, "evolucao", {
        compare_to: a,
        analysis_id: b,
      });
    });
  return (
    <section className="panel comparison-panel">
      <div className="section-heading">
        <div>
          <span className="eyebrow">ACOMPANHAMENTO</span>
          <h2>Comparar avaliações</h2>
        </div>
        {!opened && (
          <Button
            variant="secondary"

            disabled={history.length < 2 || busy}
            onClick={() => {
              setSelecting(true);
              if (details.error) void details.reload();
            }}
          >
            {busy ? "Carregando…" : "Selecionar capturas"}
          </Button>
        )}
      </div>
      {history.length < 2 && (
        <p className="muted">Disponível após duas avaliações deste paciente.</p>
      )}
      {opened && (
        <>
          <div className="form-grid">
            {(["A", "B"] as const).map((label) => (
              <SelectField
                key={label}
                label={"Avaliação " + label}
                value={label === "A" ? a : b}
                onChange={(e) => {
                  (label === "A" ? setA : setB)(e.target.value);
                  setResult(null);
                }}
              >
                <option value="">Selecione uma captura</option>
                {options.map(({ analysis, assessment }) => (
                  <option key={analysis.id} value={analysis.id}>
                    {formatDateTime(assessment.created_at)} ·{" "}
                    {labelOf(viewLabels, analysis.media.view)} ·{" "}
                    {labelOf(movementLabels, assessment.protocol)} ·{" "}
                    {assessmentStatusLabels[assessment.status]} ·{" "}
                    {analysis.id.slice(0, 6)}
                  </option>
                ))}
              </SelectField>
            ))}
          </div>
          <Button disabled={!a || !b || busy} onClick={compare}>
            Comparar medidas
          </Button>
        </>
      )}
      <ErrorMessage message={error} />
      {result &&
        (result.comparable ? (
          <>
            <p className="muted">{result.notice}</p>
            <Button variant="secondary" onClick={report} disabled={busy}>
              Baixar PDF de evolução
            </Button>
            <div className="comparison-images">
              {[a, b].map((id, i) => {
                const item = options.find((o) => o.analysis.id === id)!;
                return (
                  <div key={i}>
                    <h3>
                      Avaliação {i ? "B" : "A"} ·{" "}
                      {assessmentStatusLabels[item.assessment.status]}
                    </h3>
                    {item.analysis.media.mime.startsWith("video/") ? (
                      // Vídeo clínico sem áudio: não há fala a legendar.
                      // eslint-disable-next-line jsx-a11y/media-has-caption
                      <video
                        controls
                        src={"/api/media/" + item.analysis.media_id}
                      />
                    ) : (
                      <AnalysisImage analysis={item.analysis} />
                    )}
                  </div>
                );
              })}
            </div>
            <DataTable
              label="Comparação de medidas"
              columns={["Medida", "A", "B", "Diferença B − A"]}
            >
              {result.measurements.map((m) => (
                <tr key={m.key}>
                  <td>
                    {m.label}
                    <small className="muted">
                      {m.statistic === "mean"
                        ? " · média temporal"
                        : " · instante"}
                    </small>
                  </td>
                  <td>{m.a?.toFixed(2) ?? "Indisponível"}</td>
                  <td>{m.b?.toFixed(2) ?? "Indisponível"}</td>
                  <td>
                    {m.difference !== null
                      ? `${m.difference > 0 ? "+" : ""}${m.difference.toFixed(2)} ${m.unit}`
                      : m.reason}
                  </td>
                </tr>
              ))}
            </DataTable>
          </>
        ) : (
          <Warning>
            Comparação indisponível: diferenças em {result.reasons.join(", ")}.
            Selecione capturas compatíveis.
          </Warning>
        ))}
    </section>
  );
}
