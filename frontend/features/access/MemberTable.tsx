import type { Member } from "@/engines/api/types";
import { formatExpiry } from "@/engines/domain/formatters";
import { roleLabels } from "@/engines/domain/labels";
import { Button } from "@/shared/ui/Button";
import { DataTable } from "@/shared/ui/DataTable";
import AccessBadge from "./AccessBadge";

export default function MemberTable({
  members,
  onSelect,
}: {
  members: Member[];
  onSelect: (member: Member) => void;
}) {
  return (
    <DataTable
      label="Usuários"
      columns={["Usuário", "Permissão", "Acesso", "Último login", "Ação"]}
    >
      {members.map((u) => (
        <tr key={u.id}>
          <td>
            <strong>{u.name}</strong>
            <br />
            {u.email}
          </td>
          <td>{roleLabels[u.role] || u.role}</td>
          <td>
            <AccessBadge access={u.access} />
            <br />
            {formatExpiry(u.access.expires_at)}
          </td>
          <td>
            {u.last_login_at ? formatExpiry(u.last_login_at) : "Nunca acessou"}
          </td>
          <td>
            <Button variant="secondary" onClick={() => onSelect(u)}>
              Gerenciar
            </Button>
          </td>
        </tr>
      ))}
    </DataTable>
  );
}
