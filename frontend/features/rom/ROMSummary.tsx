"use client";
import { sideLabels } from "@/engines/domain/labels";
import { formatDegrees, formatPercent } from "@/engines/domain/formatters";
import type { Analysis } from "@/engines/api/types";
import { Button } from "@/shared/ui/Button";

export default function ROMSummary({
  analysis,
  frame,
  onSelect,
}: {
  analysis: Analysis;
  frame: number;
  onSelect: (index: number) => void;
}) {
  const records = analysis.rom_measurements || [];
  const config = analysis.motion?.rom;
  if (!config) return null;
  return (
    <section className="panel rom-summary">
      <span className="eyebrow">KINUA ROM · {config.version}</span>
      <h2>{config.name}</h2>
      <p className="muted small">
        Plano {config.plane === "frontal" ? "frontal" : "sagital"} · medidas
        estimadas por vídeo 2D.
      </p>
      <div className="rom-value-grid">
        {records.map((r) => {
          const current =
            analysis.frames[frame]?.measurements?.values?.[r.side + "_rom"];
          return (
            <article key={r.id}>
              <span>{sideLabels[r.side]}</span>
              <strong>{formatDegrees(current)}</strong>
              <small>Ângulo no frame selecionado</small>
              <dl>
                <dt>Máximo registrado</dt>
                <dd>{formatDegrees(r.maximum)}</dd>
                <dt>
                  {config.direction < 0
                    ? "Mínima flexão residual"
                    : "Pico observado"}
                </dt>
                <dd>{formatDegrees(r.peak_value)}</dd>
                <dt>Excursão observada</dt>
                <dd>{formatDegrees(r.excursion)}</dd>
                <dt>Visibilidade no pico</dt>
                <dd>{formatPercent(r.confidence)}</dd>
                <dt>Amostras válidas</dt>
                <dd>
                  {r.details.valid_samples}/{r.details.total_samples}
                </dd>
              </dl>
              <Button
                variant="secondary"

                onClick={() => onSelect(r.details.peak_index)}
              >
                Ver pico · frame {r.peak_frame_index}
              </Button>
              {r.details.movement_start_index == null && (
                <p className="small muted">
                  Início do movimento não identificado com estabilidade
                  suficiente.
                </p>
              )}
            </article>
          );
        })}
      </div>
      {records.length === 2 &&
        (() => {
          const left = analysis.frames[frame]?.measurements?.values?.left_rom,
            right = analysis.frames[frame]?.measurements?.values?.right_rom;
          return (
            <p>
              Diferença absoluta D/E neste frame:{" "}
              <strong>
                {left == null || right == null
                  ? "Indisponível"
                  : Math.abs(right - left).toFixed(1) + "°"}
              </strong>
            </p>
          );
        })()}
      <p className="small muted">
        A confiança técnica deriva da visibilidade dos landmarks, não representa
        acurácia clínica. O extremo de cada lado pode ocorrer em frames
        diferentes.
      </p>
    </section>
  );
}
