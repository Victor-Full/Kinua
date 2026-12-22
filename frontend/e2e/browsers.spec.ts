import { test, expect, type Page } from "@playwright/test";

// O que costuma mudar entre navegadores: câmera, gravação e largura da tela.

test.beforeEach(({ page }) => {
  test.skip(
    process.env.E2E_ISOLATED !== "1" || !process.env.E2E_PASSWORD,
    "Requires isolated QA",
  );
  page.setDefaultTimeout(15000);
});

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("E-mail", { exact: true }).fill(process.env.E2E_EMAIL!);
  await page
    .getByLabel("Senha", { exact: true })
    .fill(process.env.E2E_PASSWORD!);
  await page.getByRole("button", { name: "Entrar na plataforma" }).click();
  await expect(page.getByRole("heading", { name: /^Olá,/ })).toBeVisible();
}

async function newAssessment(page: Page, mode: "camera" | "video") {
  const headers = {
    "X-Requested-With": "Biometria",
    Origin: process.env.E2E_BASE_URL ?? "",
  };
  const patient = await page.request.post("/api/patients", {
    headers,
    data: { name: "Navegador QA " + Date.now(), birth_date: "1990-01-01" },
  });
  expect(patient.status()).toBe(201);
  const created = await page.request.post("/api/assessments", {
    headers,
    data: {
      patient_id: (await patient.json()).id,
      kind: mode === "video" ? "functional" : "postural",
      mode,
      protocol: mode === "video" ? "bilateral_squat" : "static",
    },
  });
  expect(created.status()).toBe(201);
  await page.goto("/avaliacoes/" + (await created.json()).id);
}

test("telas cabem na largura do aparelho", async ({ page }) => {
  await signIn(page);
  for (const path of [
    "/",
    "/pacientes",
    "/pacientes/novo",
    "/avaliacoes/nova",
    "/protocolos",
    "/rom",
    "/configuracoes",
  ]) {
    await page.goto(path);
    await expect(page.locator("h1")).toBeVisible();
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});

test("no toque, campo não dá zoom e botão cabe no dedo", async ({
  page,
  hasTouch,
}) => {
  test.skip(!hasTouch, "Só vale para celular e tablet.");
  await signIn(page);
  await page.goto("/pacientes/novo");
  await expect(page.getByLabel("Nome completo")).toBeVisible();
  const small = await page.locator("main").evaluate((main) =>
    [...main.querySelectorAll("input, select, textarea, button")]
      .filter((element) => {
        const height = element.getBoundingClientRect().height;
        const font = parseFloat(getComputedStyle(element).fontSize);
        return height < 44 || (element.tagName !== "BUTTON" && font < 16);
      })
      .map((element) => element.outerHTML.slice(0, 120)),
  );
  expect(small).toEqual([]);
});

test("câmera abre, captura e desliga", async ({ page, browserName }) => {
  test.skip(
    browserName === "webkit",
    "O WebKit de teste não tem câmera; o Safari real é conferido à mão.",
  );
  await signIn(page);
  await newAssessment(page, "camera");
  await page.getByRole("button", { name: "Abrir câmera", exact: true }).click();
  await expect(page.getByText("CÂMERA ATIVA", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Capturar imagem", exact: true })
    .click();
  await expect(
    page.getByAltText("Imagem capturada para avaliação"),
  ).toBeVisible();
  const ended = await page.locator("video").evaluate((video) => {
    const stream = (video as HTMLVideoElement).srcObject as MediaStream;
    return stream.getTracks().every((track) => track.readyState === "ended");
  });
  expect(ended).toBe(true);
});

test("vídeo gravado no navegador pode ser revisto", async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName === "webkit",
    "O WebKit de teste não tem câmera; o Safari real é conferido à mão.",
  );
  await signIn(page);
  await newAssessment(page, "video");
  await page.getByRole("button", { name: "Gravar movimento" }).click();
  await expect(page.getByText("Gravando · 2s", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Parar gravação" }).click();
  await expect
    .poll(() =>
      page
        .locator("video")
        .evaluate((video) => (video as HTMLVideoElement).videoWidth),
    )
    .toBeGreaterThan(0);
});

test("sem câmera, a pessoa é avisada e pode enviar um arquivo", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", { value: undefined });
  });
  await signIn(page);
  await newAssessment(page, "camera");
  await page.getByRole("button", { name: "Abrir câmera", exact: true }).click();
  await expect(page.locator(".error")).toContainText("Câmera indisponível");
  await expect(page.locator("input[type=file]")).toBeEnabled();
});

test("sem aceleração gráfica, a análise explica o que fazer", async ({
  page,
}) => {
  test.skip(!process.env.E2E_IMAGE, "Requires fixture image");
  await page.route("**/pose-worker.js", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body:
        "OffscreenCanvas.prototype.getContext = () => null;" +
        (await response.text()),
    });
  });
  await signIn(page);
  await newAssessment(page, "camera");
  await page.locator("input[type=file]").setInputFiles(process.env.E2E_IMAGE!);
  await page.getByLabel("Conferi o nivelamento da câmera.").check();
  await page.getByLabel("Confirmei a vista anterior.").check();
  await page.getByRole("button", { name: "Analisar e salvar captura" }).click();
  await expect(page.locator(".error")).toContainText("aceleração de hardware", {
    timeout: 60000,
  });
});
