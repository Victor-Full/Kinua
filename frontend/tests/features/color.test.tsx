// @vitest-environment happy-dom
import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Access, Analysis, Finding } from "@/engines/api/types";
import AccessBadge from "@/features/access/AccessBadge";
import BodyMap from "@/features/assessments/results/BodyMap";
import MotionChart, {
  LineSample,
} from "@/features/assessments/results/MotionChart";
import {
  Badge,
  ErrorMessage,
  SuccessMessage,
  Warning,
} from "@/shared/ui/feedback";
import { renderScreen } from "./setup";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

/** O desenho do ícone, que precisa mudar junto com a cor. */
const icon = (text: string) =>
  screen.getByText(text).querySelector("svg")?.innerHTML;

describe("nenhuma informação só pela cor", () => {
  it("erro, aviso e confirmação têm ícones diferentes", () => {
    renderScreen(
      <>
        <ErrorMessage message="Erro" />
        <Warning>Aviso</Warning>
        <SuccessMessage message="Pronto" />
      </>,
    );
    const icons = ["Erro", "Aviso", "Pronto"].map(icon);
    expect(icons.every(Boolean)).toBe(true);
    expect(new Set(icons).size).toBe(3);
  });

  it("selos positivos e bloqueados têm ícones diferentes", () => {
    const access = { allowed: true, code: "active", days_remaining: null };
    renderScreen(
      <>
        <Badge>Neutro</Badge>
        <Badge tone="positive">Concluída</Badge>
        <AccessBadge access={access as Access} />
        <AccessBadge
          access={{ ...access, allowed: false, code: "suspended" } as Access}
        />
      </>,
    );
    expect(icon("Neutro")).toBeUndefined();
    expect(icon("Concluída")).toBeTruthy();
    expect(icon("ATIVO")).toBeTruthy();
    expect(icon("SUSPENSO")).not.toBe(icon("ATIVO"));
  });

  it("no gráfico, o lado oposto é tracejado, igual na legenda", () => {
    const frames = [0, 100].map((timestamp_ms) => ({
      timestamp_ms,
    })) as Analysis["frames"];
    const { container } = renderScreen(
      <>
        <MotionChart
          frames={frames}
          selected={0}
          primary={[1, 2]}
          secondary={[2, 3]}
          onSeek={() => {}}
        />
        <LineSample />
        <LineSample opposite />
      </>,
    );
    const dash = (selector: string) =>
      [...container.querySelectorAll(selector)].map((line) =>
        line.getAttribute("stroke-dasharray"),
      );
    expect(dash(".motion-chart path")).toEqual([null, "9 6"]);
    expect(dash("svg:not(.motion-chart) line")).toEqual([null, "9 6"]);
  });

  it("no mapa do corpo, a região escolhida ganha um anel", () => {
    const findings = [{ region: "knee" }] as Finding[];
    const { container } = renderScreen(
      <BodyMap findings={findings} selected="knee" onSelect={() => {}} />,
    );
    // Cabeça desenhada, 6 regiões e o anel.
    expect(container.querySelectorAll("circle")).toHaveLength(8);
    expect(
      screen.getByRole("button", { name: /Joelhos/, pressed: true }),
    ).toBeTruthy();
  });
});
