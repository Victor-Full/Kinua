"use client";
import { useState } from "react";
import { keepPreviousData } from "@tanstack/react-query";
import { kinua, type MemberFilter } from "@/engines/api/endpoints";
import type { Clinic, Member, UserCreate } from "@/engines/api/types";
import { toUtcIso } from "@/engines/domain/datetime";
import { formText } from "@/engines/domain/form";
import { queries } from "@/shared/api/queries";
import { useApiAction } from "@/shared/hooks/useApiMutation";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { useDebounced } from "@/shared/hooks/useDebounced";
import { useConfirm } from "@/shared/ui/ConfirmProvider";
import { ErrorMessage, SuccessMessage } from "@/shared/ui/feedback";
import MemberFilters from "./MemberFilters";
import MemberForm from "./MemberForm";
import MemberTable from "./MemberTable";

/** Usuários e acessos: da própria clínica ou, com `platform`, de todas. */
export default function UserAccess({
  platform = false,
  clinics = [],
}: {
  platform?: boolean;
  clinics?: Clinic[];
}) {
  const confirm = useConfirm();
  const scope = platform ? "platform" : "clinic";
  const [selected, setSelected] = useState<Member | null>(null);
  const [filter, setFilter] = useState<MemberFilter>({
    q: "",
    clinic_id: "",
    status: "",
  });
  const [message, setMessage] = useState("");
  const list = useApiQuery({
    ...queries.members(scope, useDebounced(filter, 200)),
    placeholderData: keepPreviousData,
  });
  const action = useApiAction({ invalidates: [["members"], ["platform"]] });
  const members = list.data ?? [];
  const busy = action.busy || list.refreshing;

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
        access_starts_at: toUtcIso(f.get("access_starts_at")),
        access_expires_at: toUtcIso(f.get("access_expires_at")),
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
          is_active: true,
          ...(platform ? { clinic_id: formText(f, "clinic_id") } : {}),
        });
    });
    if (!saved) return;
    setSelected(null);
    form.reset();
    setMessage(
      selected
        ? "Acesso salvo."
        : "Convite a caminho do e-mail. A pessoa cria a própria senha pelo link, que vale por 3 dias.",
    );
  }
  async function resend(member: Member) {
    setMessage("");
    if (await action.run(() => kinua.resendInvite(scope, member.id)))
      setMessage(
        `Convite reenviado para ${member.email}. O link anterior deixa de valer.`,
      );
  }
  async function cancelInvite(member: Member) {
    setMessage("");
    if (
      !(await confirm({
        title: "Retirar convite?",
        message: `O link enviado para ${member.email} deixa de funcionar.`,
        confirmLabel: "Retirar convite",
      }))
    )
      return;
    if (await action.run(() => kinua.cancelInvite(scope, member.id))) {
      if (selected?.id === member.id) setSelected(null);
      setMessage("Convite retirado.");
    }
  }
  async function release(member: Member) {
    setMessage("");
    if (
      !(await confirm({
        title: "Liberar celular perdido?",
        message: `Confirme antes, por telefone ou pessoalmente, que o pedido é mesmo de ${member.name}. A verificação e a senha atual deixam de valer, e um link para recomeçar vai para ${member.email}.`,
        confirmLabel: "Liberar",
      }))
    )
      return;
    if (await action.run(() => kinua.releaseTwoFactor(member.id)))
      setMessage(`Liberado. O link para recomeçar vai para ${member.email}.`);
  }
  return (
    <section className="panel">
      <h2>Usuários e acessos</h2>
      <MemberFilters
        filter={filter}
        onChange={setFilter}
        platform={platform}
        clinics={clinics}
      />
      {busy && <p role="status">Carregando…</p>}
      <MemberTable
        members={members}
        busy={busy}
        onSelect={setSelected}
        onResend={(member) => void resend(member)}
        onCancelInvite={(member) => void cancelInvite(member)}
        onRelease={platform ? (member) => void release(member) : undefined}
      />
      {!busy && !members.length && <p>Nenhum usuário encontrado.</p>}
      <h3>
        {selected
          ? "Editar acesso de " + selected.name
          : "Convidar para a equipe"}
      </h3>
      <MemberForm
        key={selected?.id || "new"}
        member={selected}
        platform={platform}
        clinics={clinics}
        busy={busy}
        onSubmit={save}
        onCancel={() => setSelected(null)}
      />
      <ErrorMessage message={action.error || list.error} />
      <SuccessMessage message={message} />
    </section>
  );
}
