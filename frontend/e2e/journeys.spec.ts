// As jornadas do plano de testes: do convite ao laudo, o retorno, o vídeo, a
// pessoa que atende em duas clínicas e o computador usado por duas pessoas.
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import {
  test,
  expect,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import { acceptInvite, inviteLink } from "./emails";
import { appCode } from "./totp";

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
  test.setTimeout(150000);
  page.setDefaultTimeout(15000);
});

const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { name, exact: typeof name === "string" });
const press = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).click();

async function signIn(page: Page, email: string) {
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(PASSWORD);
  await press(page, "Entrar na plataforma");
}

async function create(api: APIRequestContext, path: string, data: object) {
  const reply = await api.post("/api/" + path, { headers, data });
  expect(reply.status(), await reply.text()).toBe(201);
  return reply.json();
}
const read = async (api: APIRequestContext, path: string) =>
  (await api.get("/api/" + path)).json();

/** Clínica nova com o convite já enviado para esta pessoa. */
async function newClinic(api: APIRequestContext, name: string, email: string) {
  await api.post("/api/auth/login", {
    headers,
    data: {
      email: "platform@qa.local",
      password: process.env.E2E_PLATFORM_PASSWORD,
    },
  });
  const { id } = await create(api, "platform/clinics", { name });
  await create(api, "platform/users", {
    name: "Fisio Fictício",
    email,
    role: "admin",
    clinic_id: id,
  });
}

async function register(page: Page, name: string, complaint: string) {
  await page.goto("/pacientes/novo");
  await page.getByLabel("Nome completo").fill(name);
  await page.getByLabel("Data de nascimento").fill("1991-03-11");
  await page.getByLabel("Queixa principal").fill(complaint);
  await press(page, "Cadastrar paciente");
  await expect(heading(page, name)).toBeVisible();
  return page.url().split("/").pop()!;
}

/** Da ficha aberta até os resultados da foto. Devolve o código da avaliação. */
async function assessPhoto(page: Page) {
  await press(page, "Avaliar paciente");
  await press(page, "Iniciar captura");
  await page.locator("input[type=file]").setInputFiles(process.env.E2E_IMAGE!);
  await page.getByLabel("Conferi o nivelamento da câmera.").check();
  await page.getByLabel("Confirmei a vista anterior.").check();
  await press(page, "Analisar e salvar captura");
  await expect(heading(page, "Resultados da avaliação")).toBeVisible({
    timeout: 60000,
  });
  return new URL(page.url()).pathname.split("/").pop()!;
}

async function reviewAndConclude(page: Page, note: string, conclusion: string) {
  const findings = page.locator(".finding");
  await expect(findings.first()).toBeVisible();
  for (const finding of await findings.all()) {
    await finding.locator("summary").click();
    await finding.getByLabel("Observação do fisioterapeuta").fill(note);
    await finding.getByRole("button", { name: "Confirmar medida" }).click();
    await expect(finding.locator("summary")).toContainText("Confirmado");
  }
  await page
    .getByLabel("Conclusão profissional", { exact: true })
    .fill(conclusion);
  await press(page, "Concluir avaliação");
  await expect(page.locator(".assessment-heading")).toContainText("Concluída");
}

/** Texto do laudo baixado, em uma linha só. */
async function reportText(page: Page) {
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar relatório PDF" }).click();
  const script =
    "import sys, pypdf; print(' '.join(p.extract_text() for p in pypdf.PdfReader(sys.argv[1]).pages))";
  return execFileSync(
    process.env.E2E_PYTHON ?? "python3",
    ["-c", script, await (await download).path()],
    { encoding: "utf8", env: { ...process.env, PYTHONIOENCODING: "utf-8" } },
  ).replace(/\s+/g, " ");
}

/** Medidas gravadas, como o laudo as escreve. */
const written = (assessment: {
  analyses: { measurements: { value: number | null; unit: string }[] }[];
}) =>
  assessment.analyses[0].measurements
    .filter(({ value }) => value !== null)
    .map(({ value, unit }) => `${value!.toFixed(1)} ${unit}`);

