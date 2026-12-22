// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { kinua } from "@/engines/api/endpoints";
import { ApiError } from "@/engines/http/errors";
import PatientForm from "@/features/patients/PatientForm";
import { patient, renderScreen } from "./setup";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = () =>
  fireEvent.submit(screen.getByLabelText("Nome completo").closest("form")!);
const status = (text: string) =>
  waitFor(() => expect(screen.getByText(text)).toBeTruthy());

function open(props: Partial<Parameters<typeof PatientForm>[0]> = {}) {
  const onSaved = vi.fn(),
    onCancel = vi.fn();
  renderScreen(
    <PatientForm onSaved={onSaved} onCancel={onCancel} {...props} />,
  );
  return { onSaved, onCancel };
}

it("cadastra com números convertidos e campos vazios como texto vazio", async () => {
  const create = vi.spyOn(kinua, "createPatient").mockResolvedValue(patient);
  const { onSaved } = open();
  type("Nome completo", "Paciente QA");
  type("Data de nascimento", "1990-01-02");
  type("Altura (cm)", "170.5");
  submit();
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(patient));
  expect(create.mock.calls[0][0]).toMatchObject({
    name: "Paciente QA",
    birth_date: "1990-01-02",
    height_cm: 170.5,
    weight_kg: null,
  });
});

it("na edição envia a versão aberta e mantém o texto se outra pessoa salvou antes", async () => {
  const update = vi
    .spyOn(kinua, "updatePatient")
    .mockRejectedValue(new ApiError("O paciente foi alterado.", 409));
  const { onSaved } = open({ patient });
  type("Nome completo", "Nome corrigido");
  submit();
  expect(await screen.findByText("O paciente foi alterado.")).toBeTruthy();
  expect(update).toHaveBeenCalledWith(
    "p1",
    expect.objectContaining({
      name: "Nome corrigido",
      expected_revision: "r1",
    }),
  );
  expect(onSaved).not.toHaveBeenCalled();
  expect(screen.getByLabelText<HTMLInputElement>("Nome completo").value).toBe(
    "Nome corrigido",
  );
  await status("pendente");
});

it("cancelar sem mexer sai direto; com alteração, pergunta antes", async () => {
  const { onCancel } = open({ patient });
  fireEvent.click(screen.getByText("Cancelar"));
  await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));

  type("Profissão", "Professora");
  await status("pendente");
  fireEvent.click(screen.getByText("Cancelar"));
  const dialog = await screen.findByRole("alertdialog");
  fireEvent.click(dialog.querySelectorAll("button")[0]);
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(onCancel).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByText("Cancelar"));
  fireEvent.click(
    await screen.findByRole("button", { name: "Descartar alterações" }),
  );
  await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(2));
});

it("na demonstração só salva depois de confirmar que os dados são fictícios", async () => {
  const create = vi.spyOn(kinua, "createPatient").mockResolvedValue(patient);
  const { onSaved } = open({ isDemo: true });
  type("Nome completo", "Fictício");
  submit();
  await screen.findByRole("alertdialog");
  expect(create).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Sim, são fictícios"));
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
});
