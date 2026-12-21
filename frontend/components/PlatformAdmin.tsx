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
import KinuaLogo from "./brand/KinuaLogo";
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
      !window.confirm("Suspender este usuário e encerrar suas sessões?")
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
        <label>
          Buscar nome ou e-mail
          <input value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        {platform && (
          <label>
            Filtrar clínica
            <select value={clinic} onChange={(e) => setClinic(e.target.value)}>
              <option value="">Todas as clínicas</option>
              {clinics.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Filtrar status
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Todos</option>
            <option value="active">Ativos</option>
            <option value="account_disabled">Usuários suspensos</option>
            <option value="user_access_expired">Expiração individual</option>
            <option value="subscription_expired">Assinatura expirada</option>
            <option value="access_not_started">
              Acesso ainda não iniciado
            </option>
            <option value="clinic_suspended">Clínica suspensa</option>
          </select>
        </label>
      </div>
      {busy && <p role="status">Carregando…</p>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Usuário</th>
              <th>Permissão</th>
              <th>Acesso</th>
              <th>Último login</th>
              <th>Ação</th>
            </tr>
          </thead>
          <tbody>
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
                  {u.last_login_at
                    ? dateLabel(u.last_login_at)
                    : "Nunca acessou"}
                </td>
                <td>
                  <button className="secondary" onClick={() => setSelected(u)}>
                    Gerenciar
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!busy && !members.length && <p>Nenhum usuário encontrado.</p>}
      <h3>
        {selected ? "Editar acesso de " + selected.name : "Cadastrar usuário"}
      </h3>
      <form key={selected?.id || "new"} onSubmit={save}>
        <div className="form-grid">
          {!selected && (
            <>
              <label>
                Nome
                <input name="name" required minLength={2} />
              </label>
              <label>
                E-mail
                <input name="email" type="email" required />
              </label>
              <label>
                Senha inicial
                <input
                  name="password"
                  type="password"
                  minLength={12}
                  maxLength={128}
                  autoComplete="new-password"
                  required
                />
              </label>
              {platform && (
                <label>
                  Clínica
                  <select name="clinic_id" required>
                    {clinics.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </>
          )}
          <label>
            Permissão
            <select
              name="role"
              defaultValue={selected?.role || "physiotherapist"}
            >
              <option value="physiotherapist">Fisioterapeuta</option>
              <option value="admin">Administrador da clínica</option>
              {platform && (
                <option value="platform_admin">Administrador global</option>
              )}
            </select>
          </label>
          <label>
            Início individual (vazio segue clínica)
            <input
              name="access_starts_at"
              type="datetime-local"
              defaultValue={inputDate(selected?.access_starts_at || null)}
            />
          </label>
          <label>
            Expiração individual (vazio segue clínica)
            <input
              name="access_expires_at"
              type="datetime-local"
              defaultValue={inputDate(selected?.access_expires_at || null)}
            />
          </label>
          {selected && (
            <>
              <label>
                Estado
                <select
                  name="is_active"
                  defaultValue={String(selected.is_active)}
                >
                  <option value="true">Ativo</option>
                  <option value="false">Suspenso</option>
                </select>
              </label>
              <label>
                Motivo da suspensão
                <input name="suspension_reason" maxLength={2000} />
              </label>
            </>
          )}
        </div>
        <button disabled={busy}>
          {selected ? "Salvar acesso" : "Cadastrar usuário"}
        </button>
        {selected && (
          <button
            className="secondary"
            type="button"
            onClick={() => setSelected(null)}
          >
            Cancelar edição
          </button>
        )}
      </form>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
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
      !window.confirm("Suspender esta clínica e encerrar as sessões da equipe?")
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
        <button className="secondary" onClick={() => void action.run(onLogout)}>
          Sair
        </button>
      </header>
      <nav className="platform-tabs" aria-label="Administração">
        {["Visão geral", "Clínicas", "Usuários e acessos", "Auditoria"].map(
          (t) => (
            <button
              aria-current={tab === t ? "page" : undefined}
              className={tab === t ? "" : "secondary"}
              key={t}
              onClick={() => setTab(t)}
            >
              {t}
            </button>
          ),
        )}
      </nav>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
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
            <label>
              Tipo de ambiente
              <select
                aria-label="Tipo de ambiente"
                value={tenantMode}
                onChange={(e) => setTenantMode(e.target.value)}
              >
                <option value="all">Todas</option>
                <option value="production">Produção</option>
                <option value="demo">Demonstração</option>
              </select>
            </label>
            <label>
              Buscar clínica
              <input value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Clínica</th>
                    <th>Plano</th>
                    <th>Status</th>
                    <th>Vencimento</th>
                    <th>Ação</th>
                  </tr>
                </thead>
                <tbody>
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
                          {c.is_demo && (
                            <span className="access-badge">DEMO</span>
                          )}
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
                          <button
                            className="secondary"
                            onClick={() => setSelected(c)}
                          >
                            Gerenciar clínica
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            {!clinics.length && <p>Nenhuma clínica cadastrada.</p>}
          </section>
          <section className="panel">
            <h2>{selected ? "Editar clínica" : "Nova clínica"}</h2>
            {selected && (
              <div className="platform-tabs">
                <button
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
                </button>
                {([7, 30, 90, 365] as const).map((days) => (
                  <button
                    className="secondary"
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
                  </button>
                ))}
                <button
                  className="secondary"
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
                </button>
              </div>
            )}
            <form
              key={selected ? selected.id + selected.access_expires_at : "new"}
              onSubmit={save}
            >
              <div className="form-grid">
                <label>
                  Nome da clínica
                  <input
                    name="name"
                    defaultValue={selected?.name}
                    required
                    minLength={2}
                  />
                </label>
                <label>
                  Plano
                  <select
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
                  </select>
                </label>
                <label>
                  Status da assinatura
                  <select
                    name="subscription_status"
                    defaultValue={selected?.subscription_status || "active"}
                  >
                    {[
                      "active",
                      "trial",
                      "suspended",
                      "expired",
                      "cancelled",
                    ].map((v) => (
                      <option key={v} value={v}>
                        {planLabels[v] || subscriptionStatusLabels[v] || v}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Início
                  <input
                    type="datetime-local"
                    name="access_starts_at"
                    defaultValue={inputDate(selected?.access_starts_at || null)}
                  />
                </label>
                <label>
                  Vencimento personalizado (vazio = ilimitado)
                  <input
                    type="datetime-local"
                    name="access_expires_at"
                    defaultValue={inputDate(
                      selected?.access_expires_at || null,
                    )}
                  />
                </label>
                <label>
                  Limite de usuários ativos
                  <input
                    name="max_users"
                    type="number"
                    min={1}
                    max={100000}
                    defaultValue={selected?.max_users ?? ""}
                  />
                </label>
                <label>
                  Motivo da suspensão
                  <input name="suspension_reason" maxLength={2000} />
                </label>
              </div>
              <button disabled={busy}>Salvar clínica</button>
              {selected && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setSelected(null)}
                >
                  Nova clínica
                </button>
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
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Ação</th>
                  <th>Ator / alvo</th>
                  <th>Alterações</th>
                </tr>
              </thead>
              <tbody>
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
              </tbody>
            </table>
          </div>
          {!logs.length && <p>Nenhuma alteração registrada.</p>}
        </section>
      )}
    </main>
  );
}
