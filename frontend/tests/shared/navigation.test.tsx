// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook } from "@testing-library/react";
import { currentItem } from "@/features/shell/navigation";
import { patientFrom } from "@/shared/patientQuery";
import {
  UnsavedChangesProvider,
  useLeaveForm,
  useNavigate,
  useUnsavedChanges,
  useUnsavedGuard,
} from "@/shared/providers/UnsavedChanges";
import { homeFor, routes } from "@/shared/routes";

const { push, replace } = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace }) }));

beforeEach(() => {
  push.mockClear();
  replace.mockClear();
  window.history.replaceState(null, "", "/");
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("routes", () => {
  it("leva o paciente no endereço só quando há um escolhido", () => {
    expect(routes.newAssessment()).toBe("/avaliacoes/nova");
    expect(routes.protocols("a b")).toBe("/protocolos?paciente=a%20b");
    expect(routes.rom("1")).toBe("/rom?paciente=1");
  });
  it("não deixa um id sair da própria rota", () => {
    expect(routes.patient("../x")).toBe("/pacientes/..%2Fx");
    expect(routes.editPatient("1")).toBe("/pacientes/1/editar");
    expect(routes.assessment("a?b")).toBe("/avaliacoes/a%3Fb");
  });
});

describe("patientFrom", () => {
  it.each([
    [{ paciente: "1" }, "1"],
    [{ paciente: "" }, undefined],
    [{ paciente: ["1", "2"] }, undefined],
    [{}, undefined],
  ])("%o", async (query, expected) => {
    expect(await patientFrom(Promise.resolve(query))).toBe(expected);
  });
});

describe("currentItem", () => {
  it.each([
    ["/", "Início"],
    ["/pacientes/1/editar", "Pacientes"],
    ["/avaliacoes", "Avaliações"],
    ["/avaliacoes/1", "Análise"],
    ["/rom", "ROM"],
    ["/romance", undefined],
  ])("%s", (path, label) => {
    expect(currentItem(path)?.label).toBe(label);
  });
});

describe("alterações não salvas", () => {
  const useScreen = ({
    first,
    second,
  }: {
    first: boolean;
    second: boolean;
  }) => {
    useUnsavedGuard(first);
    useUnsavedGuard(second);
    return {
      ...useUnsavedChanges(),
      navigate: useNavigate(),
      leave: useLeaveForm(),
    };
  };
  const clean = { first: false, second: false };
  const dirty = { first: true, second: false };
  const render = () =>
    renderHook(useScreen, {
      wrapper: UnsavedChangesProvider,
      initialProps: clean,
    });
  const closeTab = () => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it("segura a navegação e o fechamento da aba até tudo ser salvo", () => {
    const { result, rerender } = render();
    expect(closeTab()).toBe(false);
    rerender({ first: true, second: true });
    result.current.navigate("/rom");
    rerender({ first: false, second: true });
    result.current.navigate("/rom");
    expect(push).not.toHaveBeenCalled();
    expect(closeTab()).toBe(true);
    rerender(clean);
    result.current.navigate("/rom");
    expect(push).toHaveBeenCalledWith("/rom");
    expect(closeTab()).toBe(false);
  });

  it("segura o voltar sem empilhar endereços repetidos", () => {
    const { rerender } = render();
    const pushState = vi.spyOn(window.history, "pushState");
    rerender(dirty);
    rerender(clean);
    rerender(dirty);
    expect(pushState).toHaveBeenCalledTimes(1);
    // O voltar do navegador tira a marca do histórico.
    window.history.replaceState(null, "", "/");
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(pushState).toHaveBeenCalledTimes(2);
    rerender(clean);
    window.history.replaceState(null, "", "/");
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(pushState).toHaveBeenCalledTimes(2);
  });

  it("sair do formulário tira o endereço repetido antes de trocar de tela", () => {
    const { result, rerender } = render();
    result.current.leave("/a");
    expect(replace).toHaveBeenCalledWith("/a");

    rerender(dirty);
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {
      window.history.replaceState(null, "", "/");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    const pushState = vi.spyOn(window.history, "pushState");
    result.current.leave("/b");
    expect(back).toHaveBeenCalledTimes(1);
    expect(pushState).not.toHaveBeenCalled();
    expect(replace).toHaveBeenLastCalledWith("/b");
  });

  it("avisa quando falta o provedor", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderHook(() => useUnsavedChanges())).toThrow("ausente");
  });
});

it("cada perfil começa na própria área", () => {
  expect(homeFor({ role: "platform_admin" })).toBe("/plataforma");
  expect(homeFor({ role: "professional" })).toBe("/");
});
