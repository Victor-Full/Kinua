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

/** Senha esquecida: pede o link e, quando ele chega, cria a senha nova. */
export default function RecoverPassword() {
  const link = useEmailLink(kinua.checkReset);
  const reset = useApiMutation(kinua.resetPassword);
  const [used, setUsed] = useState("");

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = formText(new FormData(e.currentTarget), "password");
    void reset.run({ token: link.token, password }, () => setUsed(link.token));
  }

  if (used && used === link.token) return <PasswordCreated />;
  if (!link.owner) return <AskLink busy={link.busy} expired={link.error} />;
  return (
    <PublicCard
      label="ACESSO PROFISSIONAL"
      title="Crie a senha nova"
      busy={reset.busy}
    >
      <form onSubmit={submit}>
        <TextField
          label="E-mail"
          type="email"
          value={link.owner.email}
          autoComplete="username"
          readOnly
        />
        <NewPasswordField />
        <ErrorMessage message={reset.error} />
        <Button fullWidth type="submit" disabled={reset.busy}>
          {reset.busy ? "Salvando…" : "Salvar senha nova"}
        </Button>
      </form>
    </PublicCard>
  );
}

function AskLink({ busy, expired }: { busy: boolean; expired: string }) {
  const ask = useApiMutation(kinua.forgotPassword);
  const [sent, setSent] = useState(false);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = formText(new FormData(e.currentTarget), "email");
    void ask.run(email, () => setSent(true));
  }

  return (
    <PublicCard
      label="ACESSO PROFISSIONAL"
      title="Esqueceu a senha?"
      busy={busy || ask.busy}
    >
      {busy ? (
        <p role="status">Conferindo o link…</p>
      ) : sent ? (
        <p role="status">
          Se este e-mail tiver uma conta, o link chega em alguns minutos e vale
          por 30 minutos. Confira também o spam. Quem ainda não criou a primeira
          senha usa o link do convite.
        </p>
      ) : (
        <form onSubmit={submit}>
          <ErrorMessage message={expired} />
          <p>Enviamos um link para você criar uma senha nova.</p>
          <TextField
            label="E-mail"
            name="email"
            type="email"
            autoComplete="username"
            maxLength={254}
            required
          />
          <ErrorMessage message={ask.error} />
          <Button fullWidth type="submit" disabled={ask.busy}>
            {ask.busy ? "Enviando…" : "Enviar link"}
          </Button>
        </form>
      )}
      <p>
        <Link href={routes.home}>Voltar ao login</Link>
      </p>
    </PublicCard>
  );
}
