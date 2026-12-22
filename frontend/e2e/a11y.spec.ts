import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Acessibilidade (WCAG 2.2 A/AA e boas práticas) em todas as telas, nos dois
// temas, no computador e no celular. Qualquer violação reprova.

test.beforeEach(({ page }) => {
  test.skip(
    process.env.E2E_ISOLATED !== "1" || !process.env.E2E_PASSWORD,
    "Isolated QA required",
  );
  page.setDefaultTimeout(12000);
});

const headers = {
  "X-Requested-With": "Biometria",
  Origin: process.env.E2E_BASE_URL ?? "",
};
const desktop = { width: 1440, height: 900 },
  phone = { width: 390, height: 844 };

async function signIn(
  page: Page,
  email = process.env.E2E_EMAIL!,
  password = process.env.E2E_PASSWORD!,
) {
  await page.goto("/");
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar na plataforma" }).click();
  await expect(page.getByLabel("Senha", { exact: true })).toHaveCount(0);
}

async function violations(page: Page): Promise<string[]> {
  await page.waitForLoadState("networkidle");
  const result = await new AxeBuilder({ page })
    .withTags([
      "wcag2a",
      "wcag2aa",
      "wcag21a",
      "wcag21aa",
      "wcag22aa",
      "best-practice",
    ])
    .analyze();
  return result.violations.flatMap((v) =>
    v.nodes.map((node) => `${v.id}: ${node.target.join(" ")}`),
  );
}

/** Nível AAA: 7:1 no texto comum e 4,5:1 no grande. Prometido só no alto contraste. */
async function weakText(page: Page): Promise<string[]> {
  const result = await new AxeBuilder({ page })
    .withRules(["color-contrast-enhanced"])
    .analyze();
  return result.violations.flatMap((v) =>
    v.nodes.map((node) => `${v.id}: ${node.target.join(" ")}`),
  );
}

/** Confere a tela aberta nos dois temas, nos dois tamanhos e no alto contraste. */
async function scan(page: Page, screen: string, found: string[]) {
  for (const theme of ["light", "dark"]) {
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, theme);
    for (const size of [desktop, phone]) {
      await page.setViewportSize(size);
      for (const problem of await violations(page))
        found.push(`${screen} · ${theme} · ${size.width}px · ${problem}`);
    }
    await page.setViewportSize(desktop);
    await page.evaluate(() => {
      document.documentElement.dataset.contrast = "high";
    });
    for (const problem of await weakText(page))
      found.push(`${screen} · ${theme} · alto contraste · ${problem}`);
    await page.evaluate(() => {
      document.documentElement.dataset.contrast = "normal";
    });
  }
  // Zoom de 400% em uma tela comum: nada pode exigir rolagem lateral.
  await page.setViewportSize({ width: 320, height: 640 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  if (overflow > 0) found.push(`${screen} · passa ${overflow}px da largura`);
  await page.setViewportSize(desktop);
}

test("telas da clínica sem violações", async ({ page }) => {
  test.setTimeout(180000);
  // Sem transições: a cor medida é a final.
  await page.emulateMedia({ reducedMotion: "reduce" });
  const found: string[] = [];
  await page.goto("/");
  await expect(page.getByLabel("Senha", { exact: true })).toBeVisible();
  await scan(page, "login", found);
  await signIn(page);

  const created = await page.request.post("/api/patients", {
    headers,
    data: { name: "Acessibilidade QA", birth_date: "1990-01-01" },
  });
  const patient = (await created.json()).id;
  const start = async (path: string, data: object) => {
    const response = await page.request.post(path, { headers, data });
    expect(response.status()).toBe(201);
    return response.json();
  };
  const video = await start("/api/assessments", {
    patient_id: patient,
    kind: "functional",
    mode: "video",
    protocol: "bilateral_squat",
  });
  const photo = await start("/api/assessments", {
    patient_id: patient,
    kind: "postural",
    mode: "camera",
  });
  const catalog = await (await page.request.get("/api/protocols")).json();
  const protocol = await start("/api/assessment-protocols", {
    patient_id: patient,
    version_id: catalog.versions[0].id,
  });

  for (const path of [
    "/",
    "/pacientes",
    "/pacientes/novo",
    "/pacientes/" + patient,
    "/avaliacoes",
    "/avaliacoes/nova",
    "/protocolos",
    "/rom",
    "/relatorios",
    "/configuracoes",
    "/nao-existe",
    "/avaliacoes/" + video.id,
    "/avaliacoes/" + protocol.assessment_id,
    "/avaliacoes/" + photo.id,
  ]) {
    await page.goto(path);
    await expect(page.locator("h1")).toBeVisible();
    await scan(page, path, found);
  }

  // A última tela é a captura: envia uma foto para conferir os resultados.
  await page.locator("input[type=file]").setInputFiles(process.env.E2E_IMAGE!);
  await page.getByLabel("Conferi o nivelamento da câmera.").check();
  await page.getByLabel("Confirmei a vista anterior.").check();
  await page.getByRole("button", { name: "Analisar e salvar captura" }).click();
  await expect(
    page.getByRole("heading", { name: "Resultados da avaliação" }),
  ).toBeVisible({ timeout: 60000 });
  await scan(page, "resultados", found);
  expect(found).toEqual([]);
});

test("telas da plataforma sem violações", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, "platform@qa.local", process.env.E2E_PLATFORM_PASSWORD!);
  const found: string[] = [];
  for (const path of ["", "/clinicas", "/usuarios", "/auditoria"]) {
    await page.goto("/plataforma" + path);
    await expect(page.locator("h1")).toBeVisible();
    await scan(page, "/plataforma" + path, found);
  }
  expect(found).toEqual([]);
});

