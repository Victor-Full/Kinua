"use client";
import { useState } from "react";
import { kinua } from "@/engines/api/endpoints";
import { today } from "@/engines/domain/datetime";
import { formNumber, formText } from "@/engines/domain/form";
import type { Patient, PatientInput } from "@/engines/api/types";
import { useApiMutation } from "@/shared/hooks/useApiMutation";
import { queries } from "@/shared/api/queries";
import { useUnsavedGuard } from "@/shared/providers/UnsavedChanges";
import { Button } from "@/shared/ui/Button";
import { ErrorMessage } from "@/shared/ui/feedback";
import { SelectField, TextAreaField, TextField } from "@/shared/ui/Field";
import { useConfirm } from "@/shared/ui/ConfirmProvider";
export default function PatientForm({
  onSaved,
  onCancel,
  patient: current,
  isDemo = false,
}: {
  patient?: Patient | null;
  isDemo?: boolean;
  onSaved: (p: Patient) => void;
  onCancel: () => void;
}) {
  const confirm = useConfirm();
  // Versão que o formulário mostrou: o servidor recusa se alguém salvou depois.
  const [patient] = useState(current);
  // Um código por cadastro: repetir depois de uma queda de rede não duplica.
  const [newId] = useState(() => crypto.randomUUID());
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);
  const { run, busy, error } = useApiMutation(
    (data: PatientInput) =>
      patient
        ? kinua.updatePatient(patient.id, {
            ...data,
            expected_revision: patient.revision,
          })
        : kinua.createPatient({ ...data, id: newId }),
    {
      invalidates: [queries.patients().queryKey, queries.dashboard().queryKey],
    },
  );
  async function cancel() {
    if (
      dirty &&
      !(await confirm({
        title: "Descartar alterações?",
        message: "O que foi preenchido e não foi salvo será perdido.",
        confirmLabel: "Descartar alterações",
      }))
    )
      return;
    onCancel();
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (
      isDemo &&
      !(await confirm({
        title: "Ambiente de demonstração",
        message:
          "Não insira dados reais de pacientes. Os dados deste cadastro são fictícios?",
        confirmLabel: "Sim, são fictícios",
      }))
    )
      return;
    void run(
      {
        name: formText(form, "name"),
        birth_date: formText(form, "birth_date"),
        biological_sex: formText<NonNullable<PatientInput["biological_sex"]>>(
          form,
          "biological_sex",
        ),
        dominance: formText<NonNullable<PatientInput["dominance"]>>(
          form,
          "dominance",
        ),
        phone: formText(form, "phone"),
        email: formText(form, "email"),
        occupation: formText(form, "occupation"),
        sport: formText(form, "sport"),
        height_cm: formNumber(form, "height_cm"),
        weight_kg: formNumber(form, "weight_kg"),
        complaint: formText(form, "complaint"),
        history: formText(form, "history"),
        notes: formText(form, "notes"),
      },
      onSaved,
    );
  }
  return (
    <section className="panel form-panel">
      <div className="section-heading">
        <div>
          <span className="eyebrow">PRONTUÁRIO</span>
          {isDemo && (
            <p className="info-box">
              Este é um ambiente de demonstração. Não insira dados reais de
              pacientes.
            </p>
          )}
          <h2>{patient ? "Editar paciente" : "Novo paciente"}</h2>
        </div>
        <Button variant="ghost" onClick={() => void cancel()} disabled={busy}>
          Cancelar
        </Button>
      </div>
      <p className="muted">Só nome e data de nascimento são obrigatórios.</p>
      <form onSubmit={submit} onChange={() => setDirty(true)}>
        <div className="form-grid">
          <TextField
            label="Nome completo"
            wide
            defaultValue={patient?.name ?? ""}
            name="name"
            required
            minLength={2}
            maxLength={160}
            autoComplete="name"
          />
          <TextField
            label="Data de nascimento"
            defaultValue={patient?.birth_date ?? ""}
            name="birth_date"
            type="date"
            required
            max={today()}
          />
          <SelectField
            label="Dominância"
            defaultValue={patient?.details.dominance ?? ""}
            name="dominance"
          >
            <option value="">Não informado</option>
            <option value="right">Direita</option>
            <option value="left">Esquerda</option>
            <option value="both">Ambidestra</option>
          </SelectField>
          <TextField
            label="Telefone"
            defaultValue={patient?.details.phone ?? ""}
            name="phone"
            type="tel"
            maxLength={40}
          />
          <TextField
            label="E-mail"
            defaultValue={patient?.details.email ?? ""}
            name="email"
            type="email"
            maxLength={254}
          />
          <TextField
            label="Profissão"
            defaultValue={patient?.details.occupation ?? ""}
            name="occupation"
            maxLength={160}
          />
          <TextField
            label="Prática / modalidade esportiva"
            defaultValue={patient?.details.sport ?? ""}
            name="sport"
            maxLength={160}
          />
          <TextField
            label="Altura (cm)"
            defaultValue={patient?.details.height_cm ?? ""}
            name="height_cm"
            type="number"
            min={30}
            max={260}
            step="0.1"
          />
          <TextField
            label="Peso (kg)"
            defaultValue={patient?.details.weight_kg ?? ""}
            name="weight_kg"
            type="number"
            min={1}
            max={500}
            step="0.1"
          />
          <SelectField
            label="Sexo biológico · preencher somente quando necessário à avaliação"
            wide
            defaultValue={patient?.details.biological_sex ?? ""}
            name="biological_sex"
          >
            <option value="">Não coletado</option>
            <option value="female">Feminino</option>
            <option value="male">Masculino</option>
            <option value="intersex">Intersexo</option>
          </SelectField>
          <TextAreaField
            label="Queixa principal"
            wide
            defaultValue={patient?.details.complaint ?? ""}
            name="complaint"
            maxLength={10000}
          />
          <TextAreaField
            label="Histórico relevante"
            wide
            defaultValue={patient?.details.history ?? ""}
            name="history"
            maxLength={10000}
          />
          <TextAreaField
            label="Observações"
            wide
            defaultValue={patient?.details.notes ?? ""}
            name="notes"
            maxLength={10000}
          />
        </div>
        <ErrorMessage message={error} />
        <div className="form-footer">
          <span className="muted">
            Dados visíveis apenas para profissionais desta clínica.
          </span>
          <Button type="submit" disabled={busy}>
            {busy
              ? "Salvando…"
              : patient
                ? "Salvar paciente"
                : "Cadastrar paciente"}
          </Button>
        </div>
      </form>
    </section>
  );
}
