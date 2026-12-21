"use client";
import PageHeading from "@/features/shell/PageHeading";
import EmptyState from "@/shared/ui/EmptyState";
import PatientLink from "./PatientLink";
import { PatientsLoaded } from "./PatientsLoaded";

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
  return (
    <>
      <PageHeading title={title} description={description} />
      <PatientsLoaded>
        {(patients) => (
          <section className="panel">
            <h2>{heading}</h2>
            <p className="muted">
              Selecione o paciente para consultar suas avaliações, revisar os
              resultados e gerar o relatório em PDF.
            </p>
            {!patients.length && (
              <EmptyState description="Os históricos e relatórios estarão disponíveis após a primeira avaliação." />
            )}
            {patients.map((p) => (
              <PatientLink key={p.id} patient={p} />
            ))}
          </section>
        )}
      </PatientsLoaded>
    </>
  );
}
