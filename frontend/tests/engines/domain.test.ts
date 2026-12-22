import { auditLabel } from "@/engines/domain/audit";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as f from "@/engines/domain/formatters";
import { toDatetimeLocal, toUtcIso } from "@/engines/domain/datetime";

const originalTimezone = process.env.TZ;
beforeAll(() => {
  process.env.TZ = "America/Sao_Paulo";
});
afterAll(() => {
  process.env.TZ = originalTimezone;
});

describe("datas", () => {
  const instant = "2026-12-21T19:05:09Z";
  it("mostra o horário local em português", () => {
    expect(f.formatDate(instant)).toBe("21/12/2026");
    expect(f.formatDateTime(instant)).toBe("21/12/2026, 16:05:09");
    expect(f.formatTime(instant)).toBe("16:05:09");
    expect(f.formatLongDate(instant)).toBe("21 de dezembro de 2026");
    expect(f.formatDayMonth(instant)).toBe("21/12");
  });
  it("não muda o dia do nascimento por causa do fuso", () => {
    expect(f.formatCalendarDate("1990-01-01")).toBe("01/01/1990");
  });
  it("recusa ou ignora datas inválidas", () => {
    expect(() => toUtcIso("ontem")).toThrow("Data inválida.");
    expect(toDatetimeLocal("ontem")).toBe("");
    expect(toDatetimeLocal(null)).toBe("");
  });
});

describe("medidas", () => {
  it("diferencia zero de valor ausente", () => {
    expect(f.formatDegrees(0)).toBe("0.0°");
    expect(f.formatDegrees(null)).toBe("—");
    expect(f.formatDegrees(undefined, "Indisponível")).toBe("Indisponível");
  });
  it("formata percentual e inteiros", () => {
    expect(f.formatPercent(0.876)).toBe("88%");
    expect(f.formatInteger(12345)).toBe("12.345");
  });
});

it("auditoria mostra a ação em português, igual na clínica e na plataforma", () => {
  expect(auditLabel("patient.created")).toBe("Paciente cadastrado");
  expect(auditLabel("clinic.user_created")).toBe("Usuário cadastrado");
  expect(auditLabel("platform.user_created")).toBe("Usuário cadastrado");
  expect(auditLabel("algo.novo")).toBe("algo.novo");
});
