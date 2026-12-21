import type { Clinic, Member } from "@/engines/api/types";
import { toDatetimeLocal } from "@/engines/domain/datetime";
import { Button } from "@/shared/ui/Button";
import { SelectField, TextField } from "@/shared/ui/Field";

/** Cadastro (sem `member`) ou edição de acesso. Use com `key={member?.id}`. */
export default function MemberForm({
  member,
  platform,
  clinics,
  busy,
  onSubmit,
  onCancel,
}: {
  member: Member | null;
  platform: boolean;
  clinics: Clinic[];
  busy: boolean;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  return (
    <form onSubmit={onSubmit}>
      <div className="form-grid">
        {!member && (
          <>
            <TextField label="Nome" name="name" required minLength={2} />
            <TextField label="E-mail" name="email" type="email" required />
            <TextField
              label="Senha inicial"
              name="password"
              type="password"
              minLength={12}
              maxLength={128}
              autoComplete="new-password"
              required
            />
            {platform && (
              <SelectField label="Clínica" name="clinic_id" required>
                {clinics.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </SelectField>
            )}
          </>
        )}
        <SelectField
          label="Permissão"
          name="role"
          defaultValue={member?.role || "physiotherapist"}
        >
          <option value="physiotherapist">Fisioterapeuta</option>
          <option value="admin">Administrador da clínica</option>
          {platform && (
            <option value="platform_admin">Administrador global</option>
          )}
        </SelectField>
        <TextField
          label="Início individual (vazio segue clínica)"
          name="access_starts_at"
          type="datetime-local"
          defaultValue={toDatetimeLocal(member?.access_starts_at || null)}
        />
        <TextField
          label="Expiração individual (vazio segue clínica)"
          name="access_expires_at"
          type="datetime-local"
          defaultValue={toDatetimeLocal(member?.access_expires_at || null)}
        />
        {member && (
          <>
            <SelectField
              label="Estado"
              name="is_active"
              defaultValue={String(member.is_active)}
            >
              <option value="true">Ativo</option>
              <option value="false">Suspenso</option>
            </SelectField>
            <TextField
              label="Motivo da suspensão"
              name="suspension_reason"
              maxLength={2000}
            />
          </>
        )}
      </div>
      <Button type="submit" disabled={busy}>
        {member ? "Salvar acesso" : "Cadastrar usuário"}
      </Button>
      {member && (
        <Button
          variant="secondary"

          onClick={onCancel}
        >
          Cancelar edição
        </Button>
      )}
    </form>
  );
}
