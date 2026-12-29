// O que acontece quando algo interrompe a pessoa no pior momento: a rede cai, a
// resposta se perde, o acesso é suspenso ou a leitura chega depois da troca.
import {
  test,
  expect,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import { acceptInvite } from "./emails";

const PASSWORD = "uma-frase-ficticia-1";
const headers = {
  "X-Requested-With": "Biometria",
  Origin: process.env.E2E_BASE_URL ?? "",
};

test.beforeEach(({ page }) => {
  test.skip(
    process.env.E2E_ISOLATED !== "1" || !process.env.E2E_PASSWORD,
    "Requires isolated QA",
  );
  test.setTimeout(120000);
  page.setDefaultTimeout(15000);
});

const press = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).click();

async function signIn(page: Page, email: string) {
  await page.goto("/");
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(PASSWORD);
  await press(page, "Entrar na plataforma");
}

async function send(api: APIRequestContext, path: string, data: object = {}) {
  const reply = await api.post("/api/" + path, { headers, data });
  expect(reply.ok(), path + " " + (await reply.text())).toBe(true);
  return reply.json();
}
const read = async (api: APIRequestContext, path: string) =>
  (await api.get("/api/" + path)).json();

const asPlatform = (api: APIRequestContext) =>
  send(api, "auth/login", {
    email: "platform@qa.local",
    password: process.env.E2E_PLATFORM_PASSWORD,
  });

/** Clínica nova com esta pessoa. Devolve o código do vínculo. */
async function newClinic(api: APIRequestContext, name: string, email: string) {
  await asPlatform(api);
  const { id } = await send(api, "platform/clinics", { name });
  const member = await send(api, "platform/users", {
    name: "Fisio Fictício",
    email,
    role: "admin",
    clinic_id: id,
  });
  return member.id as string;
}

async function photoAssessment(page: Page) {
  await press(page, "Avaliar paciente");
  await press(page, "Iniciar captura");
  await page.locator("input[type=file]").setInputFiles(process.env.E2E_IMAGE!);
  await page.getByLabel("Conferi o nivelamento da câmera.").check();
  await page.getByLabel("Confirmei a vista anterior.").check();
  await press(page, "Analisar e salvar captura");
  await expect(
    page.getByRole("heading", { name: "Resultados da avaliação" }),
  ).toBeVisible({ timeout: 60000 });
  return new URL(page.url()).pathname.split("/").pop()!;
}

test("a rede cai no cadastro e na conclusão: repetir não duplica nem perde texto", async ({
  page,
  request,
  context,
}) => {
  const email = `rede${Date.now()}@qa.local`;
  await newClinic(request, `Clínica Rede ${Date.now()}`, email);
  await acceptInvite(request, email, PASSWORD);
  await signIn(page, email);
  await expect(page.getByRole("heading", { name: /^Olá,/ })).toBeVisible();

  // O servidor grava, mas a resposta não chega.
  const lose = async (method: string, address: RegExp) => {
    let lost = false;
    await page.route(address, async (route) => {
      if (lost || route.request().method() !== method) return route.continue();
      lost = true;
      await route.fetch();
      await route.abort("connectionreset");
    });
    return () => lost;
  };
  const noAnswer = page.getByText("Não foi possível conectar ao servidor");

  const lostRegistration = await lose("POST", /\/api\/patients$/);
  await page.goto("/pacientes/novo");
  await page.getByLabel("Nome completo").fill("Rede Fictícia");
  await page.getByLabel("Data de nascimento").fill("1991-03-11");
  await press(page, "Cadastrar paciente");
  await expect(noAnswer).toBeVisible();
  expect(lostRegistration()).toBe(true);
  await press(page, "Cadastrar paciente");
  await expect(
    page.getByRole("heading", { name: "Rede Fictícia", exact: true }),
  ).toBeVisible();
  expect((await read(page.request, "dashboard")).patients).toBe(1);

  const id = await photoAssessment(page);
  const notes = page.getByRole("textbox", { name: "Observações" });

  // Sem rede de verdade: nada é dado como salvo.
  await context.setOffline(true);
  await notes.fill("Primeira parte.");
  await press(page, "Salvar observações");
  await expect(noAnswer).toBeVisible();
  await expect(page.getByText("Observações salvas.")).toHaveCount(0);
  await context.setOffline(false);
  expect((await read(page.request, "assessments/" + id)).notes).toBe("");

  await lose("PATCH", /\/api\/assessments\/[^/]+$/);
  await press(page, "Salvar observações");
  await expect(noAnswer).toBeVisible();
  await expect(notes).toHaveValue("Primeira parte.");
  await press(page, "Salvar observações");
  await expect(page.getByText("Observações salvas.")).toBeVisible();

  for (const finding of await page.locator(".finding").all()) {
    await finding.locator("summary").click();
    await finding.getByRole("button", { name: "Confirmar medida" }).click();
    await expect(finding.locator("summary")).toContainText("Confirmado");
  }
  await notes.fill("Primeira parte. Segunda parte.");
  await page
    .getByLabel("Conclusão profissional", { exact: true })
    .fill("Conclusão depois da queda.");
  await press(page, "Concluir avaliação");
  await expect(page.locator(".assessment-heading")).toContainText("Concluída");
  const download = page.waitForEvent("download");
  await press(page, "Baixar relatório PDF");
  await download;
  expect(await read(page.request, "assessments/" + id)).toMatchObject({
    status: "completed",
    notes: "Primeira parte. Segunda parte.",
    conclusion: "Conclusão depois da queda.",
  });
  expect(await read(page.request, "dashboard")).toMatchObject({
    patients: 1,
    assessments: 1,
  });
});

