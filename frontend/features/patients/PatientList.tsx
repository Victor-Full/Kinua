"use client";
import { ArrowUpRight, Plus, Users } from "lucide-react";
import { formatCalendarDate } from "@/engines/domain/formatters";
import PageHeading from "@/features/shell/PageHeading";
import { useNavigate } from "@/shared/providers/UnsavedChanges";
import { routes } from "@/shared/routes";
import { Button } from "@/shared/ui/Button";
import { DataTable } from "@/shared/ui/DataTable";
import { SearchField } from "@/shared/ui/Field";
import { Loading, LoadError } from "@/shared/ui/feedback";
import { Pagination } from "@/shared/ui/Pagination";
import { usePatientSearch } from "./PatientSearch";
import { patientsDescription } from "./texts";
import { usePatientPage } from "./usePatientPage";

export default function PatientList() {
  const navigate = useNavigate();
  const { search, setSearch } = usePatientSearch();
  const { page, error, reload, pagination } = usePatientPage(search);
  return (
    <>
      <PageHeading title="Pacientes" description={patientsDescription} />
      <LoadError message={error} onRetry={reload} />
      {!page && !error && <Loading>Carregando pacientes…</Loading>}
      {page && (
        <section className="panel">
          <div className="section-heading">
            <SearchField
              label="Buscar paciente"
              placeholder="Buscar paciente pelo nome"
              maxLength={160}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Button onClick={() => navigate(routes.newPatient)}>
              <Plus size={17} />
              Cadastrar paciente
            </Button>
          </div>
          <DataTable
            label="Pacientes"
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
                  : "Seu primeiro movimento começa aqui."}
              </h3>
              <p>Os prontuários cadastrados aparecerão aqui.</p>
            </div>
          )}
        </section>
      )}
    </>
  );
}
