import { useState } from "react";
import { keepPreviousData } from "@tanstack/react-query";
import { PATIENTS_PER_PAGE, queries } from "@/shared/api/queries";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { useDebounced } from "@/shared/hooks/useDebounced";

/** Pacientes buscados no servidor, uma página por vez. */
export function usePatientPage(search: string) {
  const q = useDebounced(search.trim(), 250);
  const [position, setPosition] = useState({ q, offset: 0 });
  // Busca nova recomeça da primeira página.
  const offset = position.q === q ? position.offset : 0;
  const { data, error, reload } = useApiQuery({
    ...queries.patientPage(q, offset),
    // A lista anterior fica na tela enquanto a próxima chega.
    placeholderData: keepPreviousData,
  });
  return {
    page: data,
    error,
    reload,
    pagination: {
      offset,
      size: PATIENTS_PER_PAGE,
      total: data?.total ?? 0,
      onMove(next: number) {
        setPosition({ q, offset: next });
        window.scrollTo(0, 0);
      },
    },
  };
}