test("resposta perdida no salvamento automático não trava o texto seguinte", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("E-mail", { exact: true }).fill(process.env.E2E_EMAIL!);
  await page
    .getByLabel("Senha", { exact: true })
    .fill(process.env.E2E_PASSWORD!);
  await press(page, "Entrar na plataforma");
  await expect(page.getByRole("heading", { name: /^Olá,/ })).toBeVisible();
  await send(page.request, "patients", {
    name: "Roteiro Fictício " + Date.now(),
    birth_date: "1990-01-01",
  });
  await page.getByRole("link", { name: "Protocolos", exact: true }).click();
  await page.getByRole("combobox", { name: /^Categoria/ }).selectOption("knee");
  await press(page, "Iniciar protocolo");
  const conclusion = page.getByRole("textbox", {
    name: "Conclusão do protocolo",
  });
  await expect(conclusion).toBeVisible();
  const id = new URL(page.url()).pathname.split("/").pop()!;
  let lost = false;
  await page.route("**/api/assessments/*", async (route) => {
    if (lost || route.request().method() !== "PATCH") return route.continue();
    lost = true;
    await route.fetch();
    await route.abort("connectionreset");
  });
  await conclusion.fill("Primeira parte.");
  await expect(
    page.getByText("Não foi possível conectar ao servidor"),
  ).toBeVisible();
  await conclusion.fill("Primeira parte. Segunda parte.");
  await expect
    .poll(
      async () =>
        (await read(page.request, "assessments/" + id)).conclusion as string,
    )
    .toBe("Primeira parte. Segunda parte.");
  await expect(page.getByText(/outra janela/)).toHaveCount(0);
});

test("suspensa numa clínica: o rascunho não é gravado nem passa para a outra", async ({
  page,
  request,
}) => {
  const suffix = Date.now();
  const email = `suspensa${suffix}@qa.local`;
  const [north, south] = [`Norte S ${suffix}`, `Sul S ${suffix}`];
  const member = await newClinic(request, north, email);
  await acceptInvite(request, email, PASSWORD);
  await newClinic(request, south, email);
  await signIn(page, email);
  await press(page, `Aceitar convite de ${south}`);
  await press(page, north);
  await expect(page.locator(".topbar")).toContainText(north);
  await page.getByRole("link", { name: "Protocolos", exact: true }).click();
  const patient = await send(page.request, "patients", {
    name: `Ana Norte ${suffix}`,
    birth_date: "1990-01-01",
  });
  const { versions } = await read(page.request, "protocols");
  const { assessment_id: id } = await send(
    page.request,
    "assessment-protocols",
    { patient_id: patient.id, version_id: versions[0].id },
  );
  await page.goto("/avaliacoes/" + id);
  const conclusion = page.getByRole("textbox", {
    name: "Conclusão do protocolo",
  });
  await conclusion.fill("Rascunho salvo.");
  await expect
    .poll(
      async () => (await read(page.request, "assessments/" + id)).conclusion,
    )
    .toBe("Rascunho salvo.");

  await asPlatform(request);
  const suspended = await request.patch("/api/platform/users/" + member, {
    headers,
    data: { is_active: false },
  });
  expect(suspended.ok()).toBe(true);
  await conclusion.fill("Texto digitado depois da suspensão.");
  await expect(page.getByLabel("Senha", { exact: true })).toBeVisible();

  await signIn(page, email);
  await expect(page.locator(".topbar")).toContainText(south);
  await expect(page.locator("body")).not.toContainText("depois da suspensão");
  expect((await page.request.get("/api/assessments/" + id)).status()).toBe(404);
  expect(await read(page.request, "dashboard")).toMatchObject({
    patients: 0,
    assessments: 0,
  });
  await asPlatform(request);
  const back = await request.patch("/api/platform/users/" + member, {
    headers,
    data: { is_active: true },
  });
  expect(back.ok()).toBe(true);
  await page.goto("/");
  await press(page, "Trocar de clínica");
  await press(page, north);
  await expect(page.locator(".topbar")).toContainText(north);
  expect((await read(page.request, "assessments/" + id)).conclusion).toBe(
    "Rascunho salvo.",
  );
});

