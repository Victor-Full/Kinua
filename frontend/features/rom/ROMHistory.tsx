"use client";
import { useState } from "react";
import {
  formatDate,
  formatDateTime,
  formatDayMonth,
  formatDegrees,
} from "@/engines/domain/formatters";
import type { ROMHistoryRecord } from "@/engines/api/types";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { queries } from "@/shared/api/queries";
import EmptyState from "@/shared/ui/EmptyState";
import { Button } from "@/shared/ui/Button";
import { DataTable } from "@/shared/ui/DataTable";
import { ErrorMessage } from "@/shared/ui/feedback";
import { SelectField } from "@/shared/ui/Field";

export default function ROMHistory({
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
      {history.data && !rows.length ? (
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
            label="Histórico de ROM"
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
