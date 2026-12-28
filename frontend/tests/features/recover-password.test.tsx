// @vitest-environment happy-dom
import { act, fireEvent, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { kinua } from "@/engines/api/endpoints";
import AccountSecurity from "@/features/account/AccountSecurity";
import RecoverPassword from "@/features/session/RecoverPassword";
import { renderScreen, type } from "./setup";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

const open = (token: string) =>
  window.history.replaceState(null, "", "/senha" + token);
const send = (label: string) =>
  fireEvent.submit(screen.getByLabelText(label).closest("form")!);

it("pede o link sem dizer se a conta existe", async () => {
  open("");
  const ask = vi
    .spyOn(kinua, "forgotPassword")
    .mockRejectedValueOnce(new Error("Sem conexão."))
    .mockResolvedValue({});
  renderScreen(<RecoverPassword />);
  type("E-mail", "bia@qa.local");
  send("E-mail");
  await screen.findByText("Sem conexão.");
  send("E-mail");
  await screen.findByText(/^Se este e-mail tiver uma conta/);
  expect(ask).toHaveBeenLastCalledWith("bia@qa.local");
});

it("cria a senha nova pelo link, e o vencido leva a pedir outro", async () => {
  open("#velho");
  vi.spyOn(kinua, "checkReset")
    .mockRejectedValueOnce(new Error("Este link não vale mais."))
    .mockResolvedValue({ email: "bia@qa.local" });
  const reset = vi
    .spyOn(kinua, "resetPassword")
    .mockRejectedValueOnce(new Error("Escolha outra."))
    .mockResolvedValue({});
  renderScreen(<RecoverPassword />);
  await screen.findByText("Este link não vale mais.");
  expect(screen.getByRole("button", { name: "Enviar link" })).toBeTruthy();

  open("#novo");
  act(() => void window.dispatchEvent(new Event("hashchange")));
  await screen.findByRole("heading", { name: "Crie a senha nova" });
  expect(window.location.href).not.toContain("novo");
  type("Nova senha", "uma-frase-qualquer");
  send("Nova senha");
  await screen.findByText("Escolha outra.");
  send("Nova senha");
  await screen.findByRole("heading", { name: "Senha criada" });
  expect(reset).toHaveBeenLastCalledWith({
    token: "novo",
    password: "uma-frase-qualquer",
  });
});

it("troca a senha com a atual e limpa os campos", async () => {
  const change = vi
    .spyOn(kinua, "changePassword")
    .mockRejectedValueOnce(new Error("A senha atual não confere."))
    .mockResolvedValue({});
  renderScreen(<AccountSecurity />);
  type("Senha atual", "a-de-hoje");
  type("Nova senha", "uma-frase-qualquer");
  send("Senha atual");
  await screen.findByText("A senha atual não confere.");
  send("Senha atual");
  await screen.findByText(/^Senha trocada/);
  expect(change).toHaveBeenLastCalledWith({
    current_password: "a-de-hoje",
    password: "uma-frase-qualquer",
  });
  for (const label of ["Senha atual", "Nova senha"])
    expect(screen.getByLabelText<HTMLInputElement>(label).value).toBe("");
});