test("primeiro atendimento: do convite ao laudo e ao histórico", async ({
  page,
  request,
}) => {
  const suffix = Date.now();
  const email = `primeiro${suffix}@qa.local`;
  await newClinic(request, `Clínica Nova ${suffix}`, email);

  await page.goto(await inviteLink(request, email));
  await page.getByLabel("Seu nome").fill("Fisio Primeiro");
  await page.getByLabel("Nova senha").fill(PASSWORD);
  await press(page, "Criar senha e aceitar");
  await page.getByRole("link", { name: "Entrar" }).click();
  await signIn(page, email);
  await page.getByRole("link", { name: "Configurações", exact: true }).click();
  await press(page, "Já tenho o aplicativo");
  const secret = await page.locator(".setup-key").innerText();
  await page.getByLabel("Código do aplicativo").fill(appCode(secret));
  await press(page, "Ligar verificação");
  await press(page, "Já guardei");
  expect((await read(page.request, "dashboard")).patients).toBe(0);

  const name = `Ana Fictícia ${suffix}`;
  const patient = await register(page, name, "Queixa inventada para o teste.");
  const id = await assessPhoto(page);
  await reviewAndConclude(page, "Nota da revisão.", "Conclusão da jornada.");

  const report = await reportText(page);
  const saved = await read(page.request, "assessments/" + id);
  expect(written(saved).length).toBeGreaterThan(0);
  for (const text of [
    name,
    "Fisio Primeiro",
    "Estado: Concluída",
    "Captura · Anterior",
    "Nota da revisão.",
    "Conclusão da jornada.",
    ...written(saved),
  ])
    expect(report).toContain(text);

  await press(page, "Sair");
  await signIn(page, email);
  // O código que ligou a verificação já foi usado: vale o seguinte.
  await page.getByLabel("Código do aplicativo").fill(appCode(secret, 1));
  await press(page, "Confirmar");
  await expect(heading(page, /^Olá,/)).toBeVisible();
  await page.goto("/pacientes/" + patient);
  const rows = page.locator("table").first().locator("tbody tr");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("Concluída");
  await rows.getByRole("button").first().click();
  await expect(page).toHaveURL("/avaliacoes/" + id);
  await expect(
    page.getByRole("textbox", { name: "Conclusão profissional" }),
  ).toHaveValue("Conclusão da jornada.");
  expect(await read(page.request, "dashboard")).toMatchObject({
    patients: 1,
    assessments: 1,
  });
});

test("retorno do paciente: compara as visitas e o primeiro laudo não muda", async ({
  page,
  request,
}) => {
  const suffix = Date.now();
  const email = `retorno${suffix}@qa.local`;
  await newClinic(request, `Clínica Retorno ${suffix}`, email);
  await acceptInvite(request, email, PASSWORD);
  await page.goto("/");
  await signIn(page, email);
  await expect(heading(page, /^Olá,/)).toBeVisible();
  const patient = await register(page, `Ana Retorno ${suffix}`, "Queixa.");
  const first = await assessPhoto(page);
  await reviewAndConclude(page, "Nota um.", "Conclusão da primeira visita.");
  const before = {
    saved: await read(page.request, "assessments/" + first),
    report: await reportText(page),
  };

  await page.goto("/pacientes/" + patient);
  // A segunda visita tem outra pose: há diferença de verdade para conferir.
  const { analyses } = before.saved;
  const second = await create(page.request, "assessments", {
    patient_id: patient,
  });
  const photo = await page.request.get("/api/media/" + analyses[0].media_id);
  const media = await page.request.post(`/api/assessments/${second.id}/media`, {
    headers,
    multipart: {
      file: {
        name: "visita.jpg",
        mimeType: "image/jpeg",
        buffer: await photo.body(),
      },
      view: "anterior",
    },
  });
  expect(media.status()).toBe(201);
  const landmarks = analyses[0].frames[0].landmarks.map(
    (point: { name: string; y: number }) =>
      point.name === "left_shoulder" ? { ...point, y: point.y + 0.03 } : point,
  );
  const after = await create(page.request, `assessments/${second.id}/analyze`, {
    media_id: (await media.json()).id,
    landmarks,
    provider: analyses[0].provider,
    provider_version: analyses[0].provider_version,
    camera_level_confirmed: true,
    view_confirmed: true,
  });

  await page.reload();
  await press(page, "Selecionar capturas");
  const choose = (name: RegExp) => page.getByRole("combobox", { name });
  await choose(/^Avaliação A/).selectOption(analyses[0].id);
  await choose(/^Avaliação B/).selectOption(after.analyses[0].id);
  await press(page, "Comparar medidas");
  const shoulders = page
    .getByRole("row")
    .filter({ hasText: "Inclinação aparente dos ombros" });
  const value = (assessment: typeof after) =>
    assessment.analyses[0].measurements.find(
      ({ label }: { label: string }) =>
        label === "Inclinação aparente dos ombros",
    ).value as number;
  const [a, b] = [value(before.saved), value(after)];
  expect(Math.abs(b - a)).toBeGreaterThan(1);
  const compared = await read(
    page.request,
    `comparisons?a=${analyses[0].id}&b=${after.analyses[0].id}`,
  );
  const line = compared.measurements.find(
    ({ label }: { label: string }) =>
      label === "Inclinação aparente dos ombros",
  );
  expect(line).toMatchObject({ a, b });
  expect(line.difference).toBeCloseTo(b - a, 3);
  await expect(shoulders).toHaveCount(1);
  await expect(page.locator(".comparison-panel")).not.toContainText(
    /melhorou|piorou|evoluiu bem/i,
  );

  await page.goto("/avaliacoes/" + first);
  await expect(page.locator(".assessment-heading")).toContainText("Concluída");
  expect(await read(page.request, "assessments/" + first)).toEqual(
    before.saved,
  );
  const plain = (text: string) =>
    text.replace(/(Gerado|Emitido)[^.]*?\d{2}:\d{2}(:\d{2})?/g, "");
  expect(plain(await reportText(page))).toBe(plain(before.report));
});

