"use client";
import { useState } from "react";
import { ArrowUpRight, Plus, Users } from "lucide-react";
import { formatCalendarDate } from "@/engines/domain/formatters";
import PageHeading from "@/features/shell/PageHeading";
import { useNavigate } from "@/shared/providers/UnsavedChanges";
import { routes } from "@/shared/routes";
import { Button } from "@/shared/ui/Button";
import { DataTable } from "@/shared/ui/DataTable";
import { Loading, LoadError } from "@/shared/ui/feedback";
import { Pagination } from "@/shared/ui/Pagination";
import { PatientSearchField, usePatientSearch } from "./PatientSearch";
import { patientsDescription } from "./texts";
import { usePatientPage } from "./usePatientPage";

export default function PatientList() {
  const navigate = useNavigate();
  const { search, setSearch } = usePatientSearch();
  const [archived, setArchived] = useState(false);
  const { page, error, reload, pagination } = usePatientPage(search, archived);
  return (
    <>
      <PageHeading title="Pacientes" description={patientsDescription} />
      <LoadError message={error} onRetry={reload} />
      {!page && !error && <Loading>Carregando pacientes…</Loading>}
      {page && (
        <section className="panel">
          <div className="section-heading">
            <PatientSearchField value={search} onChange={setSearch} />
            <Button onClick={() => navigate(routes.newPatient)}>
              <Plus size={17} />
              Cadastrar paciente
            </Button>
          </div>
          <Button
            variant="text"
            aria-pressed={archived}
            onClick={() => setArchived(!archived)}
          >
            {archived ? "Voltar aos pacientes ativos" : "Ver arquivados"}
          </Button>
          <DataTable
            label={archived ? "Pacientes arquivados" : "Pacientes"}
            columns={[
              "Paciente",
              "Nascimento",
              "Prática esportiva",
              "Prontuário",
            ]}
          >
            {page.items.map((p) => (
              <tr key={p.id}>
                <td>
                  <strong>{p.name}</strong>
                </td>
                <td>{formatCalendarDate(p.birth_date)}</td>
                <td>{p.details.sport || "Não informado"}</td>
                <td>
                  <Button
                    variant="text"
                    onClick={() => navigate(routes.patient(p.id))}
                  >
                    Abrir <ArrowUpRight size={15} />
                  </Button>
                </td>
              </tr>
            ))}
          </DataTable>
          <Pagination {...pagination} />
          {!page.items.length && (
            <div className="empty">
              <Users size={32} />
              <h3>
                {search
                  ? "Nenhum resultado"
                  : archived
                    ? "Nenhum paciente arquivado"
                    : "Seu primeiro movimento começa aqui."}
              </h3>
              <p>
                {archived
                  ? "Quem for arquivado sai das listas e aparece aqui."
                  : "Os prontuários cadastrados aparecerão aqui."}
              </p>
            </div>
          )}
        </section>
      )}
    </>
  );
}
