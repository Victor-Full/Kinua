"use client";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { kinua } from "@/engines/api/endpoints";
import type { User } from "@/engines/api/types";
import {
  needsSecondStep,
  onAccessDenied,
  type AccessStatus,
} from "@/engines/session/access";
import { openSessionTabs, type SessionTabs } from "@/engines/session/tabs";
import AccessBlocked from "./AccessBlocked";
import ChooseClinic from "./ChooseClinic";
import LoadingScreen from "./LoadingScreen";
import Login from "./Login";
import SecondStep from "./SecondStep";
import SessionEnding from "./SessionEnding";
import { queries, setSession } from "@/shared/api/queries";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { useContrast } from "@/shared/hooks/useContrast";
import { useTheme } from "@/shared/hooks/useTheme";
import { homeFor, routes } from "@/shared/routes";

type Session = {
  user: User;
  logout: () => Promise<void>;
  /** Abre a escolha de clínica sem sair da conta. */
  switchClinic: () => void;
};

const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("SessionGate ausente");
  return session;
}

/**
 * Decide o que cada pessoa vê: login, segunda etapa, acesso bloqueado, escolha
 * da clínica ou as telas. O endereço não muda enquanto a pessoa entra de novo,
 * então ela volta para onde estava.
 */
export default function SessionGate({
  children,
}: {
  children: React.ReactNode;
}) {
  useTheme();
  useContrast();
  const router = useRouter();
  const client = useQueryClient();
  const [blocked, setBlocked] = useState<AccessStatus | null>(null);
  const [choosing, setChoosing] = useState(false);
  const { data, loading } = useApiQuery(queries.me());
  const user = data ?? null;
  // A mesma pessoa em outra clínica recomeça as telas, como outra pessoa.
  const identity = user?.clinic_id ? `${user.id}:${user.clinic_id}` : null;
  const lastIdentity = useRef<string | null>(null);

  const tabs = useRef<SessionTabs | null>(null);

  useEffect(() => {
    if (!user || !identity) return;
    // Outra pessoa ou outra clínica: não abre a tela da anterior.
    if (lastIdentity.current && lastIdentity.current !== identity)
      router.replace(homeFor(user));
    lastIdentity.current = identity;
  }, [user, identity, router]);
  useEffect(() => {
    tabs.current = openSessionTabs(() => {
      setBlocked(null);
      void client.invalidateQueries({ queryKey: queries.me().queryKey });
    });
    return () => tabs.current?.close();
  }, [client]);
  useEffect(
    () =>
      onAccessDenied((status) => {
        if (status.code !== "session_expired") setBlocked(status);
        // A segunda etapa tem prazo: passou, a pessoa volta ao login.
        else setBlocked((now) => (now && needsSecondStep(now) ? null : now));
        setSession(client, null);
      }),
    [client],
  );

  function enter(next: User) {
    setBlocked(null);
    setChoosing(false);
    setSession(client, next);
    tabs.current?.announce();
  }
  async function logout() {
    await kinua.logout();
    setBlocked(null);
    setChoosing(false);
    router.replace(routes.home);
    setSession(client, null);
    tabs.current?.announce();
  }

  if (loading) return <LoadingScreen />;
  if (blocked && needsSecondStep(blocked))
    return (
      <SecondStep
        setup={blocked.code === "two_factor_setup"}
        onEnter={enter}
        onLogout={logout}
      />
    );
  if (blocked)
    return <AccessBlocked status={blocked} onBack={() => setBlocked(null)} />;
  if (!user) return <Login onLogin={enter} />;
  if (choosing || !identity)
    return (
      <ChooseClinic
        user={user}
        onEnter={enter}
        onCancel={identity ? () => setChoosing(false) : undefined}
        onLogout={logout}
      />
    );
  // A chave recomeça as telas do zero quando a pessoa ou a clínica muda.
  return (
    <SessionContext
      key={identity}
      value={{ user, logout, switchClinic: () => setChoosing(true) }}
    >
      {children}
      <SessionEnding ending={user.ending} />
    </SessionContext>
  );
}
