// @vitest-environment happy-dom
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { kinua } from "@/engines/api/endpoints";
import type { Patient, User } from "@/engines/api/types";
import { ApiError } from "@/engines/http/errors";
import DashboardView from "@/features/dashboard/DashboardView";
import PatientChooser from "@/features/patients/PatientChooser";
import PatientDetail from "@/features/patients/PatientDetail";
import PatientEditor from "@/features/patients/PatientEditor";
import PatientList from "@/features/patients/PatientList";
import AccessArea from "@/features/session/AccessArea";
import SessionGate from "@/features/session/SessionGate";
import SettingsView from "@/features/settings/SettingsView";
import ClinicShell from "@/features/shell/ClinicShell";
import { assessment } from "./fixtures";
import {
  button,
  click,
  member,
  patient,
  renderScreen,
  type,
  user,
} from "./setup";

const nav = vi.hoisted(() => ({
  path: "/",
  push: vi.fn(),
  replace: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => nav,
  usePathname: () => nav.path,
}));

const people = (count: number): Patient[] =>
  Array.from({ length: count }, (_, i) => ({
    ...patient,
    id: "p" + i,
    name: "Paciente " + i,
  }));

beforeEach(() => {
  nav.path = "/";
  nav.push.mockClear();
  nav.replace.mockClear();
  window.scrollTo = vi.fn();
  vi.spyOn(kinua, "searchPatients").mockResolvedValue({
    items: [patient],
    total: 1,
  });
});

/** Tela com sessão aberta, dentro do menu da clínica. */
function openClinic(screenToShow: React.ReactNode, as: User = user) {
  vi.spyOn(kinua, "me").mockResolvedValue(as);
  return renderScreen(
    <SessionGate>
      <ClinicShell>{screenToShow}</ClinicShell>
    </SessionGate>,
  );
}

describe("menu e topo", () => {
  it("marca a tela atual e leva a busca do topo para a lista", async () => {
    nav.path = "/avaliacoes/nova";
    openClinic(<p>Conteúdo</p>);
    const menu = await screen.findByRole("navigation", {
      name: "Navegação principal",
    });
    expect(menu.querySelectorAll("[aria-current=page]")).toHaveLength(1);
    type("Busca rápida de pacientes", "Ana");
    expect(nav.push).toHaveBeenCalledWith("/pacientes");
    click("Recolher navegação");
    expect(document.querySelector(".sidebar-collapsed")).toBeTruthy();
    click("Expandir navegação");
    click(/^Tema/);
    click(/abrir configurações da conta$/);
    expect(nav.push).toHaveBeenLastCalledWith("/configuracoes");
  });

  it("com alteração pendente, avisa, segura o menu e não sai", async () => {
    const logout = vi.spyOn(kinua, "logout").mockResolvedValue(undefined);
    openClinic(<PatientEditor />);
    fireEvent.change(await screen.findByLabelText("Nome completo"), {
      target: { value: "Ana" },
    });
    await screen.findByText(/Existem alterações não salvas/);
    const link = screen.getByRole("link", { name: "Pacientes" });
    expect(link.getAttribute("aria-disabled")).toBe("true");
    expect(fireEvent.click(link)).toBe(false);
    click("Sair");
    expect(logout).not.toHaveBeenCalled();
  });

  it("demonstração fica identificada em todas as telas", async () => {
    openClinic(<p>Conteúdo</p>, { ...user, is_demo: true });
    await screen.findByText(/AMBIENTE DE DEMONSTRAÇÃO/);
  });

  it("abrir a primeira tela não rouba o foco", async () => {
    openClinic(<p>Um</p>);
    await screen.findByText("Um");
    expect(document.activeElement?.id).not.toBe("main-content");
  });

  it.each([
    ["admin", "platform" as const, "/"],
    ["platform_admin", "clinic" as const, "/plataforma"],
  ])("%s não abre a área %s", async (role, area, home) => {
    vi.spyOn(kinua, "me").mockResolvedValue({ ...user, role });
    renderScreen(
      <SessionGate>
        <AccessArea area={area}>Área restrita</AccessArea>
      </SessionGate>,
    );
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith(home));
    expect(screen.queryByText("Área restrita")).toBeNull();
  });
});

