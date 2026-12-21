"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { kinua } from "@/engines/api/endpoints";
import type { AssessmentInput } from "@/engines/api/types";
import { formText } from "@/engines/domain/form";
import { assessmentKindLabels } from "@/engines/domain/labels";
import PatientSelect from "@/features/patients/PatientSelect";
import {
  usePatientChoice,
  type PatientChoice,
} from "@/features/patients/usePatientChoice";
import { useApiMutation } from "@/shared/hooks/useApiMutation";
import { routes } from "@/shared/routes";
import { Button } from "@/shared/ui/Button";
import { ErrorMessage, Loading } from "@/shared/ui/feedback";
import { SelectField } from "@/shared/ui/Field";

type Mode = NonNullable<AssessmentInput["mode"]>;
type Protocol = NonNullable<AssessmentInput["protocol"]>;

export default function NewAssessment({ patientId }: { patientId?: string }) {
  const router = useRouter();
  const choice = usePatientChoice(patientId);
  return (
    <section className="panel form-panel">
      <div className="section-heading">
        <h1>Iniciar avaliação</h1>
        <Button
          variant="ghost"
          onClick={() =>
            router.push(patientId ? routes.patient(patientId) : routes.home)
          }
        >
          Cancelar
        </Button>
      </div>
      <ErrorMessage message={choice.error} />
      {!choice.ready ? (
        !choice.error && <Loading>Carregando pacientes…</Loading>
      ) : !choice.none ? (
        <NewAssessmentForm choice={choice} />
      ) : (
        <div className="empty">
          <p>Cadastre um paciente para iniciar.</p>
          <Button onClick={() => router.push(routes.newPatient)}>
            Cadastrar paciente
          </Button>
        </div>
      )}
    </section>
  );
}

function NewAssessmentForm({ choice }: { choice: PatientChoice }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("camera");
  const [protocol, setProtocol] = useState<Protocol>("bilateral_squat");
  const { run, busy, error } = useApiMutation(kinua.createAssessment);

  function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(
      {
        patient_id: choice.selected,
        kind: formText<NonNullable<AssessmentInput["kind"]>>(form, "kind"),
        mode,
        protocol: mode === "video" ? protocol : "static",
        side:
          mode === "video" && protocol === "single_leg_squat"
            ? formText<"left" | "right">(form, "side")
            : "bilateral",
      },
      // `replace`: "voltar" não reabre um formulário já enviado.
      (created) => router.replace(routes.assessment(created.id)),
    );
  }

  return (
    <form onSubmit={create}>
      <ErrorMessage message={error} />
      <div className="form-grid">
        <PatientSelect label="Paciente" wide choice={choice} required />
        <SelectField label="Tipo" name="kind">
          {Object.entries(assessmentKindLabels).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Modo"
          name="mode"
          value={mode}
          onChange={(e) => setMode(e.target.value as Mode)}
        >
          <option value="camera">Câmera em tempo real</option>
          <option value="photo">Fotografia</option>
          <option value="video">Vídeo / gravação de movimento</option>
        </SelectField>
      </div>
      {mode === "video" && (
        <div className="form-grid">
          <SelectField
            label="Protocolo"
            value={protocol}
            onChange={(e) => setProtocol(e.target.value as Protocol)}
          >
            <option value="bilateral_squat">Agachamento bilateral</option>
            <option value="single_leg_squat">Agachamento unipodal</option>
            <option value="arm_raise">Elevação de braço</option>
          </SelectField>
          {protocol === "single_leg_squat" && (
            <SelectField label="Lado avaliado" name="side">
              <option value="right">Direito</option>
              <option value="left">Esquerdo</option>
            </SelectField>
          )}
        </div>
      )}
      <p className="muted small">
        Medidas projetadas em 2D. Para movimento, registre uma posição inicial
        estável antes de iniciar e retorne à posição inicial.
      </p>
      <Button type="submit" disabled={busy}>
        {busy ? "Criando…" : "Iniciar captura"}
      </Button>
    </form>
  );
}
