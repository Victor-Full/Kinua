"use client";
import { createContext, useContext, useMemo, useState } from "react";

type PatientSearch = { search: string; setSearch: (value: string) => void };

const SearchContext = createContext<PatientSearch | null>(null);

/**
 * Texto da busca, compartilhado entre o topo e a lista. Fica só na memória: na
 * URL, o nome do paciente iria parar no histórico do navegador e nos logs.
 */
export function PatientSearchProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [search, setSearch] = useState("");
  const value = useMemo(() => ({ search, setSearch }), [search]);
  return <SearchContext value={value}>{children}</SearchContext>;
}

export function usePatientSearch(): PatientSearch {
  const value = useContext(SearchContext);
  if (!value) throw new Error("PatientSearchProvider ausente");
  return value;
}
