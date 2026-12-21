"use client";
import { SelectField, TextField } from "@/shared/ui/Field";
import type { PatientChoice } from "./usePatientChoice";

/** Lista de pacientes; em clínica grande, ganha um campo para filtrar. */
export default function PatientSelect({
  label,
  choice,
  wide,
  required,
}: {
  label: string;
  choice: PatientChoice;
  wide?: boolean;
  required?: boolean;
}) {
  return (
    <>
      {choice.searchable && (
        <TextField
          label="Filtrar pacientes pelo nome"
          wide={wide}
          type="search"
          maxLength={160}
          autoComplete="off"
          value={choice.search}
          onChange={(e) => choice.setSearch(e.target.value)}
          // Enter filtra; não envia o formulário em volta.
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault();
          }}
        />
      )}
      <SelectField
        label={label}
        name="patient_id"
        wide={wide}
        required={required}
        value={choice.selected}
        onChange={(e) => choice.choose(e.target.value)}
      >
        <option value="">Selecione</option>
        {choice.options.map((patient) => (
          <option key={patient.id} value={patient.id}>
            {patient.name}
          </option>
        ))}
      </SelectField>
    </>
  );
}
