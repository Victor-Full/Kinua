// @vitest-environment happy-dom
import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { kinua } from "@/engines/api/endpoints";
import { ApiError } from "@/engines/http/errors";
import ClinicsAdmin from "@/features/platform/ClinicsAdmin";
import PlatformAudit from "@/features/platform/PlatformAudit";
import PlatformOverview from "@/features/platform/PlatformOverview";
import PlatformShell from "@/features/platform/PlatformShell";
import PlatformUsers from "@/features/platform/PlatformUsers";
import SessionGate from "@/features/session/SessionGate";
import { click, clinic, member, renderScreen, type, user } from "./setup";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => "/plataforma/clinicas",
}));

beforeEach(() => {
  vi.spyOn(kinua, "clinics").mockResolvedValue([clinic]);
});

it("moldura marca a aba atual e sai", async () => {
  vi.spyOn(kinua, "me").mockResolvedValue({ ...user, role: "platform_admin" });
  const logout = vi
    .spyOn(kinua, "logout")
    .mockRejectedValueOnce(new ApiError("Sem conexão.", 500))
    .mockResolvedValue(undefined);
  renderScreen(
    <SessionGate>
      <PlatformShell>Conteúdo</PlatformShell>
    </SessionGate>,
  );
  await screen.findByText("Conteúdo");
  expect(screen.getByRole("link", { current: "page" }).textContent).toBe(
    "Clínicas",
  );
  click("Sair");
  // Sem conexão a pessoa continua conectada, e precisa saber disso.
  await screen.findByText("Sem conexão.");
  click("Sair");
  await screen.findByLabelText("Senha");
  expect(logout).toHaveBeenCalledTimes(2);
});

it("visão geral mostra traço no que ainda não chegou", async () => {
  vi.spyOn(kinua, "platformStats").mockResolvedValue({ clinics: 9 });
  renderScreen(<PlatformOverview />);
  expect(screen.getAllByText("—")).toHaveLength(10);
  await screen.findByText("9");
  expect(screen.getAllByText("—")).toHaveLength(9);
});

it("auditoria traduz a ação e mostra o que mudou", async () => {
  vi.spyOn(kinua, "platformAudit").mockResolvedValue([
    {
      id: "l1",
      action: "platform.user_suspended",
      actor_id: "u1",
      resource_id: "m1",
      created_at: "2026-12-01T12:00:00",
      changes: { is_active: false },
    },
  ]);
  renderScreen(<PlatformAudit />);
  expect(screen.getByText("Nenhuma alteração registrada.")).toBeTruthy();
  await screen.findByText("Usuário suspenso");
  expect(screen.getByText('{"is_active":false}')).toBeTruthy();
});

it("usuários podem ser filtrados por clínica e situação", async () => {
  const members = vi.spyOn(kinua, "members").mockResolvedValue([member]);
  renderScreen(<PlatformUsers />);
  const filter = await screen.findByLabelText("Filtrar clínica");
  await within(filter).findByText("Clínica QA");
  type("Filtrar clínica", "c1");
  type("Filtrar status", "clinic_suspended");
  await waitFor(() =>
    expect(members).toHaveBeenLastCalledWith("platform", {
      q: "",
      clinic_id: "c1",
      status: "clinic_suspended",
    }),
  );
});

it("prazo da clínica: teste, prorrogação e acesso ilimitado", async () => {
  const extend = vi.spyOn(kinua, "extendClinic").mockResolvedValue(clinic);
  const update = vi.spyOn(kinua, "updateClinic").mockResolvedValue(clinic);
  renderScreen(<ClinicsAdmin />);
  await screen.findByText("Clínica QA");
  click("Gerenciar clínica");
  click("+90 dias");
  await screen.findByText("Alteração salva.");
  expect(extend).toHaveBeenLastCalledWith("c1", { days: 90 });
  click("Gerenciar clínica");
  click("Teste 7 dias");
  await waitFor(() =>
    expect(extend).toHaveBeenLastCalledWith("c1", { days: 7, trial: true }),
  );
  await screen.findByText("Alteração salva.");
  click("Gerenciar clínica");
  click("Acesso ilimitado");
  await waitFor(() =>
    expect(update).toHaveBeenCalledWith(
      "c1",
      expect.objectContaining({
        access_expires_at: null,
        plan_code: "lifetime",
      }),
    ),
  );
});
