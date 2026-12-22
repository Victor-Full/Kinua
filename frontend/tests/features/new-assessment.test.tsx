// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { kinua } from "@/engines/api/endpoints";
import type { Assessment } from "@/engines/api/types";
import NewAssessment from "@/features/assessments/NewAssessment";
import { patient, renderScreen } from "./setup";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const choose = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  router.push.mockClear();
  router.replace.mockClear();
});

it("sem pacientes, leva ao cadastro", async () => {
  vi.spyOn(kinua, "searchPatients").mockResolvedValue({ items: [], total: 0 });
  renderScreen(<NewAssessment />);
  fireEvent.click(await screen.findByText("Cadastrar paciente"));
  expect(router.push).toHaveBeenCalledWith("/pacientes/novo");
});

it.each([
  ["photo", undefined, undefined, "static", "bilateral"],
  ["video", "bilateral_squat", undefined, "bilateral_squat", "bilateral"],
  ["video", "single_leg_squat", "left", "single_leg_squat", "left"],
])(
  "modo %s com %s cria a avaliação certa",
  async (mode, movement, side, protocol, expectedSide) => {
    vi.spyOn(kinua, "searchPatients").mockResolvedValue({
      items: [patient],
      total: 1,
    });
    const create = vi
      .spyOn(kinua, "createAssessment")
      .mockResolvedValue({ id: "a1" } as Assessment);
    renderScreen(<NewAssessment />);
    await screen.findByLabelText("Paciente");
    choose("Modo", mode);
    if (movement) choose("Protocolo", movement);
    if (side) choose("Lado avaliado", side);
    fireEvent.submit(screen.getByLabelText("Paciente").closest("form")!);
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/avaliacoes/a1"),
    );
    expect(create.mock.calls[0][0]).toMatchObject({
      patient_id: "p1",
      mode,
      protocol,
      side: expectedSide,
    });
  },
);
