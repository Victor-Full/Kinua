"use client";
import { createContext, useContext, useMemo, useState } from "react";
import { SearchField } from "@/shared/ui/Field";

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

export function PatientSearchField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <SearchField
      label="Buscar paciente"
      placeholder="Buscar paciente pelo nome"
      maxLength={160}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
