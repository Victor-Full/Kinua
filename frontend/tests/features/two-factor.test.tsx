// @vitest-environment happy-dom
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { kinua } from "@/engines/api/endpoints";
import * as download from "@/engines/media/download";
import { notifyAccessDenied } from "@/engines/session/access";
import UserAccess from "@/features/access/UserAccess";
import TwoFactor from "@/features/account/TwoFactor";
import SessionGate from "@/features/session/SessionGate";
import { button, click, member, renderScreen, type, user } from "./setup";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

const setup = {
  secret: "ABCDEFGH",
  uri: "otpauth://totp/KINUA:ana?secret=ABCDEFGH",
  qr: { size: 21, path: "M0 0h1v1h-1z" },
};
const codes = { recovery_codes: ["aaaa-bbbb-cccc", "dddd-eeee-ffff"] };
const APP = "Código do aplicativo";
const RESERVE = "Código de reserva";
const send = (label: string) =>
  fireEvent.submit(screen.getByLabelText(label).closest("form")!);

describe("depois da senha", () => {
  const me = vi.fn<typeof kinua.me>();
  const waiting = (code: string) => {
    me.mockImplementation(async () => {
      await Promise.resolve();
      notifyAccessDenied({ code });
      throw new Error("Falta a segunda etapa.");
    });
    renderScreen(<SessionGate>telas da clínica</SessionGate>);
  };
  beforeEach(() => void vi.spyOn(kinua, "me").mockImplementation(me));

  it("pede o código do aplicativo ou um de reserva antes de abrir as telas", async () => {
    const verify = vi
      .spyOn(kinua, "verifyCode")
      .mockRejectedValueOnce(new Error("Código errado."))
      .mockResolvedValue({});
    waiting("two_factor_code");
    await screen.findByLabelText(APP);
    type(APP, "000000");
    send(APP);
    await screen.findByText("Código errado.");
    expect(screen.queryByText("telas da clínica")).toBeNull();

    click("Estou sem o celular");
    type(RESERVE, "aaaa-bbbb-cccc");
    me.mockResolvedValue(user);
    send(RESERVE);
    await screen.findByText("telas da clínica");
    expect(verify).toHaveBeenLastCalledWith("aaaa-bbbb-cccc");
  });

  it("na primeira vez, liga no celular e mostra os códigos antes de entrar", async () => {
    const start = vi.spyOn(kinua, "setupTwoFactor").mockResolvedValue(setup);
    const enable = vi
      .spyOn(kinua, "enableTwoFactor")
      .mockRejectedValueOnce(new Error("Confira a hora."))
      .mockResolvedValue(codes);
    const save = vi.spyOn(download, "saveBlob").mockReturnValue();
    waiting("two_factor_setup");
    fireEvent.click(await screen.findByText("Já tenho o aplicativo"));
    await screen.findByRole("img", { name: /QR code/ });
    expect(start).toHaveBeenCalledWith("");
    expect(screen.getByText(setup.secret)).toBeTruthy();
    type(APP, "123456");
    send(APP);
    await screen.findByText("Confira a hora.");
    me.mockResolvedValue(user);
    send(APP);
    await screen.findByText("aaaa-bbbb-cccc");
    expect(enable).toHaveBeenLastCalledWith("123456");
    expect(screen.queryByText("telas da clínica")).toBeNull();
    click("Baixar códigos");
    expect(await save.mock.calls[0][0].text()).toContain("dddd-eeee-ffff");
    click("Já guardei");
    await screen.findByText("telas da clínica");
  });

  it("quem demora volta ao login, e quem desiste sai", async () => {
    vi.spyOn(kinua, "logout").mockResolvedValue({});
    waiting("two_factor_code");
    await screen.findByLabelText(APP);
    act(() => notifyAccessDenied({ code: "session_expired" }));
    expect(screen.getByLabelText("Senha")).toBeTruthy();
    act(() => notifyAccessDenied({ code: "two_factor_code" }));
    click("Voltar ao login");
    await screen.findByLabelText("Senha");
  });
});

describe("em Configurações", () => {
  it("troca de celular e gera códigos, sempre com o código atual", async () => {
    vi.spyOn(kinua, "twoFactor").mockResolvedValue({
      enabled: true,
      recovery_codes_left: 3,
    });
    const start = vi
      .spyOn(kinua, "setupTwoFactor")
      .mockRejectedValueOnce(new Error("Código errado."))
      .mockResolvedValue(setup);
    vi.spyOn(kinua, "enableTwoFactor").mockResolvedValue(codes);
    const renew = vi.spyOn(kinua, "newRecoveryCodes").mockResolvedValue(codes);
    renderScreen(<TwoFactor />);
    await screen.findByText("3");
    type(APP, "111111");
    click("Trocar de celular");
    await screen.findByText("Código errado.");
    click("Trocar de celular");
    await screen.findByRole("img", { name: /QR code/ });
    expect(start).toHaveBeenLastCalledWith("111111");
    type(APP, "222222");
    send(APP);
    await screen.findByText("aaaa-bbbb-cccc");
    click("Já guardei");
    await screen.findByText(/^Verificação em dia/);

    type(APP, "333333");
    click("Gerar códigos de reserva");
    await screen.findByText("dddd-eeee-ffff");
    expect(renew).toHaveBeenCalledWith("333333");
  });
});

describe("celular perdido", () => {
  it("só a plataforma libera, depois de confirmar a identidade", async () => {
    vi.spyOn(kinua, "members").mockResolvedValue([
      { ...member, two_factor: true },
    ]);
    const release = vi.spyOn(kinua, "releaseTwoFactor").mockResolvedValue({});
    const name = "Liberar celular perdido de " + member.email;
    const clinic = renderScreen(<UserAccess />);
    await screen.findByText("Bia");
    expect(screen.queryByRole("button", { name })).toBeNull();
    clinic.unmount();

    renderScreen(<UserAccess platform />);
    await screen.findByText("Bia");
    click(name);
    await screen.findByText(/^Confirme antes, por telefone/);
    click("Cancelar");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(release).not.toHaveBeenCalled();
    await waitFor(() => expect(button(name).disabled).toBe(false));
    click(name);
    await screen.findByRole("alertdialog");
    click("Liberar");
    await screen.findByText(/^Liberado\./);
    expect(release).toHaveBeenCalledWith("m1");
  });
});
