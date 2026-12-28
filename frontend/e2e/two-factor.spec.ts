import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { acceptInvite, resetLink } from "./emails";
import { appCode } from "./totp";

const PASSWORD = "uma-frase-ficticia-1";

test("segunda etapa: ligar no celular, entrar com código, com reserva e recomeçar pela plataforma", async ({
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
  const email = `etapas${Date.now()}@qa.local`;
  const signIn = async (p: Page, address: string, password: string) => {
    await p.getByLabel("E-mail", { exact: true }).fill(address);
    await p.getByLabel("Senha", { exact: true }).fill(password);
    await p.getByRole("button", { name: "Entrar na plataforma" }).click();
  };
  const accessible = async () =>
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  const inside = page.getByRole("heading", { name: /Olá,/ });
  const appField = page.getByLabel("Código do aplicativo");
  const confirm = page.getByRole("button", { name: "Confirmar" });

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
    data: { name: "Etapas Fictícias", email },
  });
  expect(invited.status()).toBe(201);
  await acceptInvite(admin.request, email, PASSWORD);
  await admin.close();

  await page.goto("/");
  await signIn(page, email, PASSWORD);
  await expect(inside).toBeVisible();
  await page.getByRole("link", { name: "Configurações", exact: true }).click();
  await page.getByRole("button", { name: "Já tenho o aplicativo" }).click();
  await expect(page.getByRole("img", { name: /^QR code/ })).toBeVisible();
  const secret = await page.locator(".setup-key").innerText();
  await accessible();
  await page.screenshot({
    path: "test-results/ligar-verificacao.png",
    fullPage: true,
  });
  await appField.fill(appCode(secret));
  await page.getByRole("button", { name: "Ligar verificação" }).click();
  const codes = page.getByRole("list", { name: "Códigos de reserva" });
  await expect(codes.getByRole("listitem")).toHaveCount(10);
  const [reserve] = await codes.getByRole("listitem").allInnerTexts();
  await accessible();
  await page.screenshot({ path: "test-results/codigos-de-reserva.png" });
  await page.getByRole("button", { name: "Já guardei" }).click();
  await expect(page.getByText(/^Verificação em dia/)).toBeVisible();

  await page.getByRole("button", { name: "Sair", exact: true }).click();
  await signIn(page, email, PASSWORD);
  await expect(appField).toBeVisible();
  // Só a senha não abre nada, nem depois de recarregar.
  expect((await page.request.get("/api/dashboard")).status()).toBe(403);
  await page.reload();
  await accessible();
  await page.screenshot({ path: "test-results/segunda-etapa.png" });
  await appField.fill("000000");
  await confirm.click();
  await expect(page.getByText(/^Código errado/)).toBeVisible();
  // O código que ligou a verificação já foi usado: vale o seguinte.
  await appField.fill(appCode(secret, 1));
  await confirm.click();
  await expect(inside).toBeVisible();

  await page.getByRole("button", { name: "Sair", exact: true }).click();
  await signIn(page, email, PASSWORD);
  await page.getByRole("button", { name: "Estou sem o celular" }).click();
  await page.getByLabel("Código de reserva").fill(reserve);
  await confirm.click();
  await expect(inside).toBeVisible();

  const support = await browser.newContext({ baseURL });
  const desk = await support.newPage();
  await desk.goto("/");
  await signIn(desk, "platform@qa.local", process.env.E2E_PLATFORM_PASSWORD!);
  await desk
    .getByRole("link", { name: "Usuários e acessos", exact: true })
    .click();
  await desk
    .getByRole("button", { name: `Liberar celular perdido de ${email}` })
    .click();
  const question = desk.getByRole("alertdialog");
  await expect(
    question.getByText(/Confirme antes, por telefone/),
  ).toBeVisible();
  await question.getByRole("button", { name: "Liberar" }).click();
  await expect(desk.getByText(/^Liberado\./)).toBeVisible();
  await support.close();

  // A senha antiga cai junto; o link do e-mail recomeça.
  expect((await page.request.get("/api/auth/me")).status()).toBe(401);
  await page.goto(await resetLink(page.request, email, "Recomece"));
  await page.getByLabel("Nova senha").fill("outra-frase-ficticia-2");
  await page.getByRole("button", { name: "Salvar senha nova" }).click();
  await page.getByRole("link", { name: "Entrar" }).click();
  await signIn(page, email, "outra-frase-ficticia-2");
  await expect(inside).toBeVisible();
});
