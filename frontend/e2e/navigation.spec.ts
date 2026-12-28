import { test, expect, type Page } from "@playwright/test";
import { acceptInvite } from "./convites";

const headers = {
  "X-Requested-With": "Biometria",
  Origin: process.env.E2E_BASE_URL ?? "",
};

test.beforeEach(({ page }) => {
  test.skip(
    process.env.E2E_ISOLATED !== "1" || !process.env.E2E_PASSWORD,
    "Requires isolated QA",
  );
  page.setDefaultTimeout(12000);
});

async function signIn(
  page: Page,
  email = process.env.E2E_EMAIL!,
  password = process.env.E2E_PASSWORD!,
) {
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar na plataforma" }).click();
}

async function createPatient(page: Page, name: string): Promise<string> {
  const response = await page.request.post("/api/patients", {
    headers,
    data: { name, birth_date: "1990-01-01" },
  });
  expect(response.status()).toBe(201);
  return (await response.json()).id;
}

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, exact: true });
const menu = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Navegação principal" })
    .getByRole("link", { name, exact: true });

test("endereço direto, recarregar, voltar e avançar mantêm a tela", async ({
  page,
}) => {
  await page.goto("/protocolos");
  await signIn(page);
  await expect(heading(page, "Protocolos")).toBeVisible();
  await expect(page).toHaveURL("/protocolos");
  await expect(page).toHaveTitle("Protocolos · KINUA");
  await expect(menu(page, "Protocolos")).toHaveAttribute(
    "aria-current",
    "page",
  );

  const name = "Navegação QA " + Date.now();
  const id = await createPatient(page, name);
  await menu(page, "Pacientes").click();
  await page
    .getByRole("row")
    .filter({ hasText: name })
    .getByRole("button", { name: "Abrir", exact: true })
    .click();
  await expect(page).toHaveURL("/pacientes/" + id);
  await expect(heading(page, name)).toBeVisible();
  await expect(page).toHaveTitle("Paciente · KINUA");

  await page.reload();
  await expect(heading(page, name)).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL("/pacientes");
  await page.goBack();
  await expect(heading(page, "Protocolos")).toBeVisible();
  await page.goForward();
  await page.goForward();
  await expect(heading(page, name)).toBeVisible();
});

test("salvar o cadastro não deixa o formulário no histórico", async ({
  page,
}) => {
  await page.goto("/pacientes");
  await signIn(page);
  const name = "Cadastro QA " + Date.now();
  await page.getByRole("button", { name: "Cadastrar paciente" }).click();
  await expect(page).toHaveURL("/pacientes/novo");
  await page.getByLabel("Nome completo").fill(name);
  await page.getByLabel("Data de nascimento").fill("1991-03-11");
  await page.getByRole("button", { name: "Cadastrar paciente" }).click();
  await expect(heading(page, name)).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL("/pacientes");
  await expect(page.getByLabel("Nome completo")).toHaveCount(0);
});

test("cadastro preenchido não se perde ao trocar de tela", async ({ page }) => {
  await page.goto("/pacientes");
  await signIn(page);
  await page.getByRole("button", { name: "Cadastrar paciente" }).click();
  const name = page.getByLabel("Nome completo");
  await name.fill("Rascunho QA");
  await expect(menu(page, "ROM")).toBeDisabled();
  await page.evaluate(() => history.back());
  await page.waitForTimeout(300);
  await expect(name).toHaveValue("Rascunho QA");

  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  const question = page.getByRole("alertdialog");
  await question.getByRole("button", { name: "Cancelar" }).click();
  await expect(name).toHaveValue("Rascunho QA");
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await question.getByRole("button", { name: "Descartar alterações" }).click();
  await expect(page).toHaveURL("/pacientes");
  await expect(menu(page, "ROM")).toBeEnabled();
});

test("duas pessoas editando o mesmo paciente: a segunda é avisada", async ({
  page,
}) => {
  await page.goto("/");
  await signIn(page);
  await expect(page.getByRole("heading", { name: /^Olá,/ })).toBeVisible();
  const id = await createPatient(page, "Conflito QA " + Date.now());
  const other = await page.context().newPage();
  for (const tab of [page, other]) {
    await tab.goto(`/pacientes/${id}/editar`);
    await expect(tab.getByLabel("Profissão")).toBeVisible();
  }
  await other.getByLabel("Profissão").fill("Primeira");
  await other.getByRole("button", { name: "Salvar paciente" }).click();
  await expect(other).toHaveURL("/pacientes/" + id);

  await page.getByLabel("Profissão").fill("Segunda");
  await page.getByRole("button", { name: "Salvar paciente" }).click();
  await expect(page.locator("form p[role=alert]")).toBeVisible();
  await expect(page.getByLabel("Profissão")).toHaveValue("Segunda");
  const saved = await page.request.get("/api/patients/" + id);
  expect((await saved.json()).details.occupation).toBe("Primeira");
});

