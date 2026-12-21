import { describe, expect, it, vi } from "vitest";
import { createAutosave } from "@/engines/autosave";

describe("createAutosave", () => {
  it("não grava o que já está salvo", async () => {
    const write = vi.fn(async () => {});
    const autosave = createAutosave({ initial: "a", read: () => "a", write });
    expect(await autosave.flush()).toBe(true);
    expect(write).not.toHaveBeenCalled();
  });

  it("espera a gravação anterior e leva só o valor mais novo", async () => {
    let value = "primeiro";
    let release = () => {};
    const written: string[] = [];
    const write = vi.fn((next: string) => {
      written.push(next);
      return new Promise<void>((resolve) => (release = resolve));
    });
    const autosave = createAutosave({ initial: "", read: () => value, write });
    const first = autosave.flush();
    await vi.waitFor(() => expect(written).toEqual(["primeiro"]));
    value = "segundo";
    const second = autosave.flush();
    value = "terceiro";
    const third = autosave.flush();
    await Promise.resolve();
    expect(written).toEqual(["primeiro"]);
    release();
    await first;
    await vi.waitFor(() => expect(written).toEqual(["primeiro", "terceiro"]));
    release();
    expect(await Promise.all([second, third])).toEqual([true, true]);
    expect(write).toHaveBeenCalledTimes(2);
  });

  it("avisa a falha e tenta de novo na próxima vez", async () => {
    const failure = new Error("sem rede");
    const write = vi.fn(async () => {}).mockRejectedValueOnce(failure);
    const onError = vi.fn();
    const onSaved = vi.fn();
    const onBusy = vi.fn();
    const autosave = createAutosave({
      initial: "",
      read: () => "x",
      write,
      onError,
      onSaved,
      onBusy,
    });
    expect(await autosave.flush()).toBe(false);
    expect(onError).toHaveBeenCalledWith(failure);
    expect(onSaved).not.toHaveBeenCalled();
    expect(await autosave.flush()).toBe(true);
    expect(onSaved).toHaveBeenCalledWith("x");
    expect(onBusy.mock.calls.flat()).toEqual([true, false, true, false]);
  });
});
