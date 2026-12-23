"use client";
import { usePathname } from "next/navigation";
import type { User } from "@/engines/api/types";
import { formatLongDate } from "@/engines/domain/formatters";
import { usePatientSearch } from "@/features/patients/PatientSearch";
import {
  useNavigate,
  useUnsavedChanges,
} from "@/shared/providers/UnsavedChanges";
import { routes } from "@/shared/routes";
import { Button } from "@/shared/ui/Button";
import { SearchField } from "@/shared/ui/Field";
import { currentItem } from "./navigation";

export default function Topbar({ user }: { user: User }) {
  const path = usePathname();
  const navigate = useNavigate();
  const { pending } = useUnsavedChanges();
  const { search, setSearch } = usePatientSearch();
  const current = currentItem(path);
  const initials = user.name.slice(0, 2).toUpperCase();
  return (
    <header className="topbar">
      <span>
        {user.clinic_name || "Clínica"}{" "}
        <span className="breadcrumb">/ {current?.title ?? current?.label}</span>
      </span>
      <div className="header-tools">
        <SearchField
          className="header-search"
          iconSize={16}
          label="Busca rápida de pacientes"
          disabled={pending}
          placeholder="Buscar paciente…"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            if (path !== routes.patients) navigate(routes.patients);
          }}
        />
        <span className="header-date">{formatLongDate(new Date())}</span>
        <Button
          className="avatar header-profile"
          // O nome começa pelo texto visível: é o que se diz no comando de voz.
          aria-label={initials + ", abrir configurações da conta"}
          onClick={() => navigate(routes.settings)}
        >
          {initials}
        </Button>
      </div>
    </header>
  );
}