test("uma clínica não abre o endereço de paciente ou avaliação de outra", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await signIn(page);
  await expect(page.getByRole("heading", { name: /^Olá,/ })).toBeVisible();
  const name = "Sigilo QA " + Date.now();
  const id = await createPatient(page, name);
  const created = await page.request.post("/api/assessments", {
    headers,
    data: { patient_id: id, kind: "postural", mode: "photo" },
  });
  const assessmentPath = "/avaliacoes/" + (await created.json()).id;

  const baseURL = process.env.E2E_BASE_URL;
  const platform = await browser.newContext({ baseURL });
  const admin = await platform.newPage();
  await admin.goto("/");
  await signIn(
    admin,
    "platform@qa.local",
    process.env.E2E_PLATFORM_PASSWORD ?? "",
  );
  await expect(heading(admin, "Gestão de acessos")).toBeVisible();
  const email = `outra${Date.now()}@qa.local`;
  const clinic = await admin.request.post("/api/platform/clinics", {
    headers,
    data: { name: "Outra QA " + Date.now() },
  });
  expect(clinic.status()).toBe(201);
  const member = await admin.request.post("/api/platform/users", {
    headers,
    data: {
      name: "Outra pessoa",
      email,
      clinic_id: (await clinic.json()).id,
      role: "admin",
    },
  });
  expect(member.status()).toBe(201);
  await acceptInvite(admin.request, email, process.env.E2E_PASSWORD!);
  await platform.close();

  const context = await browser.newContext({ baseURL });
  const outsider = await context.newPage();
  await outsider.goto("/pacientes/" + id);
  await signIn(outsider, email);
  await expect(heading(outsider, "Paciente não encontrado")).toBeVisible();
  await outsider.goto(assessmentPath);
  await expect(outsider.locator("p[role=alert]")).toBeVisible();
  await expect(outsider.getByText(name)).toHaveCount(0);
  await context.close();
});

test("trocar de tela leva o teclado ao conteúdo, sem atrapalhar a busca", async ({
  page,
}) => {
  await page.goto("/");
  await signIn(page);
  await expect(page.getByRole("heading", { name: /^Olá,/ })).toBeVisible();
  await menu(page, "ROM").press("Enter");
  await expect(heading(page, "ROM")).toBeVisible();
  await expect(page.locator("#main-content")).toBeFocused();
  const quick = page.getByLabel("Busca rápida de pacientes");
  await quick.pressSequentially("Zz");
  await expect(page).toHaveURL("/pacientes");
  await expect(quick).toBeFocused();
});

test("o paciente do endereço já vem escolhido", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await expect(page.getByRole("heading", { name: /^Olá,/ })).toBeVisible();
  const id = await createPatient(page, "Escolhido QA " + Date.now());
  await page.goto("/pacientes/" + id);
  await page.getByRole("button", { name: "Iniciar protocolo" }).click();
  await expect(page).toHaveURL("/protocolos?paciente=" + id);
  await expect(page.getByLabel("Paciente do protocolo")).toHaveValue(id);
  await page.goBack();
  await page.getByRole("button", { name: "Avaliar paciente" }).click();
  await expect(page.locator("select[name=patient_id]")).toHaveValue(id);
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page).toHaveURL("/pacientes/" + id);
});

test("endereço que não existe mostra aviso com saída", async ({ page }) => {
  await page.goto("/pacientes/00000000-0000-4000-8000-000000000000");
  await signIn(page);
  await expect(heading(page, "Paciente não encontrado")).toBeVisible();
  await page.getByRole("button", { name: "Ver pacientes" }).click();
  await expect(page).toHaveURL("/pacientes");

  await page.goto("/avaliacoes/00000000-0000-4000-8000-000000000000");
  await expect(page.locator("p[role=alert]")).toBeVisible();
  await menu(page, "Início").click();
  await expect(page.getByRole("heading", { name: /^Olá,/ })).toBeVisible();

  expect((await page.goto("/nao-existe"))!.status()).toBe(404);
  await page.getByRole("link", { name: "Ir para o início" }).click();
  await expect(page.getByRole("heading", { name: /^Olá,/ })).toBeVisible();
});