test("vídeo enviado: fila, série, revisão e laudo da pessoa certa", async ({
  page,
  request,
}, info) => {
  const suffix = Date.now();
  const email = `video${suffix}@qa.local`;
  await newClinic(request, `Clínica Vídeo ${suffix}`, email);
  await acceptInvite(request, email, PASSWORD);
  const clip = info.outputPath("movimento.mp4");
  execFileSync("ffmpeg", [
    ...["-loglevel", "error", "-y", "-loop", "1"],
    ...["-i", process.env.E2E_IMAGE!, "-t", "10", "-r", "15"],
    ...["-vf", "scale=640:-2,format=yuv420p", clip],
  ]);

  await page.goto("/");
  await signIn(page, email);
  await expect(heading(page, /^Olá,/)).toBeVisible();
  // Outra pessoa na mesma clínica: nada do Bruno pode ir para a ficha dela.
  const other = await create(page.request, "patients", {
    name: `Ana Fictícia ${suffix}`,
    birth_date: "1990-01-01",
  });
  const name = `Bruno Fictício ${suffix}`;
  const patient = await register(page, name, "Queixa inventada.");
  await press(page, "Avaliar paciente");
  await page
    .getByRole("combobox", { name: "Modo", exact: true })
    .selectOption("video");
  await page
    .getByRole("combobox", { name: "Protocolo", exact: true })
    .selectOption("bilateral_squat");
  await press(page, "Iniciar captura");
  await page.locator("input[type=file]").setInputFiles({
    name: "movimento.mp4",
    mimeType: "video/mp4",
    buffer: await readFile(clip),
  });
  await page.getByLabel("Conferi a câmera fixa e nivelada.").check();
  await page.getByLabel("Confirmei o plano do movimento.").check();
  await press(page, "Processar vídeo");
  await expect(heading(page, "Vídeo e medidas sincronizados")).toBeVisible({
    timeout: 90000,
  });
  const id = new URL(page.url()).pathname.split("/").pop()!;
  await reviewAndConclude(page, "Nota do vídeo.", "Conclusão do vídeo.");

  const jobs = await read(page.request, `assessments/${id}/jobs`);
  expect(jobs.map(({ state }: { state: string }) => state)).toEqual([
    "succeeded",
  ]);
  const saved = await read(page.request, "assessments/" + id);
  expect(saved).toMatchObject({
    patient_id: patient,
    protocol: "bilateral_squat",
  });
  expect(saved.analyses).toHaveLength(1);
  // 10 segundos a 5 quadros por segundo, em ordem e sem repetir.
  const series: { timestamp_ms: number }[] = await read(
    page.request,
    `analyses/${saved.analyses[0].id}/series`,
  );
  const times = series.map((frame) => frame.timestamp_ms);
  expect(times.length).toBeGreaterThanOrEqual(49);
  expect(times).toEqual([...new Set(times)].sort((a, b) => a - b));
  expect(times.at(-1)).toBeGreaterThan(9500);

  await page.goto("/pacientes/" + patient);
  await page
    .getByRole("button", { name: `Abrir avaliação de ${name}` })
    .click();
  const report = await reportText(page);
  for (const text of [
    name,
    "Protocolo: Agachamento bilateral",
    "Conclusão do vídeo.",
    ...written(saved),
  ])
    expect(report).toContain(text);
  expect(await read(page.request, `patients/${other.id}/assessments`)).toEqual(
    [],
  );
});