describe("início", () => {
  it("mostra os números, abre avaliação e paciente", async () => {
    vi.spyOn(kinua, "dashboard").mockResolvedValue({
      patients: 12,
      assessments: 34,
      pending: 5,
      last_30_days: 7,
      recent: [{ ...assessment, patient_name: "Paciente QA" }],
    });
    openClinic(<DashboardView />);
    await screen.findByText("34");
    // O nome do botão diz de quem é, em vez do código da avaliação.
    click("Abrir avaliação de Paciente QA, 01/12/2026");
    expect(nav.push).toHaveBeenLastCalledWith("/avaliacoes/a1");
    click(/Ver prontuário e histórico/);
    expect(nav.push).toHaveBeenLastCalledWith("/pacientes/p1");
  });

  it("se uma das leituras falhar, tentar de novo recupera a tela", async () => {
    const dashboard = vi
      .spyOn(kinua, "dashboard")
      .mockRejectedValueOnce(new ApiError("Fora do ar.", 500));
    dashboard.mockResolvedValue({
      patients: 0,
      assessments: 0,
      pending: 0,
      last_30_days: 0,
      recent: [],
    });
    openClinic(<DashboardView />);
    await screen.findByText("Fora do ar.");
    click("Tentar de novo");
    await screen.findByText("Pacientes cadastrados");
  });
});