test("alteração não salva segura o menu e o botão voltar", async ({ page }) => {
  await page.goto("/pacientes");
  await signIn(page);
  await expect(heading(page, "Pacientes")).toBeVisible();
  const id = await createPatient(page, "Pendência QA " + Date.now());
  const created = await page.request.post("/api/assessments", {
    headers,
    data: { patient_id: id, kind: "postural", mode: "photo" },
  });
  const assessmentPath = "/avaliacoes/" + (await created.json()).id;
  await page.goto("/pacientes/" + id);
  await page.getByRole("button", { name: /^Abrir avaliação/ }).click();
  await expect(page).toHaveURL(assessmentPath);
  await page.locator("input[type=file]").setInputFiles(process.env.E2E_IMAGE!);
  await page.getByLabel("Conferi o nivelamento da câmera.").check();
  await page.getByLabel("Confirmei a vista anterior.").check();
  await page.getByRole("button", { name: "Analisar e salvar captura" }).click();
  await expect(heading(page, "Resultados da avaliação")).toBeVisible({
    timeout: 60000,
  });

  const notes = page.getByRole("textbox", { name: /^Observações/ });
  await notes.fill("Texto ainda não salvo");
  await expect(menu(page, "Pacientes")).toBeDisabled();
  await menu(page, "Pacientes").click({ force: true });
  await expect(page).toHaveURL(assessmentPath);
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.evaluate(() => history.back());
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(assessmentPath);
    await expect(notes).toHaveValue("Texto ainda não salvo");
  }

  await page.getByRole("button", { name: "Salvar observações" }).click();
  await expect(menu(page, "Pacientes")).toBeEnabled();
  await menu(page, "Pacientes").click();
  await expect(page).toHaveURL("/pacientes");
  await page.goto(assessmentPath);
  await expect(notes).toHaveValue("Texto ainda não salvo");
});

test("outra pessoa no mesmo aparelho não cai na tela da anterior", async ({
  page,
}) => {
  await page.goto("/");
  await signIn(page);
  await expect(page.getByRole("heading", { name: /^Olá,/ })).toBeVisible();
  const id = await createPatient(page, "Troca QA " + Date.now());
  await page.goto("/pacientes/" + id);
  await expect(heading(page, "Histórico de avaliações")).toBeVisible();
  // Sem leitura em andamento: a sessão só cai no próximo clique.
  await page.waitForLoadState("networkidle");
  await page.context().clearCookies();
  await menu(page, "ROM").click();
  await signIn(
    page,
    "platform@qa.local",
    process.env.E2E_PLATFORM_PASSWORD ?? "",
  );
  await expect(heading(page, "Gestão de acessos")).toBeVisible();
  await expect(page).toHaveURL("/plataforma");
});

test("administração da plataforma tem endereços próprios e separados da clínica", async ({
  page,
  browser,
}) => {
  await page.goto("/plataforma/clinicas");
  await signIn(
    page,
    "platform@qa.local",
    process.env.E2E_PLATFORM_PASSWORD ?? "",
  );
  await expect(heading(page, "Clínicas")).toBeVisible();
  await expect(page).toHaveTitle("Clínicas · KINUA");
  await page.getByRole("link", { name: "Auditoria", exact: true }).click();
  await expect(page).toHaveURL("/plataforma/auditoria");
  await expect(heading(page, "Auditoria administrativa")).toBeVisible();
  await page.reload();
  await expect(heading(page, "Auditoria administrativa")).toBeVisible();
  await page.goBack();
  await expect(heading(page, "Clínicas")).toBeVisible();

  // Cada perfil só abre a própria área, mesmo digitando o endereço da outra.
  await page.goto("/pacientes");
  await expect(page).toHaveURL("/plataforma");
  const context = await browser.newContext({
    baseURL: process.env.E2E_BASE_URL,
  });
  const clinic = await context.newPage();
  await clinic.goto("/plataforma/usuarios");
  await signIn(clinic);
  await expect(clinic.getByRole("heading", { name: /^Olá,/ })).toBeVisible();
  await expect(clinic).toHaveURL("/");
  await context.close();
});

test("a busca de paciente não vai para o endereço", async ({ page }) => {
  await page.goto("/rom");
  await signIn(page);
  await expect(heading(page, "ROM")).toBeVisible();
  const quick = page.getByLabel("Busca rápida de pacientes");
  await quick.pressSequentially("Zzz inexistente");
  await expect(page).toHaveURL("/pacientes");
  await expect(quick).toHaveValue("Zzz inexistente");
  await expect(heading(page, "Nenhum resultado")).toBeVisible();
});
