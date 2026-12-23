"use client";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "@/features/session/SessionGate";
import { PatientSearchProvider } from "@/features/patients/PatientSearch";
import { useApiAction } from "@/shared/hooks/useApiMutation";
import { useStoredChoice } from "@/shared/hooks/useStoredChoice";
import {
  UnsavedChangesProvider,
  useUnsavedChanges,
} from "@/shared/providers/UnsavedChanges";
import { classNames } from "@/shared/ui/classNames";
import { ErrorMessage } from "@/shared/ui/feedback";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";

/** Moldura das telas da clínica: menu, topo, avisos gerais e rodapé. */
export default function ClinicShell({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <UnsavedChangesProvider>
      <PatientSearchProvider>
        <Frame>{children}</Frame>
      </PatientSearchProvider>
    </UnsavedChangesProvider>
  );
}

/** Ao trocar de tela, o teclado e o leitor de tela continuam no conteúdo novo. */
function useFocusOnNavigation() {
  const content = useRef<HTMLElement>(null);
  const path = usePathname();
  const last = useRef(path);
  useEffect(() => {
    if (last.current === path) return;
    last.current = path;
    // A busca do topo troca de tela enquanto a pessoa digita.
    if (document.activeElement instanceof HTMLInputElement) return;
    content.current?.focus({ preventScroll: true });
  }, [path]);
  return content;
}

function Frame({ children }: { children: React.ReactNode }) {
  const { user, logout, switchClinic } = useSession();
  const { pending } = useUnsavedChanges();
  const content = useFocusOnNavigation();
  const [sidebar, setSidebar] = useStoredChoice("kinua-sidebar", "expanded");
  const collapsed = sidebar === "collapsed";
  const { run, error } = useApiAction();
  return (
    <div
      className={classNames(
        "app-shell",
        user.is_demo && "demo-shell",
        collapsed && "sidebar-collapsed",
      )}
    >
      <a className="skip-link" href="#main-content">
        Ir para o conteúdo
      </a>
      {user.is_demo && (
        <div className="demo-banner" role="status">
          AMBIENTE DE DEMONSTRAÇÃO — todos os dados apresentados são fictícios.
        </div>
      )}
      <Sidebar
        user={user}
        collapsed={collapsed}
        onCollapse={(next) => setSidebar(next ? "collapsed" : "expanded")}
        onSwitchClinic={() => {
          if (!pending) switchClinic();
        }}
        onLogout={() => {
          if (!pending) void run(logout);
        }}
      />
      <div className="main-shell">
        <Topbar user={user} />
        <main ref={content} className="content" id="main-content" tabIndex={-1}>
          {pending && (
            <p className="info-box" role="status">
              Existem alterações não salvas. Salve ou descarte antes de sair.
            </p>
          )}
          <ErrorMessage message={error} />
          {children}
          <footer className="page-footer">
            KINUA · Medição assistida em 2D{" "}
            <span>A interpretação final pertence ao profissional.</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
