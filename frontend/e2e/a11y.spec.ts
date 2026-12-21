import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdir, writeFile } from "node:fs/promises";

// Acessibilidade (WCAG 2.1 A/AA) em todas as telas, tema claro e escuro.
// Fase 0: mede e registra a linha de base em test-results/a11y-baseline.json.
// Bloqueia apenas violações "critical"; as demais viram meta das Fases 1 a 3.
const SCREENS = [
  "Início",
  "Pacientes",
  "Avaliações",
  "Protocolos",
  "ROM",
  "Relatórios",
  "Configurações",
];

type Found = {
  screen: string;
  theme: string;
  id: string;
  impact: string;
  nodes: number;
  help: string;
};

async function scan(page: Page, screen: string, theme: string, found: Found[]) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  for (const v of result.violations)
    found.push({
      screen,
      theme,
      id: v.id,
      impact: v.impact ?? "unknown",
      nodes: v.nodes.length,
      help: v.help,
    });
}

test("acessibilidade: login e telas clínicas nos dois temas", async ({
  page,
}) => {
  test.skip(
    process.env.E2E_ISOLATED !== "1" || !process.env.E2E_PASSWORD,
    "Isolated QA required",
  );
  test.setTimeout(120000);
  const found: Found[] = [];
  await page.goto("/");
  await expect(page.getByLabel("E-mail", { exact: true })).toBeVisible();
  await scan(page, "Login", "claro", found);
  await page.getByLabel("E-mail", { exact: true }).fill(process.env.E2E_EMAIL!);
  await page
    .getByLabel("Senha", { exact: true })
    .fill(process.env.E2E_PASSWORD!);
  await page.getByRole("button", { name: "Entrar na plataforma" }).click();
  await expect(page.getByRole("heading", { name: /^Olá,/ })).toBeVisible();
  for (const theme of ["claro", "escuro"]) {
    if (theme === "escuro")
      await page.getByRole("button", { name: "Tema escuro" }).click();
    for (const name of SCREENS) {
      await page.getByRole("button", { name, exact: true }).click();
      await expect(page.locator("main")).toBeVisible();
      await scan(page, name, theme, found);
    }
  }
  await mkdir("test-results", { recursive: true });
  await writeFile(
    "test-results/a11y-baseline.json",
    JSON.stringify(found, null, 2),
  );
  const summary = new Map<string, number>();
  for (const f of found)
    summary.set(
      `${f.impact} · ${f.id}`,
      (summary.get(`${f.impact} · ${f.id}`) ?? 0) + f.nodes,
    );
  console.warn("Linha de base axe:", Object.fromEntries(summary));
  expect(found.filter((f) => f.impact === "critical")).toEqual([]);
});
