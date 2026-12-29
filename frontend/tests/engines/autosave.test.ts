import { describe, expect, it, vi } from "vitest";
import { createAutosave } from "@/engines/autosave";
import { ApiError } from "@/engines/http/errors";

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

  it("sem resposta, repete o que enviou antes de mandar o texto novo", async () => {
    // Como o servidor: recusa quem não parte do que está gravado.
    let stored = "";
    let known = "";
    let value = "primeira";
    let drop = true;
    const write = vi.fn(async (next: string) => {
      if (stored !== known && stored !== next)
        throw new ApiError("Alterado em outra janela.", 409);
      stored = next;
      if (drop) throw new Error("sem rede");
      known = next;
    });
    const autosave = createAutosave({ initial: "", read: () => value, write });
    expect(await autosave.flush()).toBe(false);
    drop = false;
    value = "primeira e segunda";
    expect(await autosave.flush()).toBe(true);
    expect(stored).toBe("primeira e segunda");
  });

  it("recusado pelo servidor, não repete o valor antigo", async () => {
    let value = "a";
    const write = vi
      .fn(async (_: string) => {})
      .mockRejectedValueOnce(new ApiError("Alterado.", 409));
    const autosave = createAutosave({ initial: "", read: () => value, write });
    await autosave.flush();
    value = "b";
    await autosave.flush();
    expect(write.mock.calls).toEqual([["a"], ["b"]]);
  });
});
