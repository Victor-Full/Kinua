// Ataques de ponta a ponta contra o sistema rodando, como quem está na
// internet: sem sessão, com a sessão de outra clínica, ou por um site malicioso.
import { createServer, type Server } from "node:http";
import { connect } from "node:net";
import type { AddressInfo } from "node:net";
import { readFile } from "node:fs/promises";
import {
  test,
  expect,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import { acceptInvite, inviteLink, resetLink } from "./emails";
import { appCode } from "./totp";

const BASE = process.env.E2E_BASE_URL ?? "";
const PASSWORD = process.env.E2E_PASSWORD!;
const headers = { "X-Requested-With": "Biometria", Origin: BASE };
const NOBODY = "00000000-0000-4000-8000-000000000000";

/** Cargas clássicas de XSS, inclusive as que tentam sair de atributo e de JSON. */
const PAYLOADS = [
  "<script>window.pwned=1</script>",
  '"><img src=x onerror=window.pwned=1>',
  "<svg/onload=window.pwned=1>",
  "</script><script>window.pwned=1</script>",
  "javascript:window.pwned=1",
  "{{constructor.constructor('window.pwned=1')()}}",
  // Não executa nada: tenta empurrar os botões para fora da tela.
  "W".repeat(110),
];

test.beforeEach(({ page }) => {
  test.skip(
    process.env.E2E_ISOLATED !== "1" || !process.env.E2E_PASSWORD,
    "Requires isolated QA",
  );
  page.setDefaultTimeout(12000);
});

async function login(
  api: APIRequestContext,
  email = process.env.E2E_EMAIL!,
  password = PASSWORD,
) {
  const reply = await api.post("/api/auth/login", {
    headers,
    data: { email, password },
  });
  expect(reply.status()).toBe(200);
  return reply;
}

async function create(api: APIRequestContext, path: string, data: object) {
  const reply = await api.post("/api/" + path, { headers, data });
  expect(reply.status(), await reply.text()).toBe(201);
  return reply.json();
}

const newPatient = (api: APIRequestContext, name: string) =>
  create(api, "patients", { name, birth_date: "1990-01-01" });

/** Paciente, avaliação e foto da clínica principal. */
async function record(api: APIRequestContext, name: string) {
  const patient = await newPatient(api, name);
  const assessment = await create(api, "assessments", {
    patient_id: patient.id,
    mode: "photo",
  });
  const media = await api.post(`/api/assessments/${assessment.id}/media`, {
    headers,
    multipart: {
      view: "anterior",
      file: {
        name: "foto.jpg",
        mimeType: "image/jpeg",
        buffer: await readFile(process.env.E2E_IMAGE!),
      },
    },
  });
  expect(media.status(), await media.text()).toBe(201);
  return { patient, assessment, media: await media.json() };
}

/** Pedido escrito à mão: navegadores e bibliotecas corrigem o que é malformado. */
function raw(text: string): Promise<string> {
  const { hostname, port } = new URL(BASE);
  return new Promise((resolve, reject) => {
    let reply = "";
    const socket = connect(Number(port), hostname, () => socket.write(text));
    socket.setTimeout(3000, () => socket.destroy());
    socket.on("data", (part) => (reply += part));
    socket.on("close", () => resolve(reply));
    socket.on("error", reject);
  });
}
const rawGet = (path: string, extra = "") =>
  raw(
    `GET ${path} HTTP/1.1\r\nHost: ${new URL(BASE).host}\r\n${extra}Connection: close\r\n\r\n`,
  );

/** Outro site, em outra origem, aberto no navegador da vítima. */
async function evilSite(html: string) {
  const server: Server = createServer((_, response) => {
    response.setHeader("Content-Type", "text/html");
    response.end(html);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return {
    // "localhost" não é "127.0.0.1": para o navegador é outro site.
    url: `http://localhost:${(server.address() as AddressInfo).port}/`,
    close: () => server.close(),
  };
}

const pwned = (page: Page) => page.evaluate(() => "pwned" in window);

test("XSS gravado no cadastro nunca executa em nenhuma tela", async ({
  page,
}) => {
  await login(page.request);
  const dialogs: string[] = [];
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  for (const payload of PAYLOADS) {
    const patient = await newPatient(page.request, payload);
    const assessment = await create(page.request, "assessments", {
      patient_id: patient.id,
      mode: "photo",
    });
    for (const path of [
      `/pacientes/${patient.id}`,
      `/avaliacoes/${assessment.id}`,
      "/pacientes",
    ]) {
      await page.goto(path);
      await expect(page.getByText(payload).first()).toBeVisible();
      expect(await pwned(page), `${payload} em ${path}`).toBe(false);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `largura com ${payload} em ${path}`,
      ).toBe(true);
    }
  }
  expect(dialogs).toEqual([]);
});

test("XSS e redirecionamento pelo endereço não funcionam", async ({ page }) => {
  await login(page.request);
  for (const payload of PAYLOADS) {
    const text = encodeURIComponent(payload);
    for (const path of [
      `/pacientes/${text}`,
      `/pacientes?q=${text}`,
      `/?next=${text}#${text}`,
      `/${text}`,
    ]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      expect(await pwned(page), path).toBe(false);
    }
  }
  for (const target of [
    "//evil.example",
    "/%2f%2fevil.example",
    "/%5cevil.example",
    "/%5c%5cevil.example",
    "/?next=https://evil.example",
    "/?redirect=//evil.example",
    "/%0d%0aLocation:%20https://evil.example",
  ]) {
    const reply = await rawGet(target);
    const location = /^location: *(.*)$/im.exec(reply)?.[1] ?? "/";
    expect(
      new URL(location, BASE).origin,
      `${target} mandou para ${location}`,
    ).toBe(new URL(BASE).origin);
  }
});

test("outro site não age com a sessão da vítima (CSRF) nem lê dados", async ({
  page,
}) => {
  await login(page.request);
  const name = "CSRF QA " + Date.now();
  const evil = await evilSite(`<!doctype html>
    <form method="post" enctype="text/plain" target="alvo"
      action="${BASE}/api/patients">
      <input name='{"name":"${name}","birth_date":"1990-01-01","x":"' value='"}'>
    </form>
    <iframe name="alvo"></iframe>`);
  try {
    await page.goto(evil.url);
    await page.evaluate(() => document.forms[0].submit());
    const results = await page.evaluate(
      async ([base, name]) => {
        const attempt = async (path: string, init: RequestInit) => {
          try {
            const reply = await fetch(base + path, {
              credentials: "include",
              ...init,
            });
            return reply.type === "opaque" ? "sem leitura" : "leu";
          } catch {
            return "barrado";
          }
        };
        const body = JSON.stringify({ name, birth_date: "1990-01-01" });
        return [
          await attempt("/api/auth/me", {}),
          await attempt("/api/dashboard", { mode: "no-cors" }),
          await attempt("/api/patients", { method: "POST", body }),
          await attempt("/api/patients", {
            method: "POST",
            body,
            headers: {
              "Content-Type": "application/json",
              "X-Requested-With": "Biometria",
            },
          }),
          await attempt("/api/patients", {
            method: "POST",
            body,
            mode: "no-cors",
          }),
        ];
      },
      [BASE, name],
    );
    expect(results).not.toContain("leu");
  } finally {
    evil.close();
  }
  const found = await page.request.post("/api/patients/search", {
    headers,
    data: { q: name },
  });
  expect(found.status()).toBe(200);
  expect(await found.text()).not.toContain(name);
});

test("o site não abre dentro de outro (clickjacking) nem fala com quem o abriu", async ({
  page,
  context,
}) => {
  const evil = await evilSite(
    `<iframe src="${BASE}/" width="800" height="600"></iframe>
     <button onclick="window.alvo = window.open('${BASE}/')">abrir</button>`,
  );
  try {
    await page.goto(evil.url);
    await page.waitForLoadState("networkidle");
    const frame = page.frames().find((item) => item !== page.mainFrame());
    expect(await frame?.locator("input").count()).toBe(0);

    const popup = context.waitForEvent("page");
    await page.getByRole("button", { name: "abrir" }).click();
    const opened = await popup;
    await expect(opened.getByLabel("E-mail", { exact: true })).toBeVisible();
    expect(await opened.evaluate(() => window.opener)).toBeNull();
  } finally {
    evil.close();
  }
});

test("uma clínica não alcança nada da outra, nem sem sessão", async ({
  page,
  playwright,
}) => {
  test.skip(!process.env.E2E_IMAGE, "Requires fixture image");
  await login(page.request);
  const name = "Sigilo QA " + Date.now();
  const { patient, assessment, media } = await record(page.request, name);

  const platform = await playwright.request.newContext({ baseURL: BASE });
  const intruder = await playwright.request.newContext({ baseURL: BASE });
  const anonymous = await playwright.request.newContext({ baseURL: BASE });
  try {
    await login(
      platform,
      "platform@qa.local",
      process.env.E2E_PLATFORM_PASSWORD!,
    );
    const suffix = Date.now();
    const clinic = await create(platform, "platform/clinics", {
      name: "Invasora " + suffix,
      plan_code: "lifetime",
    });
    const email = `invasor${suffix}@qa.local`;
    await create(platform, "platform/users", {
      name: "Invasor",
      email,
      role: "admin",
      clinic_id: clinic.id,
    });
    await acceptInvite(platform, email, PASSWORD);
    await login(intruder, email);

    const reads = [
      `patients/${patient.id}`,
      `patients/${patient.id}/assessments`,
      `patients/${patient.id}/rom`,
      `assessments/${assessment.id}`,
      `assessments/${assessment.id}/report`,
      `assessments/${assessment.id}/jobs`,
      `media/${media.id}`,
      `comparisons?a=${assessment.id}&b=${assessment.id}`,
    ];
    const writes: [string, string, object][] = [
      ["PATCH", `patients/${patient.id}`, { name: "Invadido" }],
      ["PATCH", `assessments/${assessment.id}`, { notes: "Invadido" }],
      ["POST", `assessments/${assessment.id}/analyze`, {}],
      ["POST", "assessments", { patient_id: patient.id, mode: "photo" }],
    ];
    for (const [who, api, allowed] of [
      ["outra clínica", intruder, [403, 404, 409, 422]],
      ["sem sessão", anonymous, [401]],
    ] as const) {
      for (const path of reads) {
        const reply = await api.get("/api/" + path);
        expect(allowed, `${who}: ${path}`).toContain(reply.status());
        expect(await reply.text()).not.toContain(name);
      }
      for (const [method, path, data] of writes) {
        const reply = await api.fetch("/api/" + path, {
          method,
          headers,
          data,
        });
        expect(allowed, `${who}: ${method} ${path}`).toContain(reply.status());
      }
    }
    // A foto existe de verdade para a dona: os 404 acima são proteção.
    expect((await page.request.get(`/api/media/${media.id}`)).status()).toBe(
      200,
    );
    const after = await page.request.get(`/api/patients/${patient.id}`);
    expect((await after.json()).name).toBe(name);

    // Administrador de clínica não vira administrador da plataforma.
    for (const path of ["platform/clinics", "platform/users", "platform/audit"])
      expect((await intruder.get("/api/" + path)).status(), path).toBe(403);
    const promoted = await intruder.post("/api/admin/users", {
      headers,
      data: {
        name: "Promovido",
        email: `promovido${suffix}@qa.local`,
        role: "platform_admin",
      },
    });
    expect(promoted.ok()).toBe(false);
  } finally {
    await Promise.all(
      [platform, intruder, anonymous].map((api) => api.dispose()),
    );
  }
});

test("a sessão não é lida por script, não é fixada e morre ao sair", async ({
  page,
  context,
  playwright,
}) => {
  await page.goto("/");
  await context.addCookies([
    { name: "biometria_session", value: "escolhida-pelo-invasor", url: BASE },
  ]);
  await login(page.request);
  const session = (await context.cookies()).find(
    ({ name }) => name === "biometria_session",
  )!;
  expect(session.value).not.toBe("escolhida-pelo-invasor");
  expect(session).toMatchObject({ httpOnly: true, sameSite: "Strict" });
  await page.goto("/pacientes");
  await expect(page.getByRole("heading", { name: "Pacientes" })).toBeVisible();
  expect(await page.evaluate(() => document.cookie)).toBe("");

  // Nada de paciente ou de sessão fica guardado no aparelho.
  const stored = await page.evaluate(async () => ({
    local: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
    databases: (await indexedDB.databases()).length,
    caches: "caches" in window ? (await caches.keys()).length : 0,
    workers: (await navigator.serviceWorker?.getRegistrations())?.length ?? 0,
  }));
  expect(JSON.stringify(stored)).not.toMatch(/patient|paciente|session_|token/);
  expect(stored).toMatchObject({ databases: 0, caches: 0, workers: 0 });

  await page.getByRole("button", { name: "Sair" }).click();
  await expect(page.getByLabel("E-mail", { exact: true })).toBeVisible();
  // Quem copiou o cookie antes de sair não entra mais.
  const thief = await playwright.request.newContext({
    baseURL: BASE,
    extraHTTPHeaders: { Cookie: "biometria_session=" + session.value },
  });
  expect((await thief.get("/api/auth/me")).status()).toBe(401);
  await thief.dispose();
  // O botão voltar não mostra a tela de quem saiu.
  await page.goBack();
  await expect(page.getByLabel("E-mail", { exact: true })).toBeVisible();
});

test("senha errada em série trava, e a resposta não diz se o e-mail existe", async ({
  request,
}) => {
  const attempt = async (email: string) => {
    const reply = await request.post("/api/auth/login", {
      headers,
      data: { email, password: "senha-errada-123" },
    });
    return [reply.status(), await reply.text()];
  };
  // Outra conta de verdade: travar a principal derrubaria os outros testes.
  const known = "platform@qa.local";
  const unknown = `ninguem${Date.now()}@qa.local`;
  expect(await attempt(known)).toEqual(await attempt(unknown));
  for (let i = 0; i < 4; i++) await attempt(unknown);
  expect((await attempt(unknown))[0]).toBe(429);
  // Zera a contagem da conta real.
  await login(request, known, process.env.E2E_PLATFORM_PASSWORD!);

  for (const email of [
    "' OR 1=1 --",
    '{"$ne":null}',
    "a@b.c' UNION SELECT 1--",
  ])
    expect((await attempt(email))[0], email).toBeGreaterThanOrEqual(400);
});

test("injeção de SQL na busca é só texto", async ({ page }) => {
  await login(page.request);
  const name = "Injecao QA " + Date.now();
  await newPatient(page.request, name);
  for (const q of [
    "' OR '1'='1",
    "%' OR 1=1 --",
    "'; DROP TABLE patients; --",
  ]) {
    const reply = await page.request.post("/api/patients/search", {
      headers,
      data: { q },
    });
    expect(reply.status(), q).toBe(200);
    expect(await reply.text(), q).not.toContain(name);
  }
});

test("arquivo disfarçado de foto é recusado", async ({ page }) => {
  await login(page.request);
  const patient = await newPatient(page.request, "Upload QA " + Date.now());
  const { id } = await create(page.request, "assessments", {
    patient_id: patient.id,
    mode: "photo",
  });
  const files: [string, string, string | Buffer][] = [
    ["foto.jpg", "image/jpeg", "<script>window.pwned=1</script>"],
    [
      "foto.svg",
      "image/svg+xml",
      '<svg xmlns="http://www.w3.org/2000/svg" onload="window.pwned=1"/>',
    ],
    ["foto.jpg.html", "text/html", "<html><script>1</script></html>"],
    ["../../../etc/passwd", "image/jpeg", "root:x:0:0"],
    ["foto.jpg", "image/jpeg", Buffer.from("MZ\x90\x00", "latin1")],
  ];
  for (const [name, mimeType, content] of files) {
    const reply = await page.request.post(`/api/assessments/${id}/media`, {
      headers,
      multipart: {
        view: "anterior",
        file: { name, mimeType, buffer: Buffer.from(content) },
      },
    });
    expect(reply.status(), name).toBeGreaterThanOrEqual(400);
    expect(reply.status(), name).toBeLessThan(500);
  }
});

test("caminho forjado não sai do que foi liberado", async () => {
  for (const path of [
    "/api/patients/../openapi.json",
    "/api/patients/%2e%2e/openapi.json",
    "/api/patients/..%2fopenapi.json",
    "/api/patients/%2e%2e%2fdocs",
    "/api/patients/..%5cdocs",
    "/api/patients/..;/docs",
    "/api//docs",
    "/api/./docs",
    "/API/docs",
    "/api/docs/",
    "/api/version",
    "/api/settings/rules",
    "/_next/static/../../server.js",
    "/_next/static/..%2f..%2fserver.js",
    "/brand/..%2f..%2fpackage.json",
    "/..%2f..%2f..%2fetc%2fpasswd",
    "/.env",
    "/.git/config",
    "/package.json",
    "/next.config.mjs",
    "/_next/image?url=http%3A%2F%2F169.254.169.254%2F&w=64&q=75",
  ]) {
    const reply = await rawGet(path);
    expect(reply, path).not.toMatch(
      /"openapi"|swagger|redoc|"ruleset|"commit"|root:x|\[core\]|"dependencies"|instance-id/i,
    );
    expect(Number(reply.split(" ")[1]), path).not.toBe(500);
  }
});

test("cabeçalho forjado não pula proteção nem envenena a página", async () => {
  for (const extra of [
    // CVE-2025-29927: pular o proxy.ts do Next.
    "x-middleware-subrequest: proxy:proxy:proxy:proxy:proxy\r\n",
    "x-middleware-subrequest: src/middleware:middleware:middleware\r\n",
    "x-nextjs-data: 1\r\n",
    "X-Forwarded-Host: evil.example\r\nX-Forwarded-Proto: http\r\n",
    "X-Original-URL: /api/docs\r\nX-Rewrite-URL: /api/docs\r\n",
    "Content-Security-Policy: script-src 'nonce-invasor'\r\n",
    "x-nonce: invasor\r\n",
  ]) {
    const reply = await rawGet("/pacientes", extra);
    expect(reply, extra).toMatch(/^HTTP\/1\.1 200/);
    expect(reply, extra).toMatch(
      /content-security-policy: default-src 'none'/i,
    );
    expect(reply, extra).not.toMatch(/evil\.example|nonce-invasor|"invasor"/);
  }
  const anonymous = await rawGet(
    "/api/dashboard",
    "X-Forwarded-For: 127.0.0.1\r\nX-Real-IP: 127.0.0.1\r\nx-middleware-subrequest: proxy\r\n",
  );
  expect(anonymous).toMatch(/^HTTP\/1\.1 401/);
});

test("pedido escondido dentro de outro é descartado (smuggling)", async () => {
  const host = new URL(BASE).host;
  const hidden = `GET /api/health HTTP/1.1\r\nHost: ${host}\r\n\r\n`;
  for (const framing of [
    `Content-Length: ${hidden.length + 5}\r\nTransfer-Encoding: chunked\r\n`,
    "Transfer-Encoding: chunked\r\nTransfer-Encoding: x\r\n",
    "Transfer-Encoding: xchunked\r\n",
    "Content-Length: 5\r\nContent-Length: 6\r\n",
  ]) {
    const reply = await raw(
      `POST /api/auth/login HTTP/1.1\r\nHost: ${host}\r\n${framing}\r\n0\r\n\r\n${hidden}`,
    );
    expect(reply, framing).not.toContain('"status":"ok"');
  }
});

test("Server Action e RSC forjados não executam nada", async ({ request }) => {
  // Família do React2Shell (CVE-2025-55182): o app não tem Server Action.
  for (const id of ["x", "0".repeat(42), "__proto__", "constructor"]) {
    const reply = await request.post("/", {
      headers: { "Next-Action": id, Origin: BASE },
      multipart: {
        "0": '{"then":"$1:__proto__:then","status":"resolved_model","value":"{}"}',
        "1": '"$@0"',
      },
    });
    expect(reply.status(), id).toBeGreaterThanOrEqual(400);
    expect(reply.status(), id).toBeLessThan(500);
  }
});

test("o que o visitante baixa não traz código-fonte nem segredo", async ({
  page,
}) => {
  const scripts = new Map<string, string>();
  page.on("response", async (response) => {
    if (/\.js(\?|$)/.test(response.url()) && response.ok())
      scripts.set(response.url(), await response.text().catch(() => ""));
  });
  await login(page.request);
  for (const path of ["/", "/pacientes", "/avaliacoes/nova", "/protocolos"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
  }
  expect(scripts.size).toBeGreaterThan(5);
  for (const [url, code] of scripts) {
    expect(code, url).not.toMatch(
      /postgres(ql)?(\+psycopg)?:\/\/|AKIA[0-9A-Z]{16}|BEGIN [A-Z ]*PRIVATE KEY|S3_SECRET|POSTGRES_PASSWORD|127\.0\.0\.1:8000|\/\/backend:8000/,
    );
    const map = await page.request.get(url + ".map");
    expect(map.status(), url).toBe(404);
  }
});

test("página e dado de paciente não ficam em cache nem vão a terceiros", async ({
  page,
}) => {
  await login(page.request);
  const patient = await newPatient(page.request, "Cache QA " + Date.now());
  const outside: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (/^(http|ws)/.test(url.protocol) && url.origin !== new URL(BASE).origin)
      outside.push(request.url());
  });
  const html = (await page.goto(`/pacientes/${patient.id}`))!;
  await expect(page.getByText(patient.name).first()).toBeVisible();
  expect(html.headers()["cache-control"]).toContain("no-store");
  // O nome só chega pela API, com sessão: a página em si não o carrega.
  expect(await html.text()).not.toContain(patient.name);
  const data = await page.request.get(`/api/patients/${patient.id}`);
  expect(data.headers()["cache-control"]).toContain("no-store");
  expect(outside).toEqual([]);
  expect(await page.title()).not.toContain(patient.name);
});

test("identificador inválido ou inexistente não vira erro interno", async ({
  page,
}) => {
  await login(page.request);
  for (const id of [
    NOBODY,
    "1",
    "-1",
    "%27",
    "[object Object]",
    "a".repeat(5000),
  ])
    for (const route of ["patients", "assessments", "media"]) {
      const reply = await page.request.get(
        `/api/${route}/${id.startsWith("%") ? id : encodeURIComponent(id)}`,
      );
      expect(reply.status(), `${route}/${id.slice(0, 20)}`).toBeLessThan(500);
      expect(reply.status(), `${route}/${id.slice(0, 20)}`).toBeGreaterThan(
        399,
      );
    }
});

test("link de convite: adulterado, repetido, retirado ou usado para tomar conta alheia", async ({
  page,
  playwright,
}) => {
  await login(page.request);
  const guest = await playwright.request.newContext({ baseURL: BASE });
  const answer = (path: string, data: object) =>
    guest.post("/api/auth/activate" + path, { headers, data });
  const account = { name: "Invasor", password: PASSWORD };
  try {
    const email = `convite${Date.now()}@qa.local`;
    const invited = await create(page.request, "admin/users", {
      name: "Convidada",
      email,
    });
    // Nem quem convida recebe o código: só a caixa de e-mail da pessoa.
    expect(JSON.stringify(invited)).not.toMatch(/token|convite#/);
    const token = (await inviteLink(page.request, email)).split("#")[1];
    const altered = (token[0] === "a" ? "b" : "a") + token.slice(1);
    for (const fake of [altered, token.slice(0, -1), token + "x", "' OR 1=1--"])
      expect((await answer("", { ...account, token: fake })).status()).toBe(
        410,
      );
    // Dois pedidos ao mesmo tempo: só um cria a senha.
    const both = await Promise.all(
      [1, 2].map(() => answer("", { ...account, token })),
    );
    expect(both.map((reply) => reply.status()).sort()).toEqual([200, 410]);
    expect((await answer("/check", { token })).status()).toBe(410);

    // Convidar quem já tem conta não dá link: a senha dela não pode ser trocada.
    const known = await page.request.post("/api/admin/users", {
      headers,
      data: { name: "Vítima", email: process.env.E2E_EMAIL },
    });
    expect(known.status()).toBe(409);

    const second = `retirado${Date.now()}@qa.local`;
    const { id } = await create(page.request, "admin/users", {
      name: "Retirada",
      email: second,
    });
    const removed = (await inviteLink(page.request, second)).split("#")[1];
    const cancel = `/api/admin/users/${id}/invite/cancel`;
    expect((await guest.post(cancel, { headers })).status()).toBe(401);
    expect((await page.request.post(cancel, { headers })).status()).toBe(200);
    expect((await answer("", { ...account, token: removed })).status()).toBe(
      410,
    );
  } finally {
    await guest.dispose();
  }
});

test("senha esquecida não revela contas, não aceita link de outro tipo e não é gasta por terceiros", async ({
  page,
  playwright,
}) => {
  await login(page.request);
  const guest = await playwright.request.newContext({ baseURL: BASE });
  const answer = (path: string, data: object) =>
    guest.post("/api/auth/" + path, { headers, data });
  try {
    const email = `esquecida${Date.now()}@qa.local`;
    await create(page.request, "admin/users", { name: "Esquecida", email });
    const invite = (await inviteLink(page.request, email)).split("#")[1];
    expect(
      (
        await answer("password/reset", { token: invite, password: PASSWORD })
      ).status(),
    ).toBe(410);
    await acceptInvite(page.request, email, PASSWORD);

    const replies = await Promise.all(
      [email, "ninguem@qa.local"].map((address) =>
        // O endereço do link vem da configuração, não do pedido.
        guest.post("/api/auth/password/forgot", {
          headers: { ...headers, "X-Forwarded-Host": "malicioso.example" },
          data: { email: address },
        }),
      ),
    );
    const bodies = await Promise.all(replies.map((reply) => reply.text()));
    expect(replies.map((reply) => reply.status())).toEqual([200, 200]);
    expect(bodies[0]).toBe(bodies[1]);

    const link = await resetLink(page.request, email);
    expect(link.startsWith(BASE + "/senha#")).toBe(true);
    const token = link.split("#")[1];
    // Pedir a recuperação não derruba a senha atual.
    await login(guest, email);
    const both = await Promise.all(
      ["primeira", "segunda"].map((word) =>
        answer("password/reset", { token, password: word + "-frase-ficticia" }),
      ),
    );
    expect(both.map((reply) => reply.status()).sort()).toEqual([200, 410]);
    expect((await guest.get("/api/auth/me")).status()).toBe(401);
  } finally {
    await guest.dispose();
  }
});

test("segunda etapa: código repetido, adivinhado em série ou celular trocado só com a senha são recusados", async ({
  page,
  playwright,
}) => {
  await login(page.request);
  const email = `codigo${Date.now()}@qa.local`;
  await create(page.request, "admin/users", { name: "Código", email });
  await acceptInvite(page.request, email, PASSWORD);
  const devices = await Promise.all(
    [1, 2, 3].map(() => playwright.request.newContext({ baseURL: BASE })),
  );
  const [owner, first, second] = devices;
  const send = (device: typeof owner, path: string, code: string) =>
    device.post("/api/auth/two-factor" + path, { headers, data: { code } });
  try {
    await login(owner, email);
    const { secret } = await (await send(owner, "/setup", "")).json();
    const enabled = await send(owner, "/enable", appCode(secret));
    expect(enabled.status()).toBe(200);

    // Quem só tem a senha não abre dados nem liga a verificação em outro celular.
    await Promise.all([login(first, email), login(second, email)]);
    expect((await first.get("/api/patients/x")).status()).toBe(403);
    expect((await send(first, "/setup", "")).status()).toBe(403);
    expect((await send(first, "/enable", appCode(secret, 1))).status()).toBe(
      403,
    );
    // O mesmo código em dois aparelhos ao mesmo tempo: só um entra.
    const both = await Promise.all(
      [first, second].map((device) => send(device, "", appCode(secret, 1))),
    );
    expect(both.map((reply) => reply.status()).sort()).toEqual([200, 422]);

    await login(second, email);
    const guesses = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        send(second, "", String(100000 + i)),
      ),
    );
    const refused = guesses.map((reply) => reply.status());
    expect(refused.filter((status) => status === 422)).toHaveLength(5);
    expect(refused.filter((status) => status === 429)).toHaveLength(7);
  } finally {
    await Promise.all(devices.map((device) => device.dispose()));
  }
});