test("catálogo visual sem violações e sem login", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/catalogo");
  await expect(
    page.getByRole("heading", { name: "Catálogo visual" }),
  ).toBeVisible();
  const found: string[] = [];
  await scan(page, "catálogo", found);
  expect(found).toEqual([]);
});

test("alto contraste liga no menu e continua ligado", async ({ page }) => {
  await signIn(page);
  const option = page.getByRole("button", { name: "Alto contraste" });
  await expect(option).toHaveAttribute("aria-pressed", "false");
  await option.click();
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-contrast", "high");
  await page.reload();
  await expect(option).toHaveAttribute("aria-pressed", "true");
  await expect(root).toHaveAttribute("data-contrast", "high");

  // Notebook comum, já descontada a barra do navegador: o menu inteiro cabe.
  await page.setViewportSize({ width: 1366, height: 650 });
  await expect(option).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Sair" })).toBeInViewport({
    ratio: 1,
  });

  // No celular a opção também cabe e funciona.
  await page.setViewportSize(phone);
  await option.click();
  await expect(root).toHaveAttribute("data-contrast", "normal");
});

test("do login ao cadastro só com o teclado", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("E-mail", { exact: true }).focus();
  await page.keyboard.type(process.env.E2E_EMAIL!);
  await page.keyboard.press("Tab");
  await page.keyboard.type(process.env.E2E_PASSWORD!);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: /^Olá,/ })).toBeVisible();

  // O primeiro Tab oferece pular o menu.
  await page.goto("/pacientes");
  await expect(
    page.getByLabel("Buscar paciente", { exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Ir para o conteúdo" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main-content")).toBeFocused();

  // Dali em diante, todo foco é visível e o cadastro é alcançável.
  const register = page.getByRole("button", { name: "Cadastrar paciente" });
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Tab");
    if (await register.evaluate((el) => el === document.activeElement)) break;
  }
  await expect(register).toBeFocused();
  expect(
    await register.evaluate((el) => getComputedStyle(el).outlineStyle),
  ).toBe("solid");
  await page.keyboard.press("Enter");
  const name = "Teclado QA " + Date.now();
  await page.getByLabel("Nome completo").focus();
  await page.keyboard.type(name);
  await page.keyboard.press("Tab");
  // Campo de data: dia, mês e ano na ordem do navegador.
  await page.keyboard.type("01011990");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name })).toBeVisible();
});
