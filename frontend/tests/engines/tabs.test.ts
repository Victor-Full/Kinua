import { afterEach, expect, it, vi } from "vitest";
import { openSessionTabs } from "@/engines/session/tabs";

afterEach(() => vi.unstubAllGlobals());

it("avisa as outras abas, nunca a própria", async () => {
  const mine = vi.fn(),
    other = vi.fn();
  const a = openSessionTabs(mine),
    b = openSessionTabs(other);
  a.announce();
  await vi.waitFor(() => expect(other).toHaveBeenCalledOnce());
  expect(mine).not.toHaveBeenCalled();
  a.close();
  b.close();
});

it("segue funcionando em navegador sem suporte", () => {
  vi.stubGlobal("BroadcastChannel", undefined);
  const tabs = openSessionTabs(vi.fn());
  expect(() => {
    tabs.announce();
    tabs.close();
  }).not.toThrow();
});
