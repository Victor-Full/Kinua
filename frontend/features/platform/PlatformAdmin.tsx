"use client";
import { useState } from "react";
import { keepPreviousData } from "@tanstack/react-query";
import { kinua } from "@/engines/api/endpoints";
import {
  planLabels,
  roleLabels,
  subscriptionStatusLabels,
} from "@/engines/domain/labels";
import { formatDateTime } from "@/engines/domain/formatters";
import { toDatetimeLocal, toUtcIso } from "@/engines/domain/datetime";
import KinuaLogo from "@/shared/brand/KinuaLogo";
import { formNumber, formText } from "@/engines/domain/form";
import type {
  Access,
  Clinic,
  ClinicPatch,
  Member,
  UserCreate,
} from "@/engines/api/types";
import { useApiAction } from "@/shared/hooks/useApiMutation";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { useDebounced } from "@/shared/hooks/useDebounced";
import { queries } from "@/shared/api/queries";
import { Button } from "@/shared/ui/Button";
import { DataTable } from "@/shared/ui/DataTable";
import { ErrorMessage } from "@/shared/ui/feedback";
import { SelectField, TextField } from "@/shared/ui/Field";
import { useConfirm } from "@/shared/ui/ConfirmProvider";
const dateLabel = (v: string | null) =>
  v ? formatDateTime(v) : "Sem expiração";
