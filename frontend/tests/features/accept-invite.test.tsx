// @vitest-environment happy-dom
import { act, fireEvent, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { kinua } from "@/engines/api/endpoints";
import AcceptInvite from "@/features/session/AcceptInvite";
import { button, check, click, renderScreen, type } from "./setup";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

const invite = { clinic: "Clínica Sul", email: "bia@qa.local", name: "Bia" };
const open = (token: string) =>
  window.history.replaceState(null, "", "/convite" + token);
const send = () =>
  fireEvent.submit(screen.getByLabelText("Nova senha").closest("form")!);

beforeEach(() => open("#codigo"));

it("cria a senha e some com o código do endereço", async () => {
  const ask = vi.spyOn(kinua, "checkInvite").mockResolvedValue(invite);
  const activate = vi
    .spyOn(kinua, "activate")
    .mockRejectedValueOnce(new Error("Esta senha já apareceu em vazamentos."))
    .mockResolvedValue({});
  renderScreen(<AcceptInvite />);
  await screen.findByRole("heading", { name: "Clínica Sul convidou você" });
  expect(ask).toHaveBeenCalledWith("codigo");
  expect(window.location.href).not.toContain("codigo");

  type("Seu nome", "Bia Silva");
  type("Nova senha", "uma-senha-qualquer");
  const field = screen.getByLabelText<HTMLInputElement>("Nova senha");
  expect(field.type).toBe("password");
  check("Mostrar senha");
  expect(field.type).toBe("text");
  send();
  await screen.findByText("Esta senha já apareceu em vazamentos.");
  type("Nova senha", "outra-senha-qualquer");
  click("Criar senha e aceitar");
  send();
  await screen.findByRole("heading", { name: "Senha criada" });
  expect(activate).toHaveBeenLastCalledWith({
    token: "codigo",
    name: "Bia Silva",
    password: "outra-senha-qualquer",
  });
  expect(screen.getByRole("link", { name: "Entrar" })).toBeTruthy();
});

it("link vencido explica o que fazer, e outro link na mesma aba funciona", async () => {
  vi.spyOn(kinua, "checkInvite")
    .mockRejectedValueOnce(new Error("Este link não vale mais."))
    .mockResolvedValue(invite);
  renderScreen(<AcceptInvite />);
  await screen.findByText("Este link não vale mais.");
  expect(screen.queryByLabelText("Nova senha")).toBeNull();

  open("#novo");
  act(() => void window.dispatchEvent(new Event("hashchange")));
  await screen.findByRole("heading", { name: "Clínica Sul convidou você" });
  expect(button("Criar senha e aceitar").disabled).toBe(false);
});

it("sem código no endereço, pede para abrir o link do e-mail", () => {
  open("");
  const ask = vi.spyOn(kinua, "checkInvite");
  renderScreen(<AcceptInvite />);
  expect(screen.getByText(/^Abra o link que chegou/)).toBeTruthy();
  expect(ask).not.toHaveBeenCalled();
});
