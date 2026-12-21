"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { homeFor, routes } from "@/shared/routes";
import LoadingScreen from "./LoadingScreen";
import { useSession } from "./SessionGate";

/**
 * Leva cada perfil para a sua área: quem administra a plataforma não abre as
 * telas da clínica, e o contrário. A proteção dos dados é do servidor.
 */
export default function AccessArea({
  area,
  children,
}: {
  area: "clinic" | "platform";
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { user } = useSession();
  const home = homeFor(user);
  const allowed = (home === routes.platform) === (area === "platform");
  useEffect(() => {
    if (!allowed) router.replace(home);
  }, [allowed, home, router]);
  return allowed ? children : <LoadingScreen />;
}
