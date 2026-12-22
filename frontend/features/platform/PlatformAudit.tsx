"use client";
import { auditLabel } from "@/engines/domain/audit";
import { formatDateTime } from "@/engines/domain/formatters";
import { queries } from "@/shared/api/queries";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { DataTable } from "@/shared/ui/DataTable";
import PlatformStatus from "./PlatformStatus";

export default function PlatformAudit() {
  const {
    data: logs = [],
    refreshing,
    error,
  } = useApiQuery(queries.platformAudit());
  return (
    <>
      <PlatformStatus busy={refreshing} error={error} />
      <section className="panel">
        <h2>Auditoria administrativa</h2>
        <DataTable
          label="Auditoria"
          columns={["Data", "Ação", "Ator / alvo", "Alterações"]}
        >
          {logs.map((a) => (
            <tr key={a.id}>
              <td>{formatDateTime(a.created_at)}</td>
              <td>{auditLabel(a.action)}</td>
              <td>
                {a.actor_id}
                <br />
                {a.resource_id}
              </td>
              <td>
                <code>{JSON.stringify(a.changes)}</code>
              </td>
            </tr>
          ))}
        </DataTable>
        {!logs.length && <p>Nenhuma alteração registrada.</p>}
      </section>
    </>
  );
}
