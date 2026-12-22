// @vitest-environment happy-dom
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { kinua } from "@/engines/api/endpoints";
import UserAccess from "@/features/access/UserAccess";
import ClinicsAdmin from "@/features/platform/ClinicsAdmin";
import { clinic, member, renderScreen } from "./setup";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
const send = (label: string) =>
  fireEvent.submit(screen.getByLabelText(label).closest("form")!);

describe("usuários e acessos", () => {
  beforeEach(() => {
    vi.spyOn(kinua, "members").mockResolvedValue([member]);
  });

  it("cadastra na própria clínica sem enviar clínica escolhida", async () => {
    const create = vi.spyOn(kinua, "createMember").mockResolvedValue(member);
    renderScreen(<UserAccess />);
    await screen.findByText("Bia");
    type("Nome", "Bia");
    type("E-mail", "bia@qa.local");
    type("Senha inicial", "senha-de-teste-longa");
    send("Senha inicial");
    await screen.findByText("Acesso salvo.");
    expect(create).toHaveBeenCalledWith("clinic", {
      name: "Bia",
      email: "bia@qa.local",
      password: "senha-de-teste-longa",
      role: "physiotherapist",
      is_active: true,
      access_starts_at: null,
      access_expires_at: null,
    });
    // A senha não fica na tela depois de salva.
    expect(screen.getByLabelText<HTMLInputElement>("Senha inicial").value).toBe(
      "",
    );
  });

  it("só suspende depois de confirmar", async () => {
    const update = vi.spyOn(kinua, "updateMember").mockResolvedValue(member);
    renderScreen(<UserAccess />);
    const row = (await screen.findByText("Bia")).closest("tr")!;
    fireEvent.click(within(row).getByRole("button"));
    type("Estado", "false");
    type("Motivo da suspensão", "Férias");
    send("Motivo da suspensão");
    await screen.findByRole("alertdialog");
    click("Cancelar");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(update).not.toHaveBeenCalled();
    send("Motivo da suspensão");
    await screen.findByRole("alertdialog");
    click("Suspender usuário");
    await screen.findByText("Acesso salvo.");
    expect(update).toHaveBeenCalledWith(
      "clinic",
      "m1",
      expect.objectContaining({
        is_active: false,
        suspension_reason: "Férias",
      }),
    );
  });
});

describe("clínicas", () => {
  beforeEach(() => {
    vi.spyOn(kinua, "clinics").mockResolvedValue([clinic]);
  });

  it("cadastra e limpa o formulário para não repetir a clínica", async () => {
    const create = vi.spyOn(kinua, "createClinic").mockResolvedValue(clinic);
    renderScreen(<ClinicsAdmin />);
    await screen.findByText("Clínica QA");
    type("Nome da clínica", "Clínica Nova");
    type("Limite de usuários ativos", "5");
    send("Nome da clínica");
    await screen.findByText("Alteração salva.");
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Clínica Nova",
        max_users: 5,
        is_active: true,
      }),
    );
    await waitFor(() =>
      expect(
        screen.getByLabelText<HTMLInputElement>("Nome da clínica").value,
      ).toBe(""),
    );
  });

  it("suspender pede confirmação e desativa a clínica", async () => {
    const update = vi.spyOn(kinua, "updateClinic").mockResolvedValue(clinic);
    renderScreen(<ClinicsAdmin />);
    await screen.findByText("Clínica QA");
    click("Gerenciar clínica");
    type("Status da assinatura", "suspended");
    send("Nome da clínica");
    await screen.findByRole("alertdialog");
    expect(update).not.toHaveBeenCalled();
    click("Suspender clínica");
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(
        "c1",
        expect.objectContaining({
          subscription_status: "suspended",
          is_active: false,
        }),
      ),
    );
  });

  it("filtra por nome e por ambiente", async () => {
    renderScreen(<ClinicsAdmin />);
    await screen.findByText("Clínica QA");
    type("Buscar clínica", "outra");
    expect(screen.queryByText("Clínica QA")).toBeNull();
    type("Buscar clínica", "qa");
    expect(screen.getByText("Clínica QA")).toBeTruthy();
    type("Tipo de ambiente", "demo");
    expect(screen.queryByText("Clínica QA")).toBeNull();
  });
});
