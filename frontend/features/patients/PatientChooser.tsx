"use client";
import { useState } from "react";
import PageHeading from "@/features/shell/PageHeading";
import EmptyState from "@/shared/ui/EmptyState";
import { Loading, LoadError } from "@/shared/ui/feedback";
import { Pagination } from "@/shared/ui/Pagination";
import PatientLink from "./PatientLink";
import { PatientSearchField } from "./PatientSearch";
import { usePatientPage } from "./usePatientPage";

/** Entrada por paciente para as avaliações e os relatórios. */
export default function PatientChooser({
  title,
  description,
  heading,
}: {
  title: string;
  description?: string;
  heading: string;
}) {
  const [search, setSearch] = useState("");
  const { page, error, reload, pagination } = usePatientPage(search);
  return (
    <>
      <PageHeading title={title} description={description} />
      <LoadError message={error} onRetry={reload} />
      {!page && !error && <Loading>Carregando pacientes…</Loading>}
      {page && (
        <section className="panel">
          <h2>{heading}</h2>
          <p className="muted">
            Selecione o paciente para consultar suas avaliações, revisar os
            resultados e gerar o relatório em PDF.
          </p>
          {(search || page.total > page.items.length) && (
            <PatientSearchField value={search} onChange={setSearch} />
          )}
          {!page.items.length && (
            <EmptyState
              title={search ? "Nenhum resultado" : undefined}
              description={
                search
                  ? "Confira o nome digitado."
                  : "Os históricos e relatórios estarão disponíveis após a primeira avaliação."
              }
            />
          )}
          {page.items.map((p) => (
            <PatientLink key={p.id} patient={p} />
          ))}
          <Pagination {...pagination} />
        </section>
      )}
    </>
  );
}
