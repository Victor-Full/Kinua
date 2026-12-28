import type { Member } from "@/engines/api/types";
import { formatExpiry } from "@/engines/domain/formatters";
import { roleLabels } from "@/engines/domain/labels";
import { Button } from "@/shared/ui/Button";
import { DataTable } from "@/shared/ui/DataTable";
import AccessBadge from "./AccessBadge";

export default function MemberTable({
  members,
  busy,
  onSelect,
  onResend,
  onCancelInvite,
  onRelease,
}: {
  members: Member[];
  busy: boolean;
  onSelect: (member: Member) => void;
  onResend: (member: Member) => void;
  onCancelInvite: (member: Member) => void;
  /** Só a plataforma: o login vale em todas as clínicas da pessoa. */
  onRelease?: (member: Member) => void;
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
            <div className="button-row">
              {" "}
              <Button variant="secondary" onClick={() => onSelect(u)}>
                Gerenciar
              </Button>
              {onRelease && u.two_factor && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  aria-label={`Liberar celular perdido de ${u.email}`}
                  onClick={() => onRelease(u)}
                >
                  Celular perdido
                </Button>
              )}
              {u.access.code === "invite_pending" && (
                <>
                  <Button
                    variant="secondary"
                    disabled={busy}
                    aria-label={`Reenviar convite de ${u.email}`}
                    onClick={() => onResend(u)}
                  >
                    Reenviar convite
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={busy}
                    aria-label={`Retirar convite de ${u.email}`}
                    onClick={() => onCancelInvite(u)}
                  >
                    Retirar convite
                  </Button>
                </>
              )}
            </div>
          </td>
        </tr>
      ))}
    </DataTable>
  );
}
