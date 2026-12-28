"use client";
import AccountSecurity from "@/features/account/AccountSecurity";
import UserAccess from "@/features/access/UserAccess";
import { auditLabel } from "@/engines/domain/audit";
import { formatDateTime } from "@/engines/domain/formatters";
import type { User } from "@/engines/api/types";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { queries } from "@/shared/api/queries";
import { DataTable } from "@/shared/ui/DataTable";
import { ErrorMessage } from "@/shared/ui/feedback";
export default function SettingsView({ user }: { user: User }) {
  const { data: audits = [], error } = useApiQuery({
    ...queries.clinicAudit(),
    enabled: user.role === "admin",
  });
  return (
    <>
      <section className="panel">
        <span className="eyebrow">PARÂMETROS DA ANÁLISE</span>
        <h2>Regras transparentes</h2>
        <p>
          As medidas são geométricas. Nenhum limiar clínico está ativo nesta
          versão.
        </p>
        <div className="info-box">
          <strong>Referências pendentes de validação</strong>
          <p>
            As regras experimentais não geram associações clínicas. Alterações
            exigem revisão do arquivo de regras, versionamento e testes.
          </p>
        </div>
        <p className="muted">
          Visibilidade mínima por landmark: 0,65 · Critério técnico de
          engenharia, sem valor diagnóstico.
        </p>
      </section>
      {!user.is_demo && <AccountSecurity />}
      {user.role === "admin" && (
        <>
          <UserAccess />
          <section className="panel">
            <h2>Auditoria recente</h2>
            <DataTable
              label="Atividades da clínica"
              columns={["Data", "Ação", "Recurso"]}
            >
              {audits.map((a) => (
                <tr key={a.id}>
                  <td>{formatDateTime(a.created_at)}</td>
                  <td>{auditLabel(a.action)}</td>
                  <td className="small">{a.resource_id}</td>
                </tr>
              ))}
            </DataTable>
          </section>
        </>
      )}
      <ErrorMessage message={error} />
    </>
  );
}
