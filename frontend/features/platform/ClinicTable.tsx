import type { Clinic } from "@/engines/api/types";
import { formatExpiry } from "@/engines/domain/formatters";
import { planLabels } from "@/engines/domain/labels";
import AccessBadge from "@/features/access/AccessBadge";
import { Button } from "@/shared/ui/Button";
import { DataTable } from "@/shared/ui/DataTable";

export default function ClinicTable({
  clinics,
  onSelect,
}: {
  clinics: Clinic[];
  onSelect: (clinic: Clinic) => void;
}) {
  return (
    <DataTable
      label="Clínicas"
      columns={["Clínica", "Plano", "Status", "Vencimento", "Ação"]}
    >
      {clinics.map((c) => (
        <tr key={c.id}>
          <td>
            {c.name} {c.is_demo && <span className="access-badge">DEMO</span>}
          </td>
          <td>
            {c.is_demo
              ? "Demonstração"
              : planLabels[c.plan_code] || c.plan_code}
          </td>
          <td>
            <AccessBadge
              access={c.access}
              trial={c.subscription_status === "trial"}
              unlimited={!c.access_expires_at}
            />
          </td>
          <td>{formatExpiry(c.access_expires_at)}</td>
          <td>
            <Button
              variant="secondary"

              onClick={() => onSelect(c)}
            >
              Gerenciar clínica
            </Button>
          </td>
        </tr>
      ))}
    </DataTable>
  );
}