const inputDate = toDatetimeLocal;
const iso = toUtcIso;
export function AccessBadge({
  access,
  trial = false,
  unlimited = false,
}: {
  access: Access;
  trial?: boolean;
  unlimited?: boolean;
}) {
  const label =
    access.code === "subscription_cancelled"
      ? "CANCELADO"
      : access.code?.includes("expired")
        ? "EXPIRADO"
        : access.code === "access_not_started"
          ? "NÃO INICIADO"
          : !access.allowed
            ? "SUSPENSO"
            : trial
              ? "TESTE"
              : unlimited
                ? "ILIMITADO"
                : access.days_remaining !== null && access.days_remaining <= 7
                  ? "VENCE EM BREVE"
                  : "ATIVO";
  return (
    <span className={"access-badge " + (!access.allowed ? "blocked" : "")}>
      {label}
    </span>
  );
}
export function UserAccess({
  platform = false,
  clinics = [],
}: {
  platform?: boolean;
  clinics?: Clinic[];
}) {
  const confirm = useConfirm();
  const scope = platform ? "platform" : "clinic";
  const [selected, setSelected] = useState<Member | null>(null),
    [q, setQ] = useState(""),
    [clinic, setClinic] = useState(""),
    [status, setStatus] = useState(""),
    [message, setMessage] = useState("");
  const filter = useDebounced({ q, clinic_id: clinic, status }, 200);
  const list = useApiQuery({
    ...queries.members(scope, filter),
    placeholderData: keepPreviousData,
  });
  const action = useApiAction({ invalidates: [["members"], ["platform"]] });
  const members = list.data ?? [],
    busy = action.busy || list.refreshing,
    error = action.error || list.error;
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const is_active = formText(f, "is_active") === "true";
    setMessage("");
    if (
      selected &&
      !is_active &&
      !(await confirm({
        title: "Suspender usuário?",
        message: `${selected.name} perde o acesso agora e as sessões abertas são encerradas.`,
        confirmLabel: "Suspender usuário",
      }))
    )
      return;
    const saved = await action.run(async () => {
      const access = {
        role: formText<NonNullable<UserCreate["role"]>>(f, "role"),
        access_starts_at: iso(f.get("access_starts_at")),
        access_expires_at: iso(f.get("access_expires_at")),
      };
      if (selected)
        await kinua.updateMember(scope, selected.id, {
          ...access,
          is_active,
          suspension_reason: formText(f, "suspension_reason") || null,
        });
      else
        await kinua.createMember(scope, {
          ...access,
          name: formText(f, "name"),
          email: formText(f, "email"),
          password: formText(f, "password"),
          is_active: true,
          ...(platform ? { clinic_id: formText(f, "clinic_id") } : {}),
        });
    });
    if (!saved) return;
    setSelected(null);
    form.reset();
    setMessage("Acesso salvo.");
  }
  return (
    <section className="panel">
      <h2>Usuários e acessos</h2>
      <div className="form-grid">
        <TextField
          label="Buscar nome ou e-mail"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {platform && (
          <SelectField
            label="Filtrar clínica"
            value={clinic}
            onChange={(e) => setClinic(e.target.value)}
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
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">Todos</option>
          <option value="active">Ativos</option>
          <option value="account_disabled">Usuários suspensos</option>
          <option value="user_access_expired">Expiração individual</option>
          <option value="subscription_expired">Assinatura expirada</option>
          <option value="access_not_started">Acesso ainda não iniciado</option>
          <option value="clinic_suspended">Clínica suspensa</option>
        </SelectField>
      </div>
      {busy && <p role="status">Carregando…</p>}
      <DataTable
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
              {dateLabel(u.access.expires_at)}
            </td>
            <td>
              {u.last_login_at ? dateLabel(u.last_login_at) : "Nunca acessou"}
            </td>
            <td>
              <Button variant="secondary" onClick={() => setSelected(u)}>
                Gerenciar
              </Button>
            </td>
          </tr>
        ))}
      </DataTable>
      {!busy && !members.length && <p>Nenhum usuário encontrado.</p>}
      <h3>
        {selected ? "Editar acesso de " + selected.name : "Cadastrar usuário"}
      </h3>
      <form key={selected?.id || "new"} onSubmit={save}>
        <div className="form-grid">
          {!selected && (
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
            defaultValue={selected?.role || "physiotherapist"}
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
            defaultValue={inputDate(selected?.access_starts_at || null)}
          />
          <TextField
            label="Expiração individual (vazio segue clínica)"
            name="access_expires_at"
            type="datetime-local"
            defaultValue={inputDate(selected?.access_expires_at || null)}
          />
          {selected && (
            <>
              <SelectField
                label="Estado"
                name="is_active"
                defaultValue={String(selected.is_active)}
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
          {selected ? "Salvar acesso" : "Cadastrar usuário"}
        </Button>
        {selected && (
          <Button
            variant="secondary"

            onClick={() => setSelected(null)}
          >
            Cancelar edição
          </Button>
        )}
      </form>
      <ErrorMessage message={error} />
      <p role="status" className="success">
        {message}
      </p>
    </section>
  );
}
export default function PlatformAdmin({
  onLogout,
}: {
  onLogout: () => Promise<void>;
}) {
  const [tab, setTab] = useState("Visão geral"),
    [selected, setSelected] = useState<Clinic | null>(null),
    [q, setQ] = useState(""),
    [tenantMode, setTenantMode] = useState("all"),
    [message, setMessage] = useState("");
  const confirm = useConfirm();
  const clinicList = useApiQuery(queries.clinics()),
    statsQuery = useApiQuery(queries.platformStats()),
    audit = useApiQuery(queries.platformAudit());
  const action = useApiAction({ invalidates: [["platform"], ["members"]] });
  const clinics = clinicList.data ?? [],
    stats = statsQuery.data ?? {},
    logs = audit.data ?? [];
  const busy =
      action.busy ||
      clinicList.refreshing ||
      statsQuery.refreshing ||
      audit.refreshing,
    error = action.error || clinicList.error || statsQuery.error || audit.error;
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const subscription_status = formText<
      NonNullable<ClinicPatch["subscription_status"]>
    >(f, "subscription_status");
    const body = {
      name: formText(f, "name"),
      plan_code: formText<NonNullable<ClinicPatch["plan_code"]>>(
        f,
        "plan_code",
      ),
      subscription_status,
      is_active: subscription_status !== "suspended",
      access_starts_at: iso(f.get("access_starts_at")),
      access_expires_at: iso(f.get("access_expires_at")),
      max_users: formNumber(f, "max_users"),
      suspension_reason: formText(f, "suspension_reason") || null,
    };
    if (
      body.subscription_status === "suspended" &&
      !(await confirm({
        title: "Suspender clínica?",
        message: `Toda a equipe de ${body.name} perde o acesso agora e as sessões abertas são encerradas.`,
        confirmLabel: "Suspender clínica",
      }))
    )
      return;
    await mutate(async () => {
      if (selected) await kinua.updateClinic(selected.id, body);
      else await kinua.createClinic(body);
      setSelected(null);
    });
  }
  async function mutate(task: () => Promise<unknown>) {
    setMessage("");
    if (await action.run(task)) setMessage("Alteração salva.");
  }
  const labels: Record<string, string> = {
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
  return (
    <main className="platform-shell">
      <header className="platform-header">
        <KinuaLogo size={175} />
        <div>
          <span className="eyebrow">ADMINISTRAÇÃO DA PLATAFORMA</span>
          <h1>Gestão de acessos</h1>
        </div>
        <Button variant="secondary" onClick={() => void action.run(onLogout)}>
          Sair
        </Button>
      </header>
      <nav className="platform-tabs" aria-label="Administração">
        {["Visão geral", "Clínicas", "Usuários e acessos", "Auditoria"].map(
          (t) => (
            <Button
              variant={tab === t ? "primary" : "secondary"}
              aria-current={tab === t ? "page" : undefined}

              key={t}
              onClick={() => setTab(t)}
            >
              {t}
            </Button>
          ),
        )}
      </nav>
      <ErrorMessage message={error} />
      <p role="status">{busy ? "Carregando…" : message}</p>
      {tab === "Visão geral" && (
        <>
          <div className="platform-metrics">
            {Object.entries(labels).map(([k, v]) => (
              <article className="panel" key={k}>
                <span>{v}</span>
                <strong>{stats[k] ?? "—"}</strong>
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
      )}
      {tab === "Clínicas" && (
        <>
          <section className="panel">
            <h2>Clínicas</h2>
            <SelectField
              label="Tipo de ambiente"

              value={tenantMode}
              onChange={(e) => setTenantMode(e.target.value)}
            >
              <option value="all">Todas</option>
              <option value="production">Produção</option>
              <option value="demo">Demonstração</option>
            </SelectField>
            <TextField
              label="Buscar clínica"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <DataTable
              columns={["Clínica", "Plano", "Status", "Vencimento", "Ação"]}
            >
              {clinics
                .filter(
                  (c) =>
                    c.name.toLowerCase().includes(q.toLowerCase()) &&
                    (tenantMode === "all" ||
                      c.is_demo === (tenantMode === "demo")),
                )
                .map((c) => (
                  <tr key={c.id}>
                    <td>
                      {c.name}{" "}
                      {c.is_demo && <span className="access-badge">DEMO</span>}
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
                    <td>{dateLabel(c.access_expires_at)}</td>
                    <td>
                      <Button
                        variant="secondary"

                        onClick={() => setSelected(c)}
                      >
                        Gerenciar clínica
                      </Button>
                    </td>
                  </tr>
                ))}
            </DataTable>
            {!clinics.length && <p>Nenhuma clínica cadastrada.</p>}
          </section>
          <section className="panel">
            <h2>{selected ? "Editar clínica" : "Nova clínica"}</h2>
            {selected && (
              <div className="platform-tabs">
                <Button
                  disabled={busy}
                  onClick={() =>
                    void mutate(async () => {
                      const c = await kinua.extendClinic(selected.id, {
                        days: 7,
                        trial: true,
                      });
                      setSelected(c);
                    })
                  }
                >
                  Teste 7 dias
                </Button>
                {([7, 30, 90, 365] as const).map((days) => (
                  <Button
                    variant="secondary"

                    disabled={busy}
                    key={days}
                    onClick={() =>
                      void mutate(async () => {
                        const c = await kinua.extendClinic(selected.id, {
                          days,
                        });
                        setSelected(c);
                      })
                    }
                  >
                    +{days} dias
                  </Button>
                ))}
                <Button
                  variant="secondary"

                  disabled={busy}
                  onClick={() =>
                    void mutate(async () => {
                      await kinua.updateClinic(selected.id, {
                        access_expires_at: null,
                        access_starts_at: null,
                        subscription_status: "active",
                        is_active: true,
                        plan_code: "lifetime",
                      });
                      setSelected(null);
                    })
                  }
                >
                  Acesso ilimitado
                </Button>
              </div>
            )}
            <form
              key={selected ? selected.id + selected.access_expires_at : "new"}
              onSubmit={save}
            >
              <div className="form-grid">
                <TextField
                  label="Nome da clínica"
                  name="name"
                  defaultValue={selected?.name}
                  required
                  minLength={2}
                />
                <SelectField
                  label="Plano"
                  name="plan_code"
                  defaultValue={selected?.plan_code || "trial"}
                >
                  {[
                    "trial",
                    "monthly",
                    "quarterly",
                    "annual",
                    "custom",
                    "lifetime",
                  ].map((v) => (
                    <option key={v} value={v}>
                      {planLabels[v] || subscriptionStatusLabels[v] || v}
                    </option>
                  ))}
                </SelectField>
                <SelectField
                  label="Status da assinatura"
                  name="subscription_status"
                  defaultValue={selected?.subscription_status || "active"}
                >
                  {["active", "trial", "suspended", "expired", "cancelled"].map(
                    (v) => (
                      <option key={v} value={v}>
                        {planLabels[v] || subscriptionStatusLabels[v] || v}
                      </option>
                    ),
                  )}
                </SelectField>
                <TextField
                  label="Início"
                  type="datetime-local"
                  name="access_starts_at"
                  defaultValue={inputDate(selected?.access_starts_at || null)}
                />
                <TextField
                  label="Vencimento personalizado (vazio = ilimitado)"
                  type="datetime-local"
                  name="access_expires_at"
                  defaultValue={inputDate(selected?.access_expires_at || null)}
                />
                <TextField
                  label="Limite de usuários ativos"
                  name="max_users"
                  type="number"
                  min={1}
                  max={100000}
                  defaultValue={selected?.max_users ?? ""}
                />
                <TextField
                  label="Motivo da suspensão"
                  name="suspension_reason"
                  maxLength={2000}
                />
              </div>
              <Button type="submit" disabled={busy}>
                Salvar clínica
              </Button>
              {selected && (
                <Button
                  variant="secondary"

                  onClick={() => setSelected(null)}
                >
                  Nova clínica
                </Button>
              )}
            </form>
          </section>
        </>
      )}
      {tab === "Usuários e acessos" && (
        <UserAccess platform clinics={clinics} />
      )}
      {tab === "Auditoria" && (
        <section className="panel">
          <h2>Auditoria administrativa</h2>
          <DataTable columns={["Data", "Ação", "Ator / alvo", "Alterações"]}>
            {logs.map((a) => (
              <tr key={a.id}>
                <td>{dateLabel(a.created_at)}</td>
                <td>{a.action}</td>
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
      )}
    </main>
  );
}
