"use client";
import { ArrowUpRight, ShieldCheck } from "lucide-react";
import KinuaLogo from "./brand/KinuaLogo";
import MovementArt from "./brand/MovementArt";
import { kinua } from "@/engines/api/endpoints";
import { formText } from "@/engines/domain/form";
import type { LoginInput, User } from "@/engines/api/types";
import { useApiMutation } from "@/shared/hooks/useApiMutation";
export default function Login({ onLogin }: { onLogin: (u: User) => void }) {
  const login = useApiMutation(async (body: LoginInput) => {
    await kinua.login(body);
    return kinua.me();
  });
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    void login.run(
      { email: formText(form, "email"), password: formText(form, "password") },
      onLogin,
    );
  }
  return (
    <main className="login-page">
      <section className="login-intro">
        <KinuaLogo theme="dark" size={206} showTagline />
        <MovementArt className="login-art" />
        <div className="login-message">
          <span className="eyebrow">TECNOLOGIA. SAÚDE. MOVIMENTO HUMANO.</span>
          <h1>
            Pessoas em melhor
            <br />
            movimento
            <br />
            vivem melhor.
          </h1>
          <p>
            Ciência hoje. Movimento sempre.
            <br />
            Mais precisão para o seu olhar clínico.
          </p>
          <div className="login-lines">
            <span>01 Capturar</span>
            <span>02 Medir</span>
            <span>03 Revisar</span>
          </div>
        </div>
        <p className="small">
          Tecnologia de apoio. Julgamento do fisioterapeuta.
        </p>
      </section>
      <section className="login-form">
        <div>
          <span className="eyebrow">ACESSO PROFISSIONAL</span>
          <h2>Bem-vindo à KINUA</h2>
          <p className="muted">Entre com sua conta para continuar.</p>
          <form onSubmit={submit}>
            <label>
              E-mail
              <input
                name="email"
                type="email"
                required
                autoComplete="username"
                placeholder="seu@email.com"
              />
            </label>
            <label>
              Senha
              <input
                name="password"
                type="password"
                required
                autoComplete="current-password"
              />
            </label>
            {login.error && (
              <p className="error" role="alert">
                {login.error}
              </p>
            )}
            <button className="full" disabled={login.busy}>
              {login.busy ? "Entrando…" : "Entrar na plataforma"}
              <ArrowUpRight size={17} />
            </button>
          </form>
          <p className="login-help">
            <ShieldCheck size={18} />
            Acesso restrito aos profissionais da clínica.
          </p>
        </div>
      </section>
    </main>
  );
}
