// @vitest-environment happy-dom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { kinua } from "@/engines/api/endpoints";
import type { Assessment, User } from "@/engines/api/types";
import { ApiError, ContractError } from "@/engines/http/errors";
import { createQueryClient, shouldRetry } from "@/shared/api/client";
import { queries, setSession, storeAssessment } from "@/shared/api/queries";
import { useApiAction, useApiMutation } from "@/shared/hooks/useApiMutation";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { useDebounced } from "@/shared/hooks/useDebounced";
import AppProviders from "@/shared/providers/AppProviders";

const user = {
  id: "u1",
  name: "Ana",
  email: "a@qa.local",
  role: "admin",
  clinic_id: "c1",
  clinic_name: "Clínica",
  clinics: [],
  ending: null,
};
let client: ReturnType<typeof createQueryClient>;
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

beforeEach(() => {
  client = createQueryClient();
});
afterEach(() => {
  cleanup();
  client.clear();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("useApiQuery", () => {
  it("entrega os dados e o estado de carregamento", async () => {
    vi.spyOn(kinua, "patientAssessments").mockResolvedValue([]);
    const { result } = renderHook(() => useApiQuery(queries.history("p1")), {
      wrapper,
    });
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.data).toEqual([]));
    expect(result.current.error).toBe("");
  });

  it("traduz o erro e permite tentar de novo", async () => {
    const read = vi
      .spyOn(kinua, "patientAssessments")
      .mockRejectedValueOnce(new ApiError("Sem permissão.", 403))
      .mockResolvedValue([]);
    const { result } = renderHook(() => useApiQuery(queries.history("p1")), {
      wrapper,
    });
    await waitFor(() => expect(result.current.error).toBe("Sem permissão."));
    expect(read).toHaveBeenCalledTimes(1);
    await act(async () => void (await result.current.reload()));
    await waitFor(() => expect(result.current.error).toBe(""));
  });

  it("só repete sozinho quando a rede falha, e uma vez", () => {
    expect(shouldRetry(0, new Error("rede"))).toBe(true);
    expect(shouldRetry(1, new Error("rede"))).toBe(false);
    expect(shouldRetry(0, new ApiError("não", 500))).toBe(false);
    expect(shouldRetry(0, new ContractError("/x", []))).toBe(false);
  });
});

describe("useApiMutation", () => {
  it("atualiza as leituras antes de avisar a tela", async () => {
    const order: string[] = [];
    vi.spyOn(kinua, "patientAssessments").mockImplementation(async () => {
      order.push("leitura");
      return [];
    });
    const { result } = renderHook(
      () => {
        useApiQuery(queries.history("p1"));
        return useApiMutation(async (n: number) => n * 2, {
          invalidates: [queries.history("p1").queryKey],
        });
      },
      { wrapper },
    );
    await waitFor(() => expect(order).toEqual(["leitura"]));
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.run(21, (n) => order.push("tela " + n));
    });
    expect(ok).toBe(true);
    expect(order).toEqual(["leitura", "leitura", "tela 42"]);
  });

  it("não lança: guarda a mensagem, e a próxima tentativa a limpa", async () => {
    const task = vi
      .fn()
      .mockRejectedValueOnce(new ApiError("Conflito.", 409))
      .mockResolvedValue(null);
    const { result } = renderHook(() => useApiAction(), { wrapper });
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.run(task);
    });
    expect(ok).toBe(false);
    expect(result.current.error).toBe("Conflito.");
    await act(async () => void (await result.current.run(task)));
    expect(result.current.error).toBe("");
  });

  it("fica ocupado até a ação terminar", async () => {
    let finish = () => {};
    const { result } = renderHook(() => useApiAction(), { wrapper });
    act(() => {
      void result.current.run(() => new Promise<void>((r) => (finish = r)));
    });
    await waitFor(() => expect(result.current.busy).toBe(true));
    await act(async () => finish());
    await waitFor(() => expect(result.current.busy).toBe(false));
  });
});

describe("paciente", () => {
  it("inexistente vira null; outra falha continua sendo erro", async () => {
    const read = vi
      .spyOn(kinua, "patient")
      .mockRejectedValue(new ApiError("Paciente não encontrado.", 404));
    expect(await client.fetchQuery(queries.patient("p1"))).toBeNull();
    read.mockRejectedValue(new ApiError("Sem permissão.", 403));
    await expect(client.fetchQuery(queries.patient("p2"))).rejects.toThrow(
      "Sem permissão.",
    );
  });

  it("salvar um paciente invalida páginas e cadastro aberto", async () => {
    client.setQueryData(queries.patientPage().queryKey, {
      items: [],
      total: 0,
    });
    client.setQueryData(queries.patient("p1").queryKey, null);
    await client.invalidateQueries(queries.patients());
    for (const query of client.getQueryCache().getAll())
      expect(query.state.isInvalidated).toBe(true);
  });
});

