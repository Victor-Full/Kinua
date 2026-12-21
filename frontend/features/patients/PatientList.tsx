"use client";
import { ArrowUpRight, Plus, Users } from "lucide-react";
import { formatCalendarDate } from "@/engines/domain/formatters";
import PageHeading from "@/features/shell/PageHeading";
import { useNavigate } from "@/shared/providers/UnsavedChanges";
import { routes } from "@/shared/routes";
import { Button } from "@/shared/ui/Button";
import { DataTable } from "@/shared/ui/DataTable";
import { SearchField } from "@/shared/ui/Field";
import { PatientsLoaded } from "./PatientsLoaded";
import { usePatientSearch } from "./PatientSearch";
import { patientsDescription } from "./texts";

export default function PatientList() {
  const navigate = useNavigate();
  const { search, setSearch } = usePatientSearch();
  const wanted = search.toLocaleLowerCase();
  return (
    <>
      <PageHeading title="Pacientes" description={patientsDescription} />
      <PatientsLoaded>
        {(patients) => {
          const found = patients.filter((p) =>
            p.name.toLocaleLowerCase().includes(wanted),
          );
          return (
            <section className="panel">
              <div className="section-heading">
                <SearchField
                  label="Buscar paciente"
                  placeholder="Buscar paciente pelo nome"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <Button onClick={() => navigate(routes.newPatient)}>
                  <Plus size={17} />
                  Cadastrar paciente
                </Button>
              </div>
              <DataTable
                columns={[
                  "Paciente",
                  "Nascimento",
                  "Prática esportiva",
                  "Prontuário",
                ]}
              >
                {found.map((p) => (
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
              {!found.length && (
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
          );
        }}
      </PatientsLoaded>
    </>
  );
}
