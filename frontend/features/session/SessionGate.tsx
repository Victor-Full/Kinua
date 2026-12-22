"use client";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { kinua } from "@/engines/api/endpoints";
import type { User } from "@/engines/api/types";
import { onAccessDenied, type AccessStatus } from "@/engines/session/access";
import { openSessionTabs, type SessionTabs } from "@/engines/session/tabs";
import AccessBlocked from "./AccessBlocked";
import LoadingScreen from "./LoadingScreen";
import Login from "./Login";
import { queries, setSession } from "@/shared/api/queries";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { useContrast } from "@/shared/hooks/useContrast";
import { useTheme } from "@/shared/hooks/useTheme";
import { homeFor, routes } from "@/shared/routes";

type Session = { user: User; logout: () => Promise<void> };

const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("SessionGate ausente");
  return session;
}

/**
 * Decide o que cada pessoa vê: login, acesso bloqueado ou as telas. O endereço não muda enquanto a pessoa entra
 * de novo, então ela volta para onde estava.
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
  const { data, loading } = useApiQuery(queries.me());
  const user = data ?? null;
  const lastUserId = useRef<string | null>(null);

  const tabs = useRef<SessionTabs | null>(null);

  useEffect(() => {
    if (!user) return;
    // Outra pessoa entrou neste aparelho: não abre a tela da anterior.
    if (lastUserId.current && lastUserId.current !== user.id)
      router.replace(homeFor(user));
    lastUserId.current = user.id;
  }, [user, router]);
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
        setSession(client, null);
      }),
    [client],
  );

  function enter(next: User) {
    setSession(client, next);
    tabs.current?.announce();
  }
  async function logout() {
    await kinua.logout();
    router.replace(routes.home);
    setSession(client, null);
    tabs.current?.announce();
  }

  if (loading) return <LoadingScreen />;
  if (blocked)
    return <AccessBlocked status={blocked} onBack={() => setBlocked(null)} />;
  if (!user) return <Login onLogin={enter} />;
  // A chave recomeça as telas do zero quando a pessoa conectada muda.
  return (
    <SessionContext key={user.id} value={{ user, logout }}>
      {children}
    </SessionContext>
  );
}
