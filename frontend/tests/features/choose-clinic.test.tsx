// @vitest-environment happy-dom
import { screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { kinua } from "@/engines/api/endpoints";
import type { User } from "@/engines/api/types";
import { ApiError } from "@/engines/http/errors";
import ChooseClinic from "@/features/session/ChooseClinic";
import SessionGate, { useSession } from "@/features/session/SessionGate";
import { button, click, renderScreen, user } from "./setup";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const norte = {
  id: "c2",
  name: "Clínica Norte",
  role: "physiotherapist",
  invite: false,
};
const convite = { ...norte, id: "c3", name: "Clínica Sul", invite: true };
const semClinica = (clinics: User["clinics"]): User => ({
  ...user,
  clinic_id: null,
  clinic_name: null,
  clinics,
});

function Screen() {
  const { user: person, switchClinic } = useSession();
  return <button onClick={switchClinic}>Trocar {person.clinic_name}</button>;
}

it("sem clínica escolhida, nada abre até a pessoa escolher", async () => {
  const chosen = { ...user, clinics: [...user.clinics, norte] };
  const me = vi
    .spyOn(kinua, "me")
    .mockResolvedValue(semClinica(chosen.clinics));
  const choose = vi
    .spyOn(kinua, "chooseClinic")
    .mockRejectedValueOnce(new ApiError("Acesso suspenso.", 403))
    .mockResolvedValue(undefined as never);
  renderScreen(
    <SessionGate>
      <Screen />
    </SessionGate>,
  );
  await screen.findByText("Em qual clínica você vai trabalhar?");
  expect(screen.queryByText(/^Trocar/)).toBeNull();
  expect(screen.queryByText("Voltar")).toBeNull();

  click("Clínica Norte");
  await screen.findByText("Acesso suspenso.");
  expect(screen.queryByText(/^Trocar/)).toBeNull();

  me.mockResolvedValue({
    ...chosen,
    clinic_id: "c2",
    clinic_name: "Clínica Norte",
  });
  click("Clínica Norte");
  await screen.findByText("Trocar Clínica Norte");
  expect(choose).toHaveBeenLastCalledWith("c2");

  // Trocar abre a escolha, e voltar mantém a clínica em uso.
  click("Trocar Clínica Norte");
  await screen.findByText("Em qual clínica você vai trabalhar?");
  click("Voltar");
  await screen.findByText("Trocar Clínica Norte");

  // Outra clínica recomeça na tela inicial, não na tela da anterior.
  router.replace.mockClear();
  me.mockResolvedValue(chosen);
  click("Trocar Clínica Norte");
  click("Clínica Fictícia");
  await screen.findByText("Trocar Clínica Fictícia");
  expect(router.replace).toHaveBeenCalled();
});

it("convite pode ser aceito ou recusado", async () => {
  vi.spyOn(kinua, "me").mockResolvedValue(user);
  const answer = vi
    .spyOn(kinua, "answerInvite")
    .mockResolvedValue(undefined as never);
  const onEnter = vi.fn();
  renderScreen(
    <ChooseClinic
      user={semClinica([convite, { ...convite, id: "c4", name: "Leste" }])}
      onEnter={onEnter}
      onLogout={vi.fn()}
    />,
  );
  click("Aceitar convite de Clínica Sul");
  await waitFor(() => expect(onEnter).toHaveBeenCalledWith(user));
  expect(answer).toHaveBeenLastCalledWith("c3", true);
  await waitFor(() =>
    expect(button("Recusar convite de Leste").disabled).toBe(false),
  );
  click("Recusar convite de Leste");
  await waitFor(() => expect(answer).toHaveBeenLastCalledWith("c4", false));
});

it("quem ficou sem clínica vê o aviso e consegue sair", async () => {
  const onLogout = vi.fn().mockResolvedValue(undefined);
  renderScreen(
    <ChooseClinic
      user={semClinica([])}
      onEnter={vi.fn()}
      onLogout={onLogout}
    />,
  );
  expect(screen.getByText(/Nenhuma clínica disponível/)).toBeTruthy();
  click("Sair");
  await waitFor(() => expect(onLogout).toHaveBeenCalled());
});
