"use client";
import { useState } from "react";
import { kinua } from "@/engines/api/endpoints";
import type { Patient, ROMStart } from "@/engines/api/types";
import { useApiMutation } from "@/shared/hooks/useApiMutation";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { queries } from "@/shared/api/queries";
import { Button } from "@/shared/ui/Button";
import { ErrorMessage } from "@/shared/ui/feedback";
import { SelectField } from "@/shared/ui/Field";
import ROMHistory from "./ROMHistory";

export default function ROMLauncher({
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
