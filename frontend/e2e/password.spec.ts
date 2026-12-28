import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { acceptInvite, resetLink } from "./emails";

test("senha esquecida e troca: link novo, sessões antigas encerradas", async ({
  page,
  browser,
}) => {
  test.skip(
    process.env.E2E_ISOLATED !== "1" || !process.env.E2E_PASSWORD,
    "Requires isolated QA",
  );
  page.setDefaultTimeout(12000);
  const baseURL = process.env.E2E_BASE_URL!;
  const headers = { "X-Requested-With": "Biometria", Origin: baseURL };
  const email = `senha${Date.now()}@qa.local`;
  const [first, second, third] = [1, 2, 3].map(
    (n) => `uma-frase-ficticia-${n}`,
  );
  const signIn = async (p: Page, password: string) => {
    await p.getByLabel("E-mail", { exact: true }).fill(email);
    await p.getByLabel("Senha", { exact: true }).fill(password);
    await p.getByRole("button", { name: "Entrar na plataforma" }).click();
  };
  const accessible = async (p: Page) =>
    expect((await new AxeBuilder({ page: p }).analyze()).violations).toEqual(
      [],
    );

  const admin = await browser.newContext({ baseURL });
  await admin.request.post("/api/auth/login", {
    headers,
    data: {
      email: process.env.E2E_EMAIL,
      password: process.env.E2E_PASSWORD,
    },
  });
  const invited = await admin.request.post("/api/admin/users", {
    headers,
    data: { name: "Senha Fictícia", email },
  });
  expect(invited.status()).toBe(201);
  await acceptInvite(admin.request, email, first);
  await admin.close();

  // Um aparelho esquecido aberto em outro lugar.
  const forgotten = await browser.newContext({ baseURL });
  const old = await forgotten.newPage();
  await old.goto("/");
  await signIn(old, first);
  await expect(old.getByRole("heading", { name: /Olá,/ })).toBeVisible();

  await page.goto("/");
  await page.getByRole("link", { name: "Esqueci minha senha" }).click();
  await expect(
    page.getByRole("heading", { name: "Esqueceu a senha?" }),
  ).toBeVisible();
  await accessible(page);
  await page.getByLabel("E-mail").fill(email);
  await page.getByRole("button", { name: "Enviar link" }).click();
  await expect(page.getByText(/^Se este e-mail tiver uma conta/)).toBeVisible();

  const link = await resetLink(page.request, email);
  await page.goto(link);
  await expect(
    page.getByRole("heading", { name: "Crie a senha nova" }),
  ).toBeVisible();
  expect(page.url()).not.toContain("#");
  await page.getByLabel("Nova senha").fill(second);
  await accessible(page);
  await page.getByRole("button", { name: "Salvar senha nova" }).click();
  await page.getByRole("link", { name: "Entrar" }).click();
  expect((await old.request.get("/api/auth/me")).status()).toBe(401);

  await signIn(page, first);
  await expect(page.getByText("E-mail ou senha inválidos.")).toBeVisible();
  await signIn(page, second);
  await expect(page.getByRole("heading", { name: /Olá,/ })).toBeVisible();

  await page.getByRole("link", { name: "Configurações", exact: true }).click();
  await page.getByLabel("Senha atual").fill(second);
  await page.getByLabel("Nova senha").fill(third);
  await page.screenshot({ path: "test-results/trocar-senha.png" });
  await page.getByRole("button", { name: "Trocar senha" }).click();
  await expect(page.getByText(/^Senha trocada/)).toBeVisible();
  // Este aparelho continua dentro.
  expect((await page.request.get("/api/auth/me")).status()).toBe(200);

  // Outro aparelho entra com a senha nova e é desconectado daqui.
  await old.goto("/");
  await signIn(old, third);
  await expect(old.getByRole("heading", { name: /Olá,/ })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: /^Desconectar / }).click();
  await expect(page.getByText("Aparelho desconectado.")).toBeVisible();
  expect((await old.request.get("/api/auth/me")).status()).toBe(401);
  await page.screenshot({ path: "test-results/aparelhos.png", fullPage: true });

  // Aviso antes de encerrar: o servidor diria isto depois de quase 2 horas.
  await page.route("**/api/auth/me", async (route) => {
    const answer = await route.fetch();
    const ending = { seconds_left: 240, renewable: true };
    await route.fulfill({ json: { ...(await answer.json()), ending } });
  });
  await page.reload();
  const warning = page.getByRole("alertdialog", {
    name: "Você ainda está aí?",
  });
  await expect(warning).toBeVisible();
  await accessible(page);
  await page.screenshot({ path: "test-results/fim-da-sessao.png" });
  await page.unroute("**/api/auth/me");
  await warning.getByRole("button", { name: "Continuar conectado" }).click();
  await expect(warning).toBeHidden();

  await page.goto(link);
  await expect(page.getByText(/^Este link não vale mais/)).toBeVisible();
  await forgotten.close();
});
