import { useState } from "react";
import { queries } from "@/shared/api/queries";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { usePatientPage } from "./usePatientPage";

export type PatientChoice = ReturnType<typeof usePatientChoice>;

/**
 * Escolha do paciente nos formulários. Começa no paciente do endereço ou no
 * cadastrado por último.
 */
export function usePatientChoice(initialId?: string) {
  const [chosen, setChosen] = useState(initialId);
  const [search, setSearch] = useState("");
  const latest = useApiQuery(queries.patientPage());
  const { page, error } = usePatientPage(search);
  const id = chosen ?? latest.data?.items[0]?.id ?? "";
  // O escolhido pode não estar na página: é buscado à parte.
  const listed = [...(page?.items ?? []), ...(latest.data?.items ?? [])].find(
    (patient) => patient.id === id,
  );
  const alone = useApiQuery({
    ...queries.patient(id),
    enabled: Boolean(id) && Boolean(latest.data) && !listed,
  });
  const current = listed ?? alone.data ?? undefined;
  const found = page?.items ?? [];
  return {
    ready: Boolean(latest.data) && !alone.loading,
    error: latest.error || error || alone.error,
    /** A clínica ainda não tem pacientes. */
    none: latest.data?.total === 0,
    /** Há mais pacientes do que cabem na lista: mostra a busca. */
    searchable: Boolean(
      latest.data && latest.data.total > latest.data.items.length,
    ),
    search,
    setSearch,
    options:
      current && !found.some((patient) => patient.id === current.id)
        ? [current, ...found]
        : found,
    selected: current?.id ?? "",
    choose: setChosen,
  };
}
