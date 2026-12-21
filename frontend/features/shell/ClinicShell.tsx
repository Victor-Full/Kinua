"use client";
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

function Frame({ children }: { children: React.ReactNode }) {
  const { user, logout } = useSession();
  const { pending } = useUnsavedChanges();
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
        onLogout={() => {
          if (!pending) void run(logout);
        }}
      />
      <div className="main-shell">
        <Topbar user={user} />
        <main className="content" id="main-content" tabIndex={-1}>
          {pending && (
            <p className="info-box" role="status">
              Existem alterações não salvas. Salve os dados atuais antes de
              sair.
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