describe("sessão", () => {
  it("apaga os dados do usuário anterior da memória", () => {
    client.setQueryData(queries.history("p1").queryKey, []);
    client.setQueryData(queries.me().queryKey, user);
    setSession(client, null);
    expect(client.getQueryData(queries.history("p1").queryKey)).toBeUndefined();
    expect(client.getQueryData(queries.me().queryKey)).toBeNull();
  });

  it("outra pessoa conectada por outra aba também limpa a memória", async () => {
    client.setQueryData(queries.me().queryKey, user as User);
    client.setQueryData(queries.history("p1").queryKey, []);
    const me = vi.spyOn(kinua, "me").mockResolvedValue(user as User);
    await client.fetchQuery(queries.me());
    expect(client.getQueryData(queries.history("p1").queryKey)).toEqual([]);
    me.mockResolvedValue({ ...user, id: "u2" } as User);
    await client.fetchQuery(queries.me());
    expect(client.getQueryData(queries.history("p1").queryKey)).toBeUndefined();
    expect(client.getQueryData(queries.me().queryKey)?.id).toBe("u2");
  });

  it("resposta atrasada do usuário anterior não volta para a memória", async () => {
    let answer: (list: []) => void = () => {};
    vi.spyOn(kinua, "patientAssessments").mockReturnValue(
      new Promise((resolve) => (answer = resolve)),
    );
    const late = client.fetchQuery(queries.history("p1")).catch(() => {});
    setSession(client, { ...user, id: "u2" });
    answer([]);
    await late;
    expect(client.getQueryData(queries.history("p1").queryKey)).toBeUndefined();
  });

  it("confere a sessão a cada 15 s, só com alguém conectado", async () => {
    vi.useFakeTimers();
    const me = vi.spyOn(kinua, "me").mockResolvedValue(user as User);
    renderHook(() => useApiQuery(queries.me()), { wrapper });
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(me).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(me).toHaveBeenCalledTimes(2);
    act(() => setSession(client, null));
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(me).toHaveBeenCalledTimes(2);
  });
});

it("avaliação salva substitui a da memória sem nova busca", async () => {
  const read = vi.spyOn(kinua, "assessment");
  const saved = { id: "a1", notes: "novo" } as Assessment;
  storeAssessment(client, saved);
  const { result } = renderHook(() => useApiQuery(queries.assessment("a1")), {
    wrapper,
  });
  expect(result.current.data).toEqual(saved);
  expect(read).not.toHaveBeenCalled();
});

it.each([
  ["dashboard", () => queries.dashboard(), "dashboard", []],
  ["history", () => queries.history("1"), "patientAssessments", ["1"]],
  ["patientROM", () => queries.patientROM("1"), "patientROM", ["1"]],
  ["series", () => queries.analysisSeries("1"), "analysisSeries", ["1"]],
  ["jobs", () => queries.jobs("1"), "jobs", ["1"]],
  ["protocols", () => queries.protocols(), "protocols", []],
  ["pending", () => queries.pendingProtocols(), "pendingProtocols", []],
  ["movements", () => queries.romMovements(), "romMovements", []],
  ["clinicAudit", () => queries.clinicAudit(), "clinicAudit", []],
  ["clinics", () => queries.clinics(), "clinics", []],
  ["stats", () => queries.platformStats(), "platformStats", []],
  ["audit", () => queries.platformAudit(), "platformAudit", []],
] as const)("%s busca na operação certa", async (_n, options, name, args) => {
  const read = vi.spyOn(kinua, name).mockResolvedValue([] as never);
  // A lista reúne leituras de tipos diferentes.
  await client.fetchQuery(options() as ReturnType<typeof queries.jobs>);
  expect(read).toHaveBeenCalledTimes(1);
  expect(read.mock.calls[0].slice(0, args.length)).toEqual(args);
});

it("busca membros e capturas para comparar", async () => {
  const members = vi.spyOn(kinua, "members").mockResolvedValue([]);
  const filter = { q: "a", clinic_id: "", status: "" };
  await client.fetchQuery(queries.members("clinic", filter));
  expect(members).toHaveBeenCalledWith("clinic", filter);
  const one = vi
    .spyOn(kinua, "assessment")
    .mockImplementation(async (id) => ({ id }) as Assessment);
  const both = await client.fetchQuery(queries.comparisonOptions(["1", "2"]));
  expect(both.map((a) => a.id)).toEqual(["1", "2"]);
  expect(one).toHaveBeenCalledTimes(2);
});

it("useDebounced espera o usuário parar de digitar", () => {
  vi.useFakeTimers();
  const { result, rerender } = renderHook(({ q }) => useDebounced({ q }, 200), {
    initialProps: { q: "" },
  });
  rerender({ q: "a" });
  act(() => void vi.advanceTimersByTime(150));
  rerender({ q: "an" });
  act(() => void vi.advanceTimersByTime(150));
  expect(result.current.q).toBe("");
  act(() => void vi.advanceTimersByTime(50));
  expect(result.current.q).toBe("an");
});

it("AppProviders fornece o cache às telas", () => {
  const { result } = renderHook(() => useApiAction(), {
    wrapper: AppProviders,
  });
  expect(result.current.busy).toBe(false);
});
