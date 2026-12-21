import type { Clinic } from "@/engines/api/types";
import { toDatetimeLocal } from "@/engines/domain/datetime";
import { planLabels, subscriptionStatusLabels } from "@/engines/domain/labels";
import { Button } from "@/shared/ui/Button";
import { SelectField, TextField } from "@/shared/ui/Field";

const plans = ["trial", "monthly", "quarterly", "annual", "custom", "lifetime"];
const statuses = ["active", "trial", "suspended", "expired", "cancelled"];
const optionLabel = (value: string) =>
  planLabels[value] || subscriptionStatusLabels[value] || value;

/** Cadastro (sem `clinic`) ou edição. */
export default function ClinicForm({
  clinic,
  busy,
  onSubmit,
  onCancel,
}: {
  clinic: Clinic | null;
  busy: boolean;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  return (
    <form onSubmit={onSubmit}>
      <div className="form-grid">
        <TextField
          label="Nome da clínica"
          name="name"
          defaultValue={clinic?.name}
          required
          minLength={2}
        />
        <SelectField
          label="Plano"
          name="plan_code"
          defaultValue={clinic?.plan_code || "trial"}
        >
          {plans.map((v) => (
            <option key={v} value={v}>
              {optionLabel(v)}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Status da assinatura"
          name="subscription_status"
          defaultValue={clinic?.subscription_status || "active"}
        >
          {statuses.map((v) => (
            <option key={v} value={v}>
              {optionLabel(v)}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Início"
          type="datetime-local"
          name="access_starts_at"
          defaultValue={toDatetimeLocal(clinic?.access_starts_at || null)}
        />
        <TextField
          label="Vencimento personalizado (vazio = ilimitado)"
          type="datetime-local"
          name="access_expires_at"
          defaultValue={toDatetimeLocal(clinic?.access_expires_at || null)}
        />
        <TextField
          label="Limite de usuários ativos"
          name="max_users"
          type="number"
          min={1}
          max={100000}
          defaultValue={clinic?.max_users ?? ""}
        />
        <TextField
          label="Motivo da suspensão"
          name="suspension_reason"
          maxLength={2000}
        />
      </div>
      <Button type="submit" disabled={busy}>
        Salvar clínica
      </Button>
      {clinic && (
        <Button
          variant="secondary"

          onClick={onCancel}
        >
          Nova clínica
        </Button>
      )}
    </form>
  );
}
