import type { Analysis } from "@/engines/api/types";
import { formatPercent } from "@/engines/domain/formatters";

type Measurement = Analysis["measurements"][number];

export default function MeasurementPanel({ analysis }: { analysis: Analysis }) {
  return (
    <div className="panel measurement-panel">
      <h3>
        {analysis.motion?.version
          ? "Medidas do movimento · média"
          : "Medidas posturais"}
      </h3>
      <p className="muted">Sem classificação de normalidade ou diagnóstico.</p>
      <div className="measurements">
        {analysis.measurements
          .slice()
          .sort((a, b) => Number(a.value === null) - Number(b.value === null))
          .map((m) => (
            <MeasurementRow key={m.id} measurement={m} />
          ))}
      </div>
    </div>
  );
}

function MeasurementRow({ measurement: m }: { measurement: Measurement }) {
  return (
    <div className="measurement">
      <div>
        <strong>{m.label}</strong>
        {m.value === null ? (
          <p className="small muted">{m.details.reason}</p>
        ) : (
          <p className="small muted">
            Visibilidade técnica {formatPercent(m.confidence)}
            {m.details.min != null && (
              <>
                <br />
                Mín. {m.details.min.toFixed(1)} · Máx.{" "}
                {m.details.max?.toFixed(1)} · Amplitude{" "}
                {m.details.amplitude?.toFixed(1)} {m.unit}
                <br />
                {m.details.valid_samples}/{m.details.total_samples} amostras
                válidas
              </>
            )}
          </p>
        )}
      </div>
      <span className={m.value === null ? "unavailable" : "measure-value"}>
        {m.value === null ? (
          "Não mensurável"
        ) : (
          <>
            {m.value.toFixed(1)}
            <small>{m.unit}</small>
          </>
        )}
      </span>
    </div>
  );
}