test("trocar de clínica: pacientes de mesmo nome não se misturam", async ({
  page,
  request,
}) => {
  const suffix = Date.now();
  const email = `troca${suffix}@qa.local`;
  const [north, south] = [`Norte ${suffix}`, `Sul ${suffix}`];
  await newClinic(request, north, email);
  await acceptInvite(request, email, PASSWORD);
  await newClinic(request, south, email);
  const name = `Ana Homônima ${suffix}`;
  const choose = async (clinic: string) => {
    await page.getByRole("button", { name: clinic, exact: true }).click();
    await expect(page.locator(".topbar")).toContainText(clinic);
  };

  // Anota se a tela já da outra clínica ainda mostra algo da primeira.
  await page.addInitScript((clinic) => {
    const seen = window as unknown as { leaked: boolean };
    seen.leaked = false;
    new MutationObserver(() => {
      const top = document.querySelector(".topbar")?.textContent ?? "";
      const all = document.body?.textContent ?? "";
      if (top.includes(clinic) && all.includes("Queixa do Norte"))
        seen.leaked = true;
    }).observe(document, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  }, south);

  await page.goto("/");
  await signIn(page, email);
  await press(page, `Aceitar convite de ${south}`);
  await choose(north);
  const inNorth = await register(page, name, "Queixa do Norte");
  const before = await read(page.request, "dashboard");
  await expect(page.getByText("Queixa do Norte")).toBeVisible();

  await press(page, "Trocar de clínica");
  await choose(south);
  expect(await page.evaluate("leaked")).toBe(false);
  await expect(page.getByText("Queixa do Norte")).toHaveCount(0);
  expect((await page.request.get("/api/patients/" + inNorth)).status()).toBe(
    404,
  );
  await register(page, name, "Queixa do Sul");
  const id = await assessPhoto(page);
  await reviewAndConclude(page, "Nota do Sul.", "Conclusão do Sul.");
  expect(await reportText(page)).toContain("Conclusão do Sul.");
  await page.getByRole("link", { name: "Pacientes", exact: true }).click();
  await expect(page.getByRole("row").filter({ hasText: name })).toHaveCount(1);

  await press(page, "Trocar de clínica");
  await choose(north);
  expect(await read(page.request, "dashboard")).toEqual(before);
  for (const path of [`assessments/${id}`, `assessments/${id}/report`])
    expect((await page.request.get("/api/" + path)).status()).toBe(404);
  await page.getByRole("link", { name: "Pacientes", exact: true }).click();
  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row).toHaveCount(1);
  await row.getByRole("button", { name: "Abrir", exact: true }).click();
  await expect(page.getByText("Queixa do Norte")).toBeVisible();
  await expect(page.getByText("Queixa do Sul")).toHaveCount(0);
  await expect(
    page.getByText("Inicie uma avaliação para registrar"),
  ).toBeVisible();
});

test("computador compartilhado: nada do primeiro profissional fica para o segundo", async ({
  page,
  request,
}) => {
  const suffix = Date.now();
  const [first, second] = [`um${suffix}@qa.local`, `dois${suffix}@qa.local`];
  for (const email of [first, second]) {
    await newClinic(request, `Clínica de ${email}`, email);
    await acceptInvite(request, email, PASSWORD);
  }
  const photos = new Set<string>();
  page.on("request", (sent) => {
    if (sent.url().includes("/api/media/")) photos.add(sent.url());
  });

  await page.goto("/");
  await signIn(page, first);
  await expect(heading(page, /^Olá,/)).toBeVisible();
  const name = `Sigilosa Fictícia ${suffix}`;
  const patient = await register(page, name, "Queixa sigilosa");
  const id = await assessPhoto(page);
  await page.getByLabel("Observações", { exact: true }).fill("Nota sigilosa");
  await press(page, "Salvar observações");
  await expect(page.locator(".result-image canvas")).toBeVisible();
  await page.goto("/pacientes/" + patient);
  await expect(page.getByText("Queixa sigilosa")).toBeVisible();

  const clean = async () => {
    await page.waitForLoadState("networkidle");
    const left = await page.evaluate(async () => {
      const cached = await Promise.all(
        (await caches.keys()).map(async (key) =>
          (await (await caches.open(key)).keys()).map(({ url }) => url),
        ),
      );
      return [
        document.documentElement.outerHTML,
        JSON.stringify({ ...localStorage }),
        JSON.stringify({ ...sessionStorage }),
        ...cached.flat().filter((url) => url.includes("/api/")),
        ...(await indexedDB.databases()).map((base) => "base " + base.name),
      ].join("\n");
    });
    expect(left).not.toMatch(/sigilosa|\/api\/media|base /i);
    await expect(page.locator(".result-image")).toHaveCount(0);
  };

  await press(page, "Sair");
  await expect(page.getByLabel("Senha", { exact: true })).toBeVisible();
  await clean();
  for (let step = 0; step < 3; step++) {
    await page.goBack();
    await expect(page.getByLabel("Senha", { exact: true })).toBeVisible();
    await clean();
  }

  await signIn(page, second);
  await expect(page.getByLabel("Senha", { exact: true })).toHaveCount(0);
  await clean();
  for (const path of [`/pacientes/${patient}`, `/avaliacoes/${id}`]) {
    await page.goto(path);
    await expect(page.getByText(/não encontrad/).first()).toBeVisible();
    await clean();
  }
  // Pelo navegador, e não só pela rede: o cache também não pode devolver a foto.
  expect(photos.size).toBeGreaterThan(0);
  for (const url of photos)
    expect(
      await page.evaluate(
        async (address) => (await fetch(address)).status,
        url,
      ),
    ).toBe(404);
});
