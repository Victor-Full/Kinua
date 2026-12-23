"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  Check,
  Contrast,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  Sun,
} from "lucide-react";
import type { User } from "@/engines/api/types";
import KinuaLogo from "@/shared/brand/KinuaLogo";
import { useContrast } from "@/shared/hooks/useContrast";
import { useTheme } from "@/shared/hooks/useTheme";
import { useUnsavedChanges } from "@/shared/providers/UnsavedChanges";
import { routes } from "@/shared/routes";
import { Button } from "@/shared/ui/Button";
import { classNames } from "@/shared/ui/classNames";
import { currentItem, navigation } from "./navigation";

export default function Sidebar({
  user,
  collapsed,
  onCollapse,
  onSwitchClinic,
  onLogout,
}: {
  user: User;
  collapsed: boolean;
  onCollapse: (collapsed: boolean) => void;
  onSwitchClinic: () => void;
  onLogout: () => void;
}) {
  const current = currentItem(usePathname());
  const { pending } = useUnsavedChanges();
  const { dark, toggle } = useTheme();
  const contrast = useContrast();
  const collapseLabel = collapsed ? "Expandir navegação" : "Recolher navegação";
  const themeLabel = dark ? "Tema claro" : "Tema escuro";
  const holdIfPending = (event: React.MouseEvent) => {
    if (pending) event.preventDefault();
  };
  return (
    <aside className="sidebar" aria-label="Menu">
      <Link
        className="brand"
        href={routes.home}
        aria-label="KINUA, início"
        onClick={holdIfPending}
      >
        <KinuaLogo
          variant={collapsed ? "symbol" : "horizontal"}
          theme="dark"
          size={collapsed ? 38 : 174}
        />
      </Link>
      <Button
        className="sidebar-collapse"
        aria-label={collapseLabel}
        title={collapseLabel}
        onClick={() => onCollapse(!collapsed)}
      >
        {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
      </Button>
      <div className="workspace-label">ESPAÇO CLÍNICO</div>
      <nav aria-label="Navegação principal">
        {navigation.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={classNames("button", item === current && "active")}
            title={item.label}
            aria-label={item.label}
            aria-current={item === current ? "page" : undefined}
            aria-disabled={pending || undefined}
            onClick={holdIfPending}
          >
            <item.icon size={19} />
            <span className="nav-label">{item.label}</span>
          </Link>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <div className="clinical-note">
          <ShieldCheck size={19} />
          <p>
            Apoio à avaliação.
            <br />
            <strong>Decisão profissional.</strong>
          </p>
        </div>
        <Button
          className="theme-toggle"
          aria-label={themeLabel}
          title={themeLabel}
          onClick={toggle}
        >
          {dark ? <Sun size={18} /> : <Moon size={18} />}
          <span className="nav-label">{themeLabel}</span>
        </Button>
        <Button
          className="theme-toggle"
          aria-label="Alto contraste"
          aria-pressed={contrast.high}
          title={`Alto contraste: ${contrast.high ? "ligado" : "desligado"}`}
          onClick={contrast.toggle}
        >
          <Contrast size={18} />
          <span className="nav-label">Alto contraste</span>
          {contrast.high && (
            <Check size={16} className="nav-label" aria-hidden />
          )}
        </Button>
        {user.clinics.length > 1 && (
          <Button
            className="theme-toggle"
            aria-label="Trocar de clínica"
            title={`Clínica em uso: ${user.clinic_name}`}
            onClick={onSwitchClinic}
          >
            <ArrowLeftRight size={18} />
            <span className="nav-label">Trocar de clínica</span>
          </Button>
        )}
        <div className="user-block">
          <span className="avatar">{user.name.slice(0, 2).toUpperCase()}</span>
          <div>
            <strong>{user.name}</strong>
            <small>
              {user.role === "admin" ? "Administrador" : "Fisioterapeuta"}
            </small>
          </div>
          <Button variant="icon" aria-label="Sair" onClick={onLogout}>
            <LogOut size={17} />
          </Button>
        </div>
      </div>
    </aside>
  );
}
