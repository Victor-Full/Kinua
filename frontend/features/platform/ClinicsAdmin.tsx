"use client";
import { useState } from "react";
import { kinua } from "@/engines/api/endpoints";
import type { Clinic, ClinicPatch } from "@/engines/api/types";
import { toUtcIso } from "@/engines/domain/datetime";
import { formNumber, formText } from "@/engines/domain/form";
import { queries } from "@/shared/api/queries";
import { useApiAction } from "@/shared/hooks/useApiMutation";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { useConfirm } from "@/shared/ui/ConfirmProvider";
import { SelectField, TextField } from "@/shared/ui/Field";
import ClinicExtensions from "./ClinicExtensions";
import ClinicForm from "./ClinicForm";
import ClinicTable from "./ClinicTable";
import PlatformStatus from "./PlatformStatus";

export default function ClinicsAdmin() {
  const confirm = useConfirm();
  const [selected, setSelected] = useState<Clinic | null>(null);
  const [search, setSearch] = useState("");
  const [environment, setEnvironment] = useState("all");
  const [message, setMessage] = useState("");
  const list = useApiQuery(queries.clinics());
  const action = useApiAction({ invalidates: [["platform"], ["members"]] });
  const busy = action.busy || list.refreshing;
  const clinics = list.data ?? [];
  const found = clinics.filter(
    (c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) &&
      (environment === "all" || c.is_demo === (environment === "demo")),
  );

  /** Executa a alteração e deixa em edição a clínica que ela devolver. */
  async function apply(change: () => Promise<Clinic | null>) {
    setMessage("");
    const saved = await action.run(async () => setSelected(await change()));
    if (saved) setMessage("Alteração salva.");
    return saved;
  }
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const subscription_status = formText<
      NonNullable<ClinicPatch["subscription_status"]>
    >(f, "subscription_status");
    const body = {
      name: formText(f, "name"),
      plan_code: formText<NonNullable<ClinicPatch["plan_code"]>>(
        f,
        "plan_code",
      ),
      subscription_status,
      is_active: subscription_status !== "suspended",
      access_starts_at: toUtcIso(f.get("access_starts_at")),
      access_expires_at: toUtcIso(f.get("access_expires_at")),
      max_users: formNumber(f, "max_users"),
      suspension_reason: formText(f, "suspension_reason") || null,
    };
    if (
      body.subscription_status === "suspended" &&
      !(await confirm({
        title: "Suspender clínica?",
        message: `Toda a equipe de ${body.name} perde o acesso agora e as sessões abertas são encerradas.`,
        confirmLabel: "Suspender clínica",
      }))
    )
      return;
    const saved = await apply(async () => {
      if (selected) await kinua.updateClinic(selected.id, body);
      else await kinua.createClinic(body);
      return null;
    });
    // Formulário limpo: um segundo clique não cadastra a mesma clínica de novo.
    if (saved) form.reset();
  }
  return (
    <>
      <PlatformStatus
        busy={busy}
        message={message}
        error={action.error || list.error}
      />
      <section className="panel">
        <h2>Clínicas</h2>
        <SelectField
          label="Tipo de ambiente"
          value={environment}
          onChange={(e) => setEnvironment(e.target.value)}
        >
          <option value="all">Todas</option>
          <option value="production">Produção</option>
          <option value="demo">Demonstração</option>
        </SelectField>
        <TextField
          label="Buscar clínica"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <ClinicTable clinics={found} onSelect={setSelected} />
        {!clinics.length && <p>Nenhuma clínica cadastrada.</p>}
      </section>
      <section className="panel">
        <h2>{selected ? "Editar clínica" : "Nova clínica"}</h2>
        {selected && (
          <ClinicExtensions clinic={selected} busy={busy} onApply={apply} />
        )}
        <ClinicForm
          key={selected ? selected.id + selected.access_expires_at : "new"}
          clinic={selected}
          busy={busy}
          onSubmit={save}
          onCancel={() => setSelected(null)}
        />
      </section>
    </>
  );
}
