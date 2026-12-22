import { kinua } from "@/engines/api/endpoints";
import type { Clinic } from "@/engines/api/types";
import { Button } from "@/shared/ui/Button";

const extensions = [7, 30, 90, 365] as const;

/** Atalhos de prazo da clínica em edição. */
export default function ClinicExtensions({
  clinic,
  busy,
  onApply,
}: {
  clinic: Clinic;
  busy: boolean;
  onApply: (change: () => Promise<Clinic | null>) => Promise<unknown>;
}) {
  const unlimited = async () => {
    await kinua.updateClinic(clinic.id, {
      access_expires_at: null,
      access_starts_at: null,
      subscription_status: "active",
      is_active: true,
      plan_code: "lifetime",
    });
    return null;
  };
  return (
    <div className="platform-tabs">
      <Button
        disabled={busy}
        onClick={() =>
          void onApply(() =>
            kinua.extendClinic(clinic.id, { days: 7, trial: true }),
          )
        }
      >
        Teste 7 dias
      </Button>
      {extensions.map((days) => (
        <Button
          key={days}
          variant="secondary"
          disabled={busy}
          onClick={() =>
            void onApply(() => kinua.extendClinic(clinic.id, { days }))
          }
        >
          +{days} dias
        </Button>
      ))}
      <Button
        variant="secondary"
        disabled={busy}
        onClick={() => void onApply(unlimited)}
      >
        Acesso ilimitado
      </Button>
    </div>
  );
}
