"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "@/features/session/SessionGate";
import KinuaLogo from "@/shared/brand/KinuaLogo";
import { useApiAction } from "@/shared/hooks/useApiMutation";
import { routes } from "@/shared/routes";
import { Button } from "@/shared/ui/Button";
import { classNames } from "@/shared/ui/classNames";
import { ErrorMessage } from "@/shared/ui/feedback";

const tabs = [
  { label: "Visão geral", href: routes.platform },
  { label: "Clínicas", href: routes.platformClinics },
  { label: "Usuários e acessos", href: routes.platformUsers },
  { label: "Auditoria", href: routes.platformAudit },
  { label: "Minha conta", href: routes.platformAccount },
];

/** Moldura da administração da plataforma. */
export default function PlatformShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const path = usePathname();
  const { user, logout, switchClinic } = useSession();
  const { run, error } = useApiAction();
  return (
    <main className="platform-shell">
      <header className="platform-header">
        <KinuaLogo size={175} />
        <div>
          <span className="eyebrow">ADMINISTRAÇÃO DA PLATAFORMA</span>
          <h1>Gestão de acessos</h1>
        </div>
        {user.clinics.length > 1 && (
          <Button variant="secondary" onClick={switchClinic}>
            Trocar de clínica
          </Button>
        )}
        <Button variant="secondary" onClick={() => void run(logout)}>
          Sair
        </Button>
      </header>
      <nav className="platform-tabs" aria-label="Administração">
        {tabs.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            className={classNames("button", path !== tab.href && "secondary")}
            aria-current={path === tab.href ? "page" : undefined}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      <ErrorMessage message={error} />
      {children}
    </main>
  );
}
