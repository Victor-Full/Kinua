// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useAutosave } from "@/shared/hooks/useAutosave";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

type Props = { value: string; enabled?: boolean };

function render(write = vi.fn(async (_value: string) => {})) {
  const hook = renderHook(
    ({ value, enabled }: Props) => useAutosave({ value, enabled, write }),
    { initialProps: { value: "" } as Props },
  );
  return { ...hook, write };
}
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

it("salva uma vez, depois que a pessoa para de digitar", async () => {
  const { result, rerender, write } = render();
  rerender({ value: "a" });
  expect(result.current.dirty).toBe(true);
  await wait(600);
  rerender({ value: "ab" });
  await wait(600);
  expect(write).not.toHaveBeenCalled();
  await wait(400);
  expect(write.mock.calls).toEqual([["ab"]]);
  expect(result.current.dirty).toBe(false);
});

it("mostra o erro, mantém pendente e limpa ao conseguir", async () => {
  const write = vi
    .fn(async (_value: string) => {})
    .mockRejectedValueOnce(new Error("Sem conexão"));
  const { result, rerender } = render(write);
  rerender({ value: "a" });
  await wait(1000);
  expect(result.current.error).not.toBe("");
  expect(result.current.dirty).toBe(true);
  let ok = false;
  await act(async () => {
    ok = await result.current.flush();
  });
  expect(ok).toBe(true);
  expect(result.current.error).toBe("");
  expect(result.current.dirty).toBe(false);
});

it("não grava quando desligado", async () => {
  const { result, rerender, write } = render();
  rerender({ value: "a", enabled: false });
  await wait(1000);
  expect(await result.current.flush()).toBe(true);
  expect(result.current.dirty).toBe(false);
  expect(write).not.toHaveBeenCalled();
});
