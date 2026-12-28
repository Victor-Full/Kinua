"use client";
import { useState } from "react";
import Link from "next/link";
import { kinua } from "@/engines/api/endpoints";
import { formText } from "@/engines/domain/form";
import { useApiMutation } from "@/shared/hooks/useApiMutation";
import { useEmailLink } from "@/shared/hooks/useEmailLink";
import { routes } from "@/shared/routes";
import { Button } from "@/shared/ui/Button";
import { ErrorMessage } from "@/shared/ui/feedback";
import { TextField } from "@/shared/ui/Field";
import NewPasswordField from "@/shared/ui/NewPasswordField";
import PasswordCreated from "./PasswordCreated";
import PublicCard from "./PublicCard";

/** Primeiro acesso: a pessoa convidada abre o link do e-mail e cria a senha. */
export default function AcceptInvite() {
  const link = useEmailLink(kinua.checkInvite);
  const activate = useApiMutation(kinua.activate);
  // Guarda qual link terminou: outro aberto na mesma aba recomeça.
  const [used, setUsed] = useState("");
  const invite = link.owner;

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    void activate.run(
      {
        token: link.token,
        name: formText(form, "name"),
        password: formText(form, "password"),
      },
      () => setUsed(link.token),
    );
  }

  if (used && used === link.token) return <PasswordCreated />;
  if (!invite)
    return (
      <PublicCard label="CONVITE" title="Convite para o KINUA" busy={link.busy}>
        {link.busy ? (
          <p role="status">Conferindo o convite…</p>
        ) : (
          <>
            {!link.error && (
              <p>Abra o link que chegou no seu e-mail para continuar.</p>
            )}
            <ErrorMessage message={link.error} />
            <Link className="button secondary" href={routes.home}>
              Ir para o login
            </Link>
          </>
        )}
      </PublicCard>
    );
  return (
    <PublicCard
      label="CONVITE"
      title={`${invite.clinic} convidou você`}
      busy={activate.busy}
    >
      <p>Confira o seu nome e crie a sua senha para entrar no KINUA.</p>
      <form onSubmit={submit}>
        <TextField
          label="E-mail"
          type="email"
          value={invite.email}
          autoComplete="username"
          readOnly
        />
        <TextField
          label="Seu nome"
          name="name"
          defaultValue={invite.name}
          autoComplete="name"
          minLength={2}
          maxLength={160}
          required
        />
        <NewPasswordField />
        <ErrorMessage message={activate.error} />
        <Button fullWidth type="submit" disabled={activate.busy}>
          {activate.busy ? "Criando…" : "Criar senha e aceitar"}
        </Button>
      </form>
    </PublicCard>
  );
}