describe("pacientes", () => {
  it("lista em páginas e procura no servidor", async () => {
    const search = vi
      .mocked(kinua.searchPatients)
      .mockResolvedValue({ items: people(50), total: 60 });
    openClinic(<PatientList />);
    await screen.findByText("Paciente 0");
    click("Próximos");
    await waitFor(() =>
      expect(search).toHaveBeenLastCalledWith(
        expect.objectContaining({ q: "", offset: 50, limit: 50 }),
      ),
    );
    search.mockResolvedValue({ items: [], total: 0 });
    type("Buscar paciente", "Zé");
    await screen.findByText("Nenhum resultado");
    // Busca nova começa da primeira página.
    expect(search).toHaveBeenLastCalledWith(
      expect.objectContaining({ q: "Zé", offset: 0, limit: 50 }),
    );
  });

  it("escolha para relatórios só mostra a busca quando precisa", async () => {
    renderScreen(<PatientChooser title="Relatórios" heading="Paciente" />);
    fireEvent.click(await screen.findByText("Paciente QA"));
    expect(nav.push).toHaveBeenCalledWith("/pacientes/p1");
    expect(screen.queryByLabelText("Buscar paciente")).toBeNull();
  });

  it("prontuário leva o paciente para cada tipo de avaliação", async () => {
    vi.spyOn(kinua, "patient").mockResolvedValue(patient);
    vi.spyOn(kinua, "patientAssessments").mockResolvedValue([assessment]);
    vi.spyOn(kinua, "patientROM").mockResolvedValue([]);
    vi.spyOn(kinua, "romMovements").mockResolvedValue([]);
    openClinic(<PatientDetail id="p1" />);
    await screen.findByText("Nascimento: 02/01/1990");
    for (const [name, path] of [
      ["Avaliar paciente", "/avaliacoes/nova?paciente=p1"],
      ["Iniciar protocolo", "/protocolos?paciente=p1"],
      ["Medir ROM", "/rom?paciente=p1"],
      ["Editar paciente", "/pacientes/p1/editar"],
      ["Todos os pacientes", "/pacientes"],
    ]) {
      click(name);
      expect(nav.push).toHaveBeenLastCalledWith(path);
    }
    expect(await screen.findByText("Postural")).toBeTruthy();
  });

  it("arquivar pede confirmação, tira as ações e permite voltar", async () => {
    const read = vi.spyOn(kinua, "patient").mockResolvedValue(patient);
    vi.spyOn(kinua, "patientAssessments").mockResolvedValue([]);
    vi.spyOn(kinua, "patientROM").mockResolvedValue([]);
    vi.spyOn(kinua, "romMovements").mockResolvedValue([]);
    const archived = { ...patient, archived_at: "2026-12-23T12:00:00Z" };
    const archive = vi
      .spyOn(kinua, "archivePatient")
      .mockImplementation(async (_, to) => {
        read.mockResolvedValue(to ? archived : patient);
        return to ? archived : patient;
      });
    openClinic(<PatientDetail id="p1" />);
    await screen.findByText("Nascimento: 02/01/1990");
    click("Arquivar paciente");
    click("Cancelar");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(archive).not.toHaveBeenCalled();

    click("Arquivar paciente");
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByText("Arquivar paciente"),
    );
    await screen.findByText(/Paciente arquivado\./);
    expect(archive).toHaveBeenLastCalledWith("p1", true);
    for (const name of ["Avaliar paciente", "Editar paciente", "Medir ROM"])
      expect(screen.queryByRole("button", { name })).toBeNull();

    click("Reativar paciente");
    await screen.findByText("Avaliar paciente");
    expect(archive).toHaveBeenLastCalledWith("p1", false);
  });

  it("só o administrador vê o botão de arquivar", async () => {
    vi.spyOn(kinua, "patient").mockResolvedValue(patient);
    vi.spyOn(kinua, "patientAssessments").mockResolvedValue([]);
    vi.spyOn(kinua, "patientROM").mockResolvedValue([]);
    vi.spyOn(kinua, "romMovements").mockResolvedValue([]);
    openClinic(<PatientDetail id="p1" />, {
      ...user,
      role: "physiotherapist",
    });
    await screen.findByText("Nascimento: 02/01/1990");
    expect(screen.queryByText("Arquivar paciente")).toBeNull();
  });

  it("a lista mostra os arquivados à parte", async () => {
    openClinic(<PatientList />);
    await screen.findByRole("cell", { name: patient.name });
    vi.mocked(kinua.searchPatients).mockResolvedValue({ items: [], total: 0 });
    click("Ver arquivados");
    await screen.findByText("Nenhum paciente arquivado");
    expect(kinua.searchPatients).toHaveBeenLastCalledWith(
      expect.objectContaining({ archived: true, offset: 0 }),
    );
    click("Voltar aos pacientes ativos");
    await screen.findByRole("cell", { name: patient.name });
  });

  it("endereço de paciente que não existe explica e oferece saída", async () => {
    vi.spyOn(kinua, "patient").mockRejectedValue(new ApiError("Não há.", 404));
    renderScreen(<PatientDetail id="x" />);
    await screen.findByText("Paciente não encontrado");
    click("Ver pacientes");
    expect(nav.push).toHaveBeenCalledWith("/pacientes");
  });
});

describe("configurações", () => {
  it("só o administrador vê usuários e auditoria", async () => {
    vi.spyOn(kinua, "devices").mockResolvedValue([]);
    vi.spyOn(kinua, "twoFactor").mockResolvedValue({
      enabled: true,
      recovery_codes_left: 3,
    });
    vi.spyOn(kinua, "members").mockResolvedValue([member]);
    const audit = vi.spyOn(kinua, "clinicAudit").mockResolvedValue([
      {
        id: "l1",
        action: "patient.create",
        actor_id: "u1",
        resource_id: "p1",
        created_at: "2026-12-01T12:00:00",
      },
    ]);
    const view = renderScreen(
      <SettingsView user={{ ...user, role: "physiotherapist" }} />,
    );
    expect(screen.queryByText("Auditoria recente")).toBeNull();
    expect(audit).not.toHaveBeenCalled();
    view.unmount();
    renderScreen(<SettingsView user={user} />);
    const table = screen.getByLabelText("Atividades da clínica");
    await within(table).findByText("p1");
    expect(button("Gerenciar")).toBeTruthy();
  });
});
