"use client";
import type { AccessStatus } from "@/engines/session/access";
import { formatDateTime } from "@/engines/domain/formatters";
import KinuaLogo from "@/shared/brand/KinuaLogo";
import { Button } from "@/shared/ui/Button";
export default function AccessBlocked({
  status,
  onBack,
}: {
  status: AccessStatus;
  onBack: () => void;
}) {
  const expired = ["user_access_expired", "subscription_expired"].includes(
    status.code,
  );
  return (
    <main className="access-page">
      {status.is_demo && (
        <div className="demo-banner">
          AMBIENTE DE DEMONSTRAÇÃO — todos os dados apresentados são fictícios.
        </div>
      )}
      <section className="panel">
        <KinuaLogo size={190} />
        <span className="eyebrow">ACESSO PROFISSIONAL</span>
        <h1>
          {expired
            ? "Seu acesso ao KINUA expirou"
            : status.code === "subscription_cancelled"
              ? "Seu acesso ao KINUA foi cancelado"
              : status.code === "access_not_started"
                ? "Seu acesso ainda não iniciou"
                : status.code === "no_clinic"
                  ? "Sua conta não está ligada a nenhuma clínica"
                  : "Seu acesso está temporariamente suspenso."}
        </h1>
        {status.plan && (
          <p>
            Plano: <strong>{status.plan}</strong>
          </p>
        )}
        {status.expires_at && (
          <p>Vencimento: {formatDateTime(status.expires_at)}</p>
        )}
        <p>Procure o administrador responsável pelo seu acesso.</p>
        <Button onClick={onBack}>Voltar ao login</Button>
      </section>
    </main>
  );
}
