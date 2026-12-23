import type { MemberFilter } from "@/engines/api/endpoints";
import type { Clinic } from "@/engines/api/types";
import { SelectField, TextField } from "@/shared/ui/Field";

export default function MemberFilters({
  filter,
  onChange,
  platform,
  clinics,
}: {
  filter: MemberFilter;
  onChange: (filter: MemberFilter) => void;
  platform: boolean;
  clinics: Clinic[];
}) {
  const change = (part: Partial<MemberFilter>) =>
    onChange({ ...filter, ...part });
  return (
    <div className="form-grid">
      <TextField
        label="Buscar nome ou e-mail"
        value={filter.q}
        onChange={(e) => change({ q: e.target.value })}
      />
      {platform && (
        <SelectField
          label="Filtrar clínica"
          value={filter.clinic_id}
          onChange={(e) => change({ clinic_id: e.target.value })}
        >
          <option value="">Todas as clínicas</option>
          {clinics.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SelectField>
      )}
      <SelectField
        label="Filtrar status"
        value={filter.status}
        onChange={(e) => change({ status: e.target.value })}
      >
        <option value="">Todos</option>
        <option value="active">Ativos</option>
        <option value="invite_pending">Convites à espera</option>
        <option value="account_disabled">Usuários suspensos</option>
        <option value="user_access_expired">Expiração individual</option>
        <option value="subscription_expired">Assinatura expirada</option>
        <option value="access_not_started">Acesso ainda não iniciado</option>
        <option value="clinic_suspended">Clínica suspensa</option>
      </SelectField>
    </div>
  );
}
