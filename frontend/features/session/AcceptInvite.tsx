"use client";
import { useState } from "react";
import Link from "next/link";
import { kinua } from "@/engines/api/endpoints";
import type { Invite } from "@/engines/api/types";
import { formText } from "@/engines/domain/form";
import KinuaLogo from "@/shared/brand/KinuaLogo";
import { useApiMutation } from "@/shared/hooks/useApiMutation";
import { useContrast } from "@/shared/hooks/useContrast";
import { useLinkToken } from "@/shared/hooks/useLinkToken";
import { useTheme } from "@/shared/hooks/useTheme";
import { routes } from "@/shared/routes";
import { Button } from "@/shared/ui/Button";
import { ErrorMessage } from "@/shared/ui/feedback";
import { TextField } from "@/shared/ui/Field";
import NewPasswordField from "./NewPasswordField";

/** Primeiro acesso: a pessoa convidada abre o link do e-mail e cria a senha. */
export default function AcceptInvite() {
  useTheme();
  useContrast();
  const [token, setToken] = useState("");
  const [invite, setInvite] = useState<Invite | null>(null);
  const [done, setDone] = useState(false);
  const check = useApiMutation(kinua.checkInvite);
  const activate = useApiMutation(kinua.activate);
  useLinkToken((found) => {
    setToken(found);
    setInvite(null);
    setDone(false);
    void check.run(found, setInvite);
  });

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    void activate.run(
      {
        token,
        name: formText(form, "name"),
        password: formText(form, "password"),
      },
      () => setDone(true),
    );
  }

  return (
    <main className="access-page">
      <section className="panel" aria-busy={check.busy || activate.busy}>
        <KinuaLogo size={190} />
        <span className="eyebrow">CONVITE</span>
        {done ? (
          <>
            <h1>Senha criada</h1>
            <p role="status">Agora entre com o seu e-mail e a senha nova.</p>
            <Link className="button" href={routes.home}>
              Entrar
            </Link>
          </>
        ) : invite ? (
          <>
            <h1>{invite.clinic} convidou você</h1>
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
          </>
        ) : (
          <>
            <h1>Convite para o KINUA</h1>
            {check.busy ? (
              <p role="status">Conferindo o convite…</p>
            ) : (
              <>
                {!check.error && (
                  <p>Abra o link que chegou no seu e-mail para continuar.</p>
                )}
                <ErrorMessage message={check.error} />
                <Link className="button secondary" href={routes.home}>
                  Ir para o login
                </Link>
              </>
            )}
          </>
        )}
      </section>
    </main>
  );
}
