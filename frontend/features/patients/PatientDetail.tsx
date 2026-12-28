"use client";
import { ChevronLeft, Plus } from "lucide-react";
import type { Patient } from "@/engines/api/types";
import { formatCalendarDate } from "@/engines/domain/formatters";
import AssessmentTable from "@/features/assessments/AssessmentTable";
import Comparison from "@/features/assessments/Comparison";
import ROMHistory from "@/features/rom/ROMHistory";
import PageHeading from "@/features/shell/PageHeading";
import { queries } from "@/shared/api/queries";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { useNavigate } from "@/shared/providers/UnsavedChanges";
import { routes } from "@/shared/routes";
import { Button } from "@/shared/ui/Button";
import { Loading, LoadError } from "@/shared/ui/feedback";
import ArchivePatient from "./ArchivePatient";
import { PatientLoaded } from "./PatientLoaded";
import { patientsDescription } from "./texts";

export default function PatientDetail({ id }: { id: string }) {
  return (
    <>
      <PageHeading
        title="Pacientes"
        description={patientsDescription}
        patientId={id}
      />
      <PatientLoaded id={id}>
        {(patient) => <Record key={patient.id} patient={patient} />}
      </PatientLoaded>
    </>
  );
}

function Record({ patient }: { patient: Patient }) {
  const navigate = useNavigate();
  const {
    data: history,
    error,
    reload,
  } = useApiQuery(queries.history(patient.id));
  const active = !patient.archived_at;
  const open = (id: string) => navigate(routes.assessment(id));
  return (
    <>
      <div className="section-heading">
        <Button variant="ghost" onClick={() => navigate(routes.patients)}>
          <ChevronLeft size={17} />
          Todos os pacientes
        </Button>
        {active && (
          <Button onClick={() => navigate(routes.newAssessment(patient.id))}>
            <Plus size={17} />
            Avaliar paciente
          </Button>
        )}
      </div>
      <div className="button-row">
        {active && (
          <Button
            variant="secondary"
            onClick={() => navigate(routes.editPatient(patient.id))}
          >
            Editar paciente
          </Button>
        )}
        <ArchivePatient patient={patient} />
      </div>
      <section className="panel patient-detail">
        <span className="avatar large">{patient.name[0]}</span>
        <div>
          <h2>{patient.name}</h2>
          <p className="muted">
            Nascimento: {formatCalendarDate(patient.birth_date)}
          </p>
          <p>{patient.details.complaint || "Sem queixa registrada."}</p>
        </div>
      </section>
      <section className="panel">
        <h2>Histórico de avaliações</h2>
        <LoadError message={error} onRetry={reload} />
        {history ? (
          <AssessmentTable
            list={history}
            patientName={patient.name}
            onOpen={open}
          />
        ) : (
          !error && <Loading>Carregando histórico…</Loading>
        )}
      </section>
      {active && (
        <div className="button-row">
          <Button onClick={() => navigate(routes.protocols(patient.id))}>
            Iniciar protocolo
          </Button>
          <Button
            variant="secondary"
            onClick={() => navigate(routes.rom(patient.id))}
          >
            Medir ROM
          </Button>
        </div>
      )}
      <ROMHistory patientId={patient.id} onOpen={open} />
      {history && <Comparison key={history.length} history={history} />}
    </>
  );
}