test("leitura atrasada de uma clínica não aparece depois da troca", async ({
  page,
  request,
}) => {
  const suffix = Date.now();
  const email = `atraso${suffix}@qa.local`;
  const [north, south] = [`Norte A ${suffix}`, `Sul A ${suffix}`];
  await newClinic(request, north, email);
  await acceptInvite(request, email, PASSWORD);
  await newClinic(request, south, email);
  await page.addInitScript((clinic) => {
    const seen = window as unknown as { leaked: boolean };
    seen.leaked = false;
    new MutationObserver(() => {
      const top = document.querySelector(".topbar")?.textContent ?? "";
      const all = document.body?.textContent ?? "";
      if (top.includes(clinic) && all.includes("Atrasada do Norte"))
        seen.leaked = true;
    }).observe(document, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  }, south);
  await signIn(page, email);
  await press(page, `Aceitar convite de ${south}`);
  await press(page, north);
  await expect(page.locator(".topbar")).toContainText(north);
  await send(page.request, "patients", {
    name: "Atrasada do Norte",
    birth_date: "1990-01-01",
  });

  // A resposta fica pronta na clínica Norte e só é entregue com a Sul aberta.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let waiting = 0;
  let armed = true;
  await page.route(/\/api\/(patients\/search|dashboard)$/, async (route) => {
    if (!armed) return route.continue();
    const response = await route.fetch();
    waiting++;
    await held;
    await route.fulfill({ response }).catch(() => {});
  });
  await page.getByRole("link", { name: "Pacientes", exact: true }).click();
  await expect.poll(() => waiting).toBeGreaterThan(0);
  armed = false;
  await press(page, "Trocar de clínica");
  await press(page, south);
  await expect(page.locator(".topbar")).toContainText(south);
  release();
  await page.getByRole("link", { name: "Pacientes", exact: true }).click();
  await page.waitForLoadState("networkidle");
  await page.getByRole("link", { name: "Início", exact: true }).click();
  await page.waitForLoadState("networkidle");
  await expect(page.locator("body")).not.toContainText("Atrasada do Norte");
  expect(await page.evaluate("leaked")).toBe(false);
});

test("prévia da câmera: nada sai do aparelho até salvar, e o microfone fica fechado", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Câmera de teste só no Chrome");
  await page.addInitScript(() => {
    const seen = window as unknown as { asked: MediaStreamConstraints[] };
    seen.asked = [];
    const devices = navigator.mediaDevices;
    const real = devices.getUserMedia.bind(devices);
    devices.getUserMedia = (wanted) => {
      seen.asked.push(wanted!);
      return real(wanted);
    };
  });
  await page.goto("/");
  await page.getByLabel("E-mail", { exact: true }).fill(process.env.E2E_EMAIL!);
  await page
    .getByLabel("Senha", { exact: true })
    .fill(process.env.E2E_PASSWORD!);
  await press(page, "Entrar na plataforma");
  await expect(page.getByRole("heading", { name: /^Olá,/ })).toBeVisible();
  const patient = await send(page.request, "patients", {
    name: "Prévia Fictícia " + Date.now(),
    birth_date: "1990-01-01",
  });
  const { id } = await send(page.request, "assessments", {
    patient_id: patient.id,
  });
  await page.goto("/avaliacoes/" + id);
  const sent: string[] = [];
  page.on("request", (asked) => {
    const own = asked.url().startsWith(process.env.E2E_BASE_URL!);
    if (!own && !/^(blob|data):/.test(asked.url())) sent.push(asked.url());
    // Avisar que a pessoa está usando não leva conteúdo.
    if (asked.method() !== "GET" && !asked.url().endsWith("/session/keep"))
      sent.push(asked.method() + " " + asked.url());
  });
  await page.getByRole("button", { name: "Abrir câmera", exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (document.querySelector("video")?.readyState ?? 0) >= 2,
      ),
    )
    .toBe(true);
  await page.waitForTimeout(2000);
  expect(sent).toEqual([]);
  const asked = (await page.evaluate("asked")) as MediaStreamConstraints[];
  expect(asked.map(({ audio }) => audio)).toEqual([false]);
  expect((await read(page.request, "assessments/" + id)).analyses).toEqual([]);
});
