import { readFile } from "node:fs/promises";
import { test, expect, type BrowserContext, type Page } from "@playwright/test";

test.beforeEach(({ page }) => {
  test.skip(
    process.env.E2E_ISOLATED !== "1" || !process.env.E2E_PASSWORD,
    "Requires isolated QA",
  );
  page.setDefaultTimeout(12000);
});

const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { name, exact: typeof name === "string" });

async function signIn(
  page: Page,
  email = process.env.E2E_EMAIL!,
  password = process.env.E2E_PASSWORD!,
) {
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar na plataforma" }).click();
}

/** Tudo o que a política de conteúdo barrou, inclusive dentro do detector. */
function violations(context: BrowserContext): string[] {
  const found: string[] = [];
  context.on("console", (message) => {
    // "Ignoring": o Firefox só comenta partes da política que ele não usa.
    if (/content.security.policy(?!.*ignoring)/i.test(message.text()))
      found.push(message.text());
  });
  return found;
}

test("cada página sai com política própria e cabeçalhos de proteção", async ({
  page,
}) => {
  const first = (await page.goto("/"))!.headers();
  const second = (await page.goto("/pacientes"))!.headers();
  const nonce = /'nonce-([^']+)'/;
  const [a, b] = [first, second].map(
    (headers) => nonce.exec(headers["content-security-policy"])?.[1],
  );
  expect(a).toBeTruthy();
  expect(b).toBeTruthy();
  expect(a).not.toBe(b);
  expect(first["content-security-policy"]).not.toContain("unsafe-eval");
  expect(first["cross-origin-opener-policy"]).toBe("same-origin");
  expect(first["x-frame-options"]).toBe("DENY");
  expect(first["x-content-type-options"]).toBe("nosniff");
  // Sem certificado definido, o HSTS fica desligado.
  expect(first["strict-transport-security"]).toBeUndefined();

  const api = await page.request.get("/api/health");
  expect(api.headers()["content-security-policy"]).toContain(
    "default-src 'none'",
  );
  const worker = await page.request.get("/pose-worker.js");
  expect(worker.headers()["content-security-policy"]).toContain(
    "'wasm-unsafe-eval'",
  );
});

test("a política não atrapalha nenhuma tela", async ({ page, context }) => {
  const blocked = violations(context);
  await page.goto("/");
  await signIn(page);
  await expect(heading(page, /^Olá,/)).toBeVisible();
  for (const path of [
    "/pacientes",
    "/pacientes/novo",
    "/avaliacoes",
    "/avaliacoes/nova",
    "/protocolos",
    "/rom",
    "/relatorios",
    "/configuracoes",
    "/nao-existe",
  ]) {
    await page.goto(path);
    await expect(page.locator("main :is(h1, h2)").first()).toBeVisible();
    await page.waitForLoadState("networkidle");
  }
  expect(blocked).toEqual([]);
});

test("o detector corporal roda no navegador sob a política", async ({
  page,
  context,
}) => {
  test.skip(!process.env.E2E_IMAGE, "Requires fixture image");
  const blocked = violations(context);
  await page.goto("/");
  const image = (await readFile(process.env.E2E_IMAGE!)).toString("base64");
  const points = await page.evaluate(async (encoded) => {
    const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes]));
    const worker = new Worker("/pose-worker.js");
    try {
      return await new Promise<number>((resolve, reject) => {
        worker.onerror = () => reject(new Error("worker não carregou"));
        worker.onmessage = ({ data }) =>
          data.error
            ? reject(new Error(data.error))
            : resolve(data.result.landmarks.length);
        worker.postMessage({ id: 1, bitmap }, [bitmap]);
      });
    } finally {
      worker.terminate();
    }
  }, image);
  expect(points).toBe(33);
  expect(blocked).toEqual([]);
});

test("script injetado na página não executa", async ({ page, context }) => {
  const blocked = violations(context);
  // Simula uma falha que deixasse texto do servidor virar HTML.
  await page.route("/", async (route) => {
    const response = await route.fetch();
    const html = (await response.text()).replace(
      "</body>",
      "<script>window.injected = 1</script><img src=x onerror='window.injected = 1'></body>",
    );
    await route.fulfill({ response, body: html });
  });
  await page.goto("/");
  await expect(page.getByLabel("E-mail", { exact: true })).toBeVisible();
  await expect.poll(() => blocked.length).toBeGreaterThanOrEqual(2);
  expect(await page.evaluate(() => "injected" in window)).toBe(false);
});

test("sair, entrar e trocar de pessoa valem para todas as abas", async ({
  page,
  context,
}) => {
  await page.goto("/pacientes");
  await signIn(page);
  await expect(heading(page, "Pacientes")).toBeVisible();
  const other = await context.newPage();
  await other.goto("/protocolos");
  await expect(heading(other, "Protocolos")).toBeVisible();

  await other.getByRole("button", { name: "Sair" }).click();
  await expect(page.getByLabel("E-mail", { exact: true })).toBeVisible({
    timeout: 5000,
  });

  await signIn(other);
  await expect(heading(page, "Pacientes")).toBeVisible({ timeout: 5000 });

  // Troca de pessoa em uma aba: a outra larga a tela da anterior.
  await other.getByRole("button", { name: "Sair" }).click();
  await signIn(other, "platform@qa.local", process.env.E2E_PLATFORM_PASSWORD!);
  await expect(page).toHaveURL("/plataforma", { timeout: 5000 });
});

test("tela que quebra mantém o menu e se recupera", async ({ page }) => {
  await page.goto("/protocolos");
  await signIn(page);
  await expect(heading(page, "Protocolos")).toBeVisible();
  const created = await page.request.post("/api/patients", {
    headers: {
      "X-Requested-With": "Biometria",
      Origin: process.env.E2E_BASE_URL ?? "",
    },
    data: { name: "Falha QA " + Date.now(), birth_date: "1990-01-01" },
  });
  expect(created.status()).toBe(201);
  // Quebra só as datas curtas da lista; a do topo, por extenso, continua.
  await page.evaluate(() => {
    const original = Date.prototype.toLocaleDateString;
    Date.prototype.toLocaleDateString = function (
      this: Date,
      locale?: Intl.LocalesArgument,
      options?: Intl.DateTimeFormatOptions,
    ) {
      if (!options) throw new Error("falha simulada");
      return original.call(this, locale, options);
    };
  });
  const menu = page.getByRole("navigation", { name: "Navegação principal" });
  await menu.getByRole("link", { name: "Pacientes", exact: true }).click();
  await expect(
    heading(page, "Não foi possível mostrar esta tela"),
  ).toBeVisible();
  await expect(menu).toBeVisible();

  await page.getByRole("button", { name: "Recarregar a tela" }).click();
  await expect(heading(page, "Pacientes")).toBeVisible();
});

test("documentação e rotas internas da API não saem para fora", async ({
  page,
}) => {
  for (const path of ["docs", "redoc", "openapi.json", "health/ready"])
    expect((await page.request.get("/api/" + path)).status(), path).toBe(404);
  expect((await page.request.get("/api/health")).status()).toBe(200);
  // Sem sessão, a rota liberada continua protegida pelo servidor.
  expect((await page.request.get("/api/dashboard")).status()).toBe(401);
});
