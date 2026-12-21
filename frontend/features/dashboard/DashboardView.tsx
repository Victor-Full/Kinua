"use client";
import {
  Activity,
  ArrowUpRight,
  Camera,
  ClipboardList,
  Plus,
  Users,
} from "lucide-react";
import type { Dashboard, PatientPage } from "@/engines/api/types";
import AssessmentTable from "@/features/assessments/AssessmentTable";
import PatientLink from "@/features/patients/PatientLink";
import { useSession } from "@/features/session/SessionGate";
import PageHeading from "@/features/shell/PageHeading";
import { queries } from "@/shared/api/queries";
import MovementArt from "@/shared/brand/MovementArt";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { useNavigate } from "@/shared/providers/UnsavedChanges";
import { routes } from "@/shared/routes";
import { Button } from "@/shared/ui/Button";
import EmptyState from "@/shared/ui/EmptyState";
import { Loading, LoadError } from "@/shared/ui/feedback";
import MetricCard from "@/shared/ui/MetricCard";

export default function DashboardView() {
  const { user } = useSession();
  const dashboard = useApiQuery(queries.dashboard());
  const patients = useApiQuery(queries.patientPage());
  const error = dashboard.error || patients.error;
  return (
    <>
      <PageHeading
        eyebrow="SEU ESPAÇO DE AVALIAÇÃO"
        title={`Olá, ${user.name.split(" ")[0]}.`}
        description="Movimento gera novas possibilidades."
      />
      <LoadError
        message={error}
        onRetry={() => {
          void dashboard.reload();
          void patients.reload();
        }}
      />
      {dashboard.data && patients.data ? (
        <Overview dashboard={dashboard.data} patients={patients.data.items} />
      ) : (
        !error && <Loading>Carregando sua clínica…</Loading>
      )}
    </>
  );
}

function Overview({
  dashboard,
  patients,
}: {
  dashboard: Dashboard;
  patients: PatientPage["items"];
}) {
  const navigate = useNavigate();
  return (
    <>
      <div className="stat-grid">
        <MetricCard
          label="Pacientes cadastrados"
          value={dashboard.patients}
          icon={Users}
        />
        <MetricCard
          label="Avaliações no total"
          value={dashboard.assessments}
          icon={ClipboardList}
        />
        <MetricCard
          label="Nos últimos 30 dias"
          value={dashboard.last_30_days}
          icon={Activity}
        />
        <MetricCard
          label="Aguardando conclusão"
          value={dashboard.pending}
          icon={Camera}
        />
      </div>
      <div className="dashboard-grid">
        <section className="panel">
          <div className="section-heading">
            <h2>Últimas avaliações</h2>
            <Button variant="text" onClick={() => navigate(routes.assessments)}>
              Ver avaliações <ArrowUpRight size={16} />
            </Button>
          </div>
          <AssessmentTable
            list={dashboard.recent}
            onOpen={(id) => navigate(routes.assessment(id))}
          />
        </section>
        <section className="panel recent-patients">
          <div className="section-heading">
            <h2>Pacientes recentes</h2>
            <Button
              variant="icon"
              aria-label="Cadastrar paciente"
              onClick={() => navigate(routes.newPatient)}
            >
              <Plus size={18} />
            </Button>
          </div>
          {patients.slice(0, 5).map((p) => (
            <PatientLink
              key={p.id}
              patient={p}
              detail="Ver prontuário e histórico"
            />
          ))}
          {!patients.length && (
            <EmptyState
              title="Prontos para começar"
              description="Cadastre seu primeiro paciente e acompanhe cada movimento."
            />
          )}
        </section>
      </div>
      <div className="workflow-banner">
        <MovementArt />
        <div>
          <span className="eyebrow">AVALIAÇÃO POSTURAL GUIADA</span>
          <h2>Inteligência em movimento humano.</h2>
          <p>Registre as vistas, confira os landmarks e revise cada medida.</p>
        </div>
        <Button
          variant="secondary"
          onClick={() => navigate(routes.newAssessment())}
        >
          Iniciar avaliação <ArrowUpRight size={17} />
        </Button>
      </div>
    </>
  );
}
