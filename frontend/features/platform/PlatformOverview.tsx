"use client";
import { queries } from "@/shared/api/queries";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import PlatformStatus from "./PlatformStatus";

const metrics: Record<string, string> = {
  clinics: "Todas as clínicas",
  production_clinics: "Clínicas de produção",
  demo_clinics: "Clínicas de demonstração",
  active_clinics: "Clínicas ativas",
  expired_subscriptions: "Assinaturas expiradas",
  expiring_7: "Vencem em 7 dias",
  expiring_30: "Vencem em 30 dias",
  active_users: "Usuários ativos",
  suspended_users: "Usuários suspensos",
  expired_users: "Usuários expirados",
};

export default function PlatformOverview() {
  const {
    data: stats = {},
    refreshing,
    error,
  } = useApiQuery(queries.platformStats());
  return (
    <>
      <PlatformStatus busy={refreshing} error={error} />
      <div className="platform-metrics">
        {Object.entries(metrics).map(([key, label]) => (
          <article className="panel" key={key}>
            <span>{label}</span>
            <strong>{stats[key] ?? "—"}</strong>
          </article>
        ))}
      </div>
      <section className="panel">
        <h2>Controle comercial, responsabilidade clínica preservada</h2>
        <p>
          Gerencie clínicas, planos e usuários. A administração global não
          concede acesso a prontuários.
        </p>
      </section>
    </>
  );
}
