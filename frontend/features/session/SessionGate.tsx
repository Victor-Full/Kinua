"use client";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { kinua } from "@/engines/api/endpoints";
import type { User } from "@/engines/api/types";
import { onAccessDenied, type AccessStatus } from "@/engines/session/access";
import AccessBlocked from "@/components/AccessBlocked";
import Login from "@/components/Login";
import PlatformAdmin from "@/components/PlatformAdmin";
import { queries, setSession } from "@/shared/api/queries";
import KinuaLogo from "@/shared/brand/KinuaLogo";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { useTheme } from "@/shared/hooks/useTheme";
import { routes } from "@/shared/routes";

type Session = { user: User; logout: () => Promise<void> };

const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("SessionGate ausente");
  return session;
}

/**
 * Decide o que cada pessoa vê: login, acesso bloqueado, administração da
 * plataforma ou as telas da clínica. O endereço não muda enquanto a pessoa entra
 * de novo, então ela volta para onde estava.
 */
export default function SessionGate({
  children,
}: {
  children: React.ReactNode;
}) {
  useTheme();
  const router = useRouter();
  const client = useQueryClient();
  const [blocked, setBlocked] = useState<AccessStatus | null>(null);
  const { data, loading } = useApiQuery(queries.me());
  const user = data ?? null;
  const lastUserId = useRef<string | null>(null);

  useEffect(() => {
    if (user) lastUserId.current = user.id;
  }, [user]);
  useEffect(
    () =>
      onAccessDenied((status) => {
        if (status.code !== "session_expired") setBlocked(status);
        setSession(client, null);
      }),
    [client],
  );

  function enter(next: User) {
    // Outra pessoa entrou neste aparelho: não abre a tela da anterior.
    if (lastUserId.current && lastUserId.current !== next.id)
      router.replace(routes.home);
    setSession(client, next);
  }
  async function logout() {
    await kinua.logout();
    router.replace(routes.home);
    setSession(client, null);
  }

  if (loading)
    return (
      <main className="loading-screen">
        <div className="brand-pulse">
          <KinuaLogo variant="symbol" size={66} />
        </div>
        <p>Carregando sua clínica…</p>
      </main>
    );
  if (blocked)
    return <AccessBlocked status={blocked} onBack={() => setBlocked(null)} />;
  if (!user) return <Login onLogin={enter} />;
  if (user.role === "platform_admin")
    return <PlatformAdmin onLogout={logout} />;
  return <SessionContext value={{ user, logout }}>{children}</SessionContext>;
}
