// @vitest-environment happy-dom
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { kinua } from "@/engines/api/endpoints";
import Devices from "@/features/account/Devices";
import SessionEnding from "@/features/session/SessionEnding";
import SessionGate from "@/features/session/SessionGate";
import { KEEP_EVERY_MS } from "@/shared/hooks/useKeepSession";
import { click, renderScreen, user } from "./setup";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

afterEach(() => vi.useRealTimers());

describe("uso da sessão", () => {
  it("conta o que a pessoa faz, no máximo uma vez a cada cinco minutos", async () => {
    vi.useFakeTimers();
    const keep = vi
      .spyOn(kinua, "keepSession")
      .mockRejectedValueOnce(new Error("Sem conexão."))
      .mockResolvedValue({});
    const screenOpen = renderScreen(<SessionEnding ending={null} />);
    await act(() => vi.advanceTimersByTimeAsync(KEEP_EVERY_MS));
    expect(keep).not.toHaveBeenCalled();
    await act(async () => void fireEvent.pointerDown(window));
    // Falhou: o toque seguinte tenta de novo.
    await act(async () => void fireEvent.keyDown(window));
    fireEvent.wheel(window);
    expect(keep).toHaveBeenCalledTimes(2);
    vi.setSystemTime(Date.now() + KEEP_EVERY_MS);
    fireEvent.wheel(window);
    expect(keep).toHaveBeenCalledTimes(3);
    screenOpen.unmount();
    vi.setSystemTime(Date.now() + KEEP_EVERY_MS);
    fireEvent.wheel(window);
    expect(keep).toHaveBeenCalledTimes(3);
  });

  it("avisa antes de encerrar por falta de uso e continua com um clique", async () => {
    const me = vi.spyOn(kinua, "me").mockResolvedValue({
      ...user,
      ending: { seconds_left: 200, renewable: true },
    });
    const keep = vi
      .spyOn(kinua, "keepSession")
      .mockRejectedValueOnce(new Error("Sem conexão."))
      .mockResolvedValue({});
    renderScreen(<SessionGate>telas da clínica</SessionGate>);
    await screen.findByRole("alertdialog", { name: "Você ainda está aí?" });
    expect(screen.getByText(/Faltam cerca de 4 min/)).toBeTruthy();
    click("Continuar conectado");
    await screen.findByText("Sem conexão.");
    me.mockResolvedValue(user);
    click("Continuar conectado");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(keep).toHaveBeenCalledTimes(2);
    expect(screen.getByText("telas da clínica")).toBeTruthy();
  });

  it("no limite total só avisa, porque não há como continuar", () => {
    const keep = vi.spyOn(kinua, "keepSession");
    renderScreen(
      <SessionEnding ending={{ seconds_left: 290, renewable: false }} />,
    );
    expect(screen.getByText(/Salve o que estiver aberto/)).toBeTruthy();
    fireEvent(
      screen.getByRole("alertdialog"),
      new Event("cancel", { cancelable: true }),
    );
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(keep).not.toHaveBeenCalled();
  });
});

describe("aparelhos conectados", () => {
  const at = "2026-12-28T12:00:00+00:00";
  const device = (id: string, current = false) => ({
    id,
    device: "Chrome em " + id,
    created_at: at,
    last_seen_at: at,
    current,
  });

  it("desconecta um ou todos, menos o que está em uso", async () => {
    const list = vi
      .spyOn(kinua, "devices")
      .mockResolvedValue([
        device("Mac", true),
        device("Windows"),
        device("iPad"),
      ]);
    const one = vi
      .spyOn(kinua, "closeDevice")
      .mockRejectedValueOnce(new Error("Já não está conectado."))
      .mockResolvedValue({});
    const all = vi.spyOn(kinua, "closeOtherDevices").mockResolvedValue({});
    renderScreen(<Devices />);
    await screen.findByText("Este aparelho");
    expect(screen.queryByLabelText("Desconectar Chrome em Mac")).toBeNull();
    click("Desconectar Chrome em Windows");
    await screen.findByText("Já não está conectado.");
    click("Desconectar Chrome em Windows");
    await screen.findByText("Aparelho desconectado.");
    expect(one).toHaveBeenLastCalledWith("Windows");
    list.mockResolvedValue([device("Mac", true)]);
    click("Desconectar todos os outros");
    await screen.findByText("Os outros aparelhos foram desconectados.");
    expect(all).toHaveBeenCalled();
    expect(screen.queryByText("Desconectar todos os outros")).toBeNull();
  });
});
