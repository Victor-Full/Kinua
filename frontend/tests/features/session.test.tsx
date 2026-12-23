// @vitest-environment happy-dom
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { kinua } from "@/engines/api/endpoints";
import { ApiError } from "@/engines/http/errors";
import { notifyAccessDenied } from "@/engines/session/access";
import AccessBlocked from "@/features/session/AccessBlocked";
import SessionGate, { useSession } from "@/features/session/SessionGate";
import { renderScreen, user } from "./setup";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

function Screen() {
  const session = useSession();
  return <button onClick={session.logout}>Sair de {session.user.name}</button>;
}
const gate = () => (
  <SessionGate>
    <Screen />
  </SessionGate>
);
const signIn = () => {
  fireEvent.change(screen.getByLabelText("E-mail"), {
    target: { value: "ana@qa.local" },
  });
  fireEvent.change(screen.getByLabelText("Senha"), {
    target: { value: "senha-de-teste" },
  });
  fireEvent.submit(screen.getByLabelText("Senha").closest("form")!);
};

beforeEach(() => router.replace.mockClear());

describe("SessionGate", () => {
  it("pede login, mostra a recusa e abre a tela quando a senha está certa", async () => {
    const me = vi
      .spyOn(kinua, "me")
      .mockRejectedValue(new ApiError("Sessão expirada.", 401));
    const login = vi
      .spyOn(kinua, "login")
      .mockRejectedValueOnce(new ApiError("E-mail ou senha inválidos.", 401))
      .mockResolvedValue(undefined as never);
    renderScreen(gate());
    await screen.findByLabelText("Senha");
    signIn();
    expect(await screen.findByText("E-mail ou senha inválidos.")).toBeTruthy();
    expect(screen.queryByText("Sair de Ana")).toBeNull();

    me.mockResolvedValue(user);
    signIn();
    expect(await screen.findByText("Sair de Ana")).toBeTruthy();
    expect(login).toHaveBeenLastCalledWith({
      email: "ana@qa.local",
      password: "senha-de-teste",
    });
  });

  it("sair volta ao login e limpa o endereço", async () => {
    vi.spyOn(kinua, "me").mockResolvedValue(user);
    vi.spyOn(kinua, "logout").mockResolvedValue(undefined as never);
    renderScreen(gate());
    fireEvent.click(await screen.findByText("Sair de Ana"));
    expect(await screen.findByLabelText("Senha")).toBeTruthy();
    expect(router.replace).toHaveBeenCalledWith("/");
  });

  it("sessão expirada pede login; acesso bloqueado explica o motivo", async () => {
    vi.spyOn(kinua, "me").mockResolvedValue(user);
    renderScreen(gate());
    await screen.findByText("Sair de Ana");
    act(() => notifyAccessDenied({ code: "subscription_expired" }));
    expect(screen.getByText("Seu acesso ao KINUA expirou")).toBeTruthy();
    fireEvent.click(screen.getByText("Voltar ao login"));
    expect(screen.getByLabelText("Senha")).toBeTruthy();
    act(() => notifyAccessDenied({ code: "session_expired" }));
    await waitFor(() => expect(screen.getByLabelText("Senha")).toBeTruthy());
  });
});

describe("AccessBlocked", () => {
  it.each([
    ["user_access_expired", "Seu acesso ao KINUA expirou"],
    ["subscription_expired", "Seu acesso ao KINUA expirou"],
    ["subscription_cancelled", "Seu acesso ao KINUA foi cancelado"],
    ["access_not_started", "Seu acesso ainda não iniciou"],
    ["clinic_suspended", "Seu acesso está temporariamente suspenso."],
  ])("%s", (code, title) => {
    renderScreen(<AccessBlocked status={{ code }} onBack={() => {}} />);
    expect(screen.getByRole("heading").textContent).toBe(title);
  });

  it("quem trabalha em duas clínicas escolhe antes de ver qualquer tela", async () => {
    const clinics = [
      { id: "c1", name: "Clínica Um", role: "admin", invite: false },
      { id: "c2", name: "Clínica Dois", role: "physiotherapist", invite: true },
    ];
    const waiting = {
      ...user,
      role: null,
      clinic_id: null,
      clinic_name: null,
      clinics,
    };
    const me = vi.spyOn(kinua, "me").mockResolvedValue(waiting);
    const choose = vi
      .spyOn(kinua, "chooseClinic")
      .mockResolvedValue(undefined as never);
    const answer = vi
      .spyOn(kinua, "answerInvite")
      .mockResolvedValue(undefined as never);
    renderScreen(gate());
    fireEvent.click(
      await screen.findByLabelText("Aceitar convite de Clínica Dois"),
    );
    await waitFor(() => expect(answer).toHaveBeenCalledWith("c2", true));
    expect(screen.queryByText("Sair de Ana")).toBeNull();

    me.mockResolvedValue({ ...user, clinics });
    fireEvent.click(await screen.findByRole("button", { name: "Clínica Um" }));
    expect(await screen.findByText("Sair de Ana")).toBeTruthy();
    expect(choose).toHaveBeenCalledWith("c1");
  });
});
