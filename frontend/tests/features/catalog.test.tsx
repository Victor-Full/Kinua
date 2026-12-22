// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import CatalogPage from "@/app/catalogo/page";
import Catalog from "@/features/catalog/Catalog";
import {
  colorGroups,
  radiusTokens,
  shadowTokens,
  spaceTokens,
  textTokens,
} from "@/features/catalog/tokens";
import AppProviders from "@/shared/providers/AppProviders";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("catálogo visual", () => {
  it("mostra todas as variáveis de tokens.css", () => {
    const css = readFileSync("app/tokens.css", "utf8");
    const root = css.slice(0, css.indexOf("}"));
    const declared = [...root.matchAll(/^ {2}--([\w-]+):/gm)].map((m) => m[1]);
    const notVisual = ["transition", "z-navigation"];
    const shown = [
      ...colorGroups.flatMap((group) => group.tokens.map(([token]) => token)),
      ...textTokens,
      ...spaceTokens,
      ...radiusTokens,
      ...shadowTokens,
      ...notVisual,
    ];
    expect(shown.sort()).toEqual(declared.sort());
  });

  it("troca o tema e abre a pergunta de exemplo", () => {
    render(
      <AppProviders>
        <Catalog />
      </AppProviders>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Tema escuro" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    fireEvent.click(screen.getByRole("button", { name: "Próximos" }));
    expect(screen.getByText(/21–40 de/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Abrir exemplo" }));
    expect(screen.getByRole("alertdialog")).toBeTruthy();
  });

  it("fica fora do ar nas clínicas", () => {
    vi.stubEnv("CATALOGO", "");
    expect(() => CatalogPage()).toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
    vi.stubEnv("CATALOGO", "1");
    expect(CatalogPage()).toBeTruthy();
  });
});
