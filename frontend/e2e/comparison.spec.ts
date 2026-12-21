import { test, expect, type Page } from "@playwright/test";

test.beforeEach(() => {
  test.skip(
    process.env.E2E_ISOLATED !== "1" ||
      !process.env.E2E_PASSWORD ||
      !process.env.E2E_IMAGE,
    "Requires isolated QA",
  );
});

async function signIn(page: Page) {
  await page.getByLabel("E-mail", { exact: true }).fill(process.env.E2E_EMAIL!);
  await page
    .getByLabel("Senha", { exact: true })
    .fill(process.env.E2E_PASSWORD!);
  await page.getByRole("button", { name: "Entrar na plataforma" }).click();
}

async function login(page: Page) {
  await signIn(page);
  await expect(page.getByRole("heading", { name: /^Olá,/ })).toBeVisible();
}

async function photoAssessment(page: Page) {
  await page
    .getByRole("button", { name: "Avaliar paciente", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Iniciar captura", exact: true })
    .click();
  await page.locator("input[type=file]").setInputFiles(process.env.E2E_IMAGE!);
  await page.getByLabel("Conferi o nivelamento da câmera.").check();
  await page.getByLabel("Confirmei a vista anterior.").check();
  await page.getByRole("button", { name: "Analisar e salvar captura" }).click();
  await expect(
    page.getByRole("heading", { name: "Resultados da avaliação" }),
  ).toBeVisible({ timeout: 60000 });
  await page.getByRole("button", { name: "Histórico", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Histórico de avaliações" }),
  ).toBeVisible();
}

test("compara duas avaliações do mesmo paciente e baixa a evolução", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await login(page);
  await page.getByRole("link", { name: "Pacientes", exact: true }).click();
  await page
    .getByRole("button", { name: "Cadastrar paciente", exact: true })
    .click();
  await page.getByLabel("Nome completo").fill("Comparação QA " + Date.now());
  await page.getByLabel("Data de nascimento").fill("1991-03-11");
  await page
    .getByRole("button", { name: "Cadastrar paciente", exact: true })
    .click();

  await photoAssessment(page);
  const select = page.getByRole("button", { name: "Selecionar capturas" });
  await expect(select).toBeDisabled();
  await photoAssessment(page);
  await select.click();

  // Pelo papel, e não só pelo rótulo: "Avaliação B" também casaria com o botão
  // "Abrir avaliação b081…" quando o id sorteado começa com a mesma letra.
  const choose = (name: RegExp) => page.getByRole("combobox", { name });
  await choose(/^Avaliação A/).selectOption({ index: 1 });
  await choose(/^Avaliação B/).selectOption({ index: 2 });
  await page.getByRole("button", { name: "Comparar medidas" }).click();
  await expect(
    page.getByRole("columnheader", { name: "Diferença B − A" }),
  ).toBeVisible();
  await expect(page.locator(".comparison-images canvas")).toHaveCount(2);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar PDF de evolução" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.pdf$/);
  expect(errors).toEqual([]);
});

test("sessão encerrada volta ao login e o próximo acesso volta para a mesma tela", async ({
  page,
}) => {
  await page.goto("/");
  await login(page);
  await page.getByRole("link", { name: "Pacientes", exact: true }).click();
  // Sem leitura em andamento: a sessão só cai no próximo clique.
  await page.waitForLoadState("networkidle");
  await page.context().clearCookies();
  await page.getByRole("link", { name: "ROM", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Entrar na plataforma" }),
  ).toBeVisible();
  await page.reload();
  // Quem entra de novo volta para a tela em que estava.
  await signIn(page);
  await expect(
    page.getByRole("heading", { name: "ROM", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Sair", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Entrar na plataforma" }),
  ).toBeVisible();
});

test("resposta fora do formato mostra aviso e não derruba a tela", async ({
  page,
}) => {
  await page.goto("/");
  await login(page);
  await page.route("**/api/protocols", (route) =>
    route.fulfill({ json: { categories: "inesperado" } }),
  );
  await page.getByRole("link", { name: "Protocolos", exact: true }).click();
  await expect(page.locator("p[role=alert]")).toContainText(
    "formato inesperado",
  );
  await expect(
    page.getByRole("heading", { name: "Protocolos em andamento" }),
  ).toBeVisible();
});
