"use client";
import { useState } from "react";
import { kinua } from "@/engines/api/endpoints";
import { sideLabels } from "@/engines/domain/labels";
import {
  formatDate,
  formatDateTime,
  formatDayMonth,
  formatDegrees,
  formatPercent,
} from "@/engines/domain/formatters";
import type {
  Analysis,
  Patient,
  ROMHistoryRecord,
  ROMStart,
} from "@/engines/api/types";
import { useApiMutation } from "@/shared/hooks/useApiMutation";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { queries } from "@/shared/api/queries";
import EmptyState from "@/shared/ui/EmptyState";
import { Button } from "@/shared/ui/Button";
import { DataTable } from "@/shared/ui/DataTable";
import { ErrorMessage } from "@/shared/ui/feedback";
import { SelectField } from "@/shared/ui/Field";

export function ROMLauncher({
  patients,
  patientId,
  onOpen,
}: {
  patients: Patient[];
  patientId?: string;
  onOpen: (id: string) => void;
}) {
  const [patient, setPatient] = useState(patientId || patients[0]?.id || ""),
    [movement, setMovement] = useState("shoulder_flexion"),
    [side, setSide] = useState<NonNullable<ROMStart["side"]>>("right");
  const { data: definitions = [], error: movementsError } = useApiQuery(
    queries.romMovements(),
  );
  const config = definitions.find((d) => d.movement === movement);
  const start = useApiMutation(kinua.startROM);
  const error = start.error || movementsError;
  return (
    <>
      <section className="panel">
        <span className="eyebrow">KINUA ROM</span>
        <h2>Amplitude de movimento</h2>
        <p className="muted">
          Acompanhe ângulos projetados, extremos e excursão observada. A medição
          2D não substitui a avaliação clínica.
        </p>
        <div className="form-grid">
          <SelectField
            label="Paciente do ROM"
            value={patient}
            onChange={(e) => setPatient(e.target.value)}
          >
            <option value="">Selecione</option>
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Articulação e movimento"
            value={movement}
            onChange={(e) => {
              setMovement(e.target.value);
              setSide("right");
            }}
          >
            {definitions.map((d) => (
              <option key={d.movement} value={d.movement}>
                {d.name}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Lado do ROM"
            value={side}
            onChange={(e) => setSide(e.target.value as typeof side)}
          >
            <option value="right">Direito</option>
            <option value="left">Esquerdo</option>
            {config?.plane === "frontal" && (
              <option value="bilateral">Ambos, na mesma captura</option>
            )}
          </SelectField>
        </div>
        {config && (
          <div className="info-box">
            <strong>
              Plano{" "}
              {config.plane === "frontal"
                ? "frontal — câmera à frente ou atrás"
                : "sagital — câmera no lado avaliado"}
            </strong>
            <p>{config.instructions}</p>
            <p>
              Segmentos necessários:{" "}
              {config.points
                .map(
                  (p) =>
                    ({
                      shoulder: "ombro",
                      hip: "quadril",
                      elbow: "cotovelo",
                      wrist: "punho",
                      knee: "joelho",
                      ankle: "tornozelo",
                    })[p as "hip"],
                )
                .join(" → ")}
            </p>
            {config.direction < 0 && (
              <p>
                Extensão: será registrado o menor ângulo de flexão residual.
                Hiperextensão não é distinguida.
              </p>
            )}
          </div>
        )}
        <ErrorMessage message={error} />
        <Button
          disabled={start.busy || !patient || !config}
          onClick={() =>
            start.run({ patient_id: patient, movement, side }, (r) =>
              onOpen(r.assessment_id),
            )
          }
        >
          Iniciar avaliação ROM
        </Button>
        {!patients.length && (
          <p className="muted">Cadastre um paciente para medir ROM.</p>
        )}
      </section>
      {patient && (
        <ROMHistory key={patient} patientId={patient} onOpen={onOpen} />
      )}
    </>
  );
}

export function ROMSummary({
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

export function ROMHistory({
  patientId,
  onOpen,
}: {
  patientId: string;
  onOpen: (id: string) => void;
}) {
  const history = useApiQuery(queries.patientROM(patientId)),
    movements = useApiQuery(queries.romMovements());
  const [chosen, setMovement] = useState(""),
    [side, setSide] = useState("right");
  const rows = history.data ?? [],
    definitions = movements.data ?? [],
    error = history.error || movements.error;
  // Sem escolha do usuário, mostra o movimento medido por último.
  const movement = chosen || rows.at(-1)?.movement || "knee_flexion";
  const filtered = rows.filter(
      (r) => r.movement === movement && r.side === side,
    ),
    confirmed = filtered.filter(
      (r) => r.review_state === "professional_confirmed",
    ),
    latest = confirmed.at(-1);
  const series = confirmed.filter(
    (r) =>
      r.view === latest?.view &&
      r.engine_version === latest?.engine_version &&
      r.provider_version === latest?.provider_version &&
      r.fps === latest?.fps,
  );
  const low = Math.min(...series.map((r) => r.peak_value), 0),
    high = Math.max(...series.map((r) => r.peak_value), 1),
    span = Math.max(1, high - low);
  const x = (i: number) => 40 + (i / Math.max(1, series.length - 1)) * 600,
    y = (r: ROMHistoryRecord) => 155 - ((r.peak_value - low) / span) * 120;
  return (
    <section className="panel">
      <span className="eyebrow">HISTÓRICO ROM</span>
      <h2>Movimento ao longo do tempo</h2>
      <ErrorMessage message={error} />
      {!rows.length && !error ? (
        <EmptyState
          title="Ainda sem medidas ROM"
          description="As capturas de ROM salvas para este paciente aparecerão aqui."
        />
      ) : (
        <>
          <div className="form-grid">
            <SelectField
              label="Movimento no histórico"
              value={movement}
              onChange={(e) => setMovement(e.target.value)}
            >
              {definitions.map((d) => (
                <option value={d.movement} key={d.movement}>
                  {d.name}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Lado no histórico"
              value={side}
              onChange={(e) => setSide(e.target.value)}
            >
              <option value="right">Direito</option>
              <option value="left">Esquerdo</option>
            </SelectField>
          </div>
          {series.length > 0 && (
            <svg
              className="rom-history-chart"
              viewBox="0 0 690 200"
              role="group"
              aria-label="Histórico de picos ROM confirmados, por data"
            >
              <path
                d={series
                  .map((r, i) => (i ? "L" : "M") + x(i) + "," + y(r))
                  .join(" ")}
                fill="none"
                stroke="var(--accent)"
                strokeWidth="2"
              />
              {series.map((r, i) => (
                <g
                  key={r.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Abrir ROM ${r.peak_value.toFixed(1)} graus de ${formatDate(r.created_at!)}`}
                  onClick={() => onOpen(r.assessment_id!)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onOpen(r.assessment_id!);
                    }
                  }}
                >
                  <circle cx={x(i)} cy={y(r)} r="6" fill="var(--accent)" />
                  <text x={x(i)} y={y(r) - 12} textAnchor="middle">
                    {formatDegrees(r.peak_value)}
                  </text>
                  <text x={x(i)} y="183" textAnchor="middle">
                    {formatDayMonth(r.created_at!)}
                  </text>
                </g>
              ))}
            </svg>
          )}
          {series.length > 1 && (
            <p>
              Variação observada entre primeiro e último registro compatível:{" "}
              <strong>
                {(series.at(-1)!.peak_value - series[0].peak_value).toFixed(1)}°
              </strong>
              .
            </p>
          )}
          <p className="muted small">
            O gráfico usa somente medidas confirmadas, do mesmo lado, movimento,
            plano, modelo, versão e FPS do último registro confirmado. Não
            indica melhora clínica. Em extensão, o valor é a flexão residual
            mínima.
          </p>
          <DataTable
            columns={["Data", "Pico", "Excursão", "Revisão", "Avaliação"]}
          >
            {filtered.map((r) => (
              <tr key={r.id}>
                <td>{formatDateTime(r.created_at!)}</td>
                <td>{formatDegrees(r.peak_value)}</td>
                <td>{formatDegrees(r.excursion)}</td>
                <td>
                  {r.review_state === "professional_confirmed"
                    ? "Confirmado"
                    : r.review_state === "professional_rejected"
                      ? "Descartado"
                      : "A revisar"}
                </td>
                <td>
                  <Button
                    variant="text"

                    onClick={() => onOpen(r.assessment_id!)}
                  >
                    Abrir ROM
                  </Button>
                </td>
              </tr>
            ))}
          </DataTable>
        </>
      )}
    </section>
  );
}
