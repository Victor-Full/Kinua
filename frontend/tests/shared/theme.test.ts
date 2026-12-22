// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useStoredChoice } from "@/shared/hooks/useStoredChoice";
import { useContrast } from "@/shared/hooks/useContrast";
import { useTheme } from "@/shared/hooks/useTheme";

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("alterna, aplica no documento e lembra o tema", () => {
  const { result } = renderHook(() => useTheme());
  expect(document.documentElement.dataset.theme).toBe("light");
  act(() => result.current.toggle());
  expect(document.documentElement.dataset.theme).toBe("dark");
  expect(localStorage.getItem("kinua-theme")).toBe("dark");
  act(() => result.current.toggle());
  expect(result.current.dark).toBe(false);
});

it("alto contraste vale nos dois temas e é lembrado", () => {
  const theme = renderHook(() => useTheme());
  const { result } = renderHook(() => useContrast());
  expect(document.documentElement.dataset.contrast).toBe("normal");
  act(() => result.current.toggle());
  act(() => theme.result.current.toggle());
  expect(document.documentElement.dataset).toMatchObject({
    contrast: "high",
    theme: "dark",
  });
  expect(localStorage.getItem("kinua-contrast")).toBe("high");
  act(() => result.current.toggle());
  expect(document.documentElement.dataset.contrast).toBe("normal");
});

it("dois lugares da tela acompanham a mesma escolha", () => {
  const a = renderHook(() => useStoredChoice("teste-a", "x"));
  const b = renderHook(() => useStoredChoice("teste-a", "x"));
  act(() => a.result.current[1]("y"));
  expect(b.result.current[0]).toBe("y");
});

it("funciona com o armazenamento local bloqueado", () => {
  const blocked = () => {
    throw new Error("bloqueado");
  };
  vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });
  const { result } = renderHook(() => useStoredChoice("teste-b", "x"));
  expect(result.current[0]).toBe("x");
  act(() => result.current[1]("y"));
  expect(result.current[0]).toBe("y");
  vi.unstubAllGlobals();
});
