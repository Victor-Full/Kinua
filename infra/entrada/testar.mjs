// Confere a porta de entrada contra um servidor de mentira que devolve o que
// recebeu. Uso: node infra/entrada/testar.mjs <porta http> <porta https> <fullchain.pem>
// O nginx precisa apontar para http://127.0.0.1:3999 e atender "kinua.teste".
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync } from "node:fs";
import https from "node:https";
import tls from "node:tls";

const [HTTP, HTTPS] = process.argv.slice(2, 4).map(Number);
const ca = readFileSync(process.argv[4]);
const HOST = "kinua.teste";

const app = http
  .createServer((request, response) => {
    let size = 0;
    request.on("data", (part) => (size += part.length));
    request.on("end", () =>
      response.end(JSON.stringify({ size, headers: request.headers })),
    );
  })
  .listen(3999);

function ask(path, { host = HOST, tls = true, body, ...options } = {}) {
  return new Promise((resolve, reject) => {
    const request = (tls ? https : http).request(
      {
        host: "127.0.0.1",
        port: tls ? HTTPS : HTTP,
        servername: host,
        path,
        ca,
        agent: false,
        ...options,
        headers: { Host: host, ...options.headers },
      },
      (response) => {
        let text = "";
        response.on("data", (part) => (text += part));
        response.on("end", () =>
          resolve({
            status: response.statusCode,
            headers: response.headers,
            text,
          }),
        );
      },
    );
    request.on("error", reject);
    request.end(body);
  });
}
const send = (path, bytes) =>
  ask(path, { method: "POST", body: Buffer.alloc(bytes) }).then(
    (r) => r.status,
  );
const MB = 1024 * 1024;

const checks = {
  "HTTP vai para HTTPS": async () => {
    const { status, headers } = await ask("/pacientes", { tls: false });
    assert.equal(status, 301);
    assert.equal(headers.location, `https://${HOST}/pacientes`);
  },
  "quem não sabe o nome do site não recebe resposta": async () => {
    await assert.rejects(ask("/", { host: "outro.teste" }));
    await assert.rejects(ask("/", { host: "outro.teste", tls: false }));
  },
  "visitante não falsifica o próprio endereço": async () => {
    const { text, headers } = await ask("/", {
      headers: { "X-Forwarded-For": "1.2.3.4" },
    });
    assert.equal(JSON.parse(text).headers["x-forwarded-for"], "127.0.0.1");
    assert.doesNotMatch(headers.server ?? "", /\d/);
  },
  "método que o app não usa é recusado": async () => {
    for (const method of ["TRACE", "PUT", "DELETE", "OPTIONS"])
      assert.equal((await ask("/", { method })).status, 405, method);
  },
  "tamanho do envio conforme a rota": async () => {
    assert.equal(await send("/api/patients", 2 * MB), 413);
    assert.equal(await send("/api/assessments/a/media", 20 * MB), 200);
    assert.equal(await send("/api/assessments/a/media", 22 * MB), 413);
    assert.equal(await send("/api/assessments/a/videos", 100 * MB), 200);
  },
  "TLS antigo é recusado": async () => {
    const old = { maxVersion: "TLSv1.1", minVersion: "TLSv1" };
    await assert.rejects(
      ask("/", { ...old, ciphers: "DEFAULT:@SECLEVEL=0" }),
      /alert protocol version/,
    );
  },
  "conexão que se arrasta é desligada (slowloris)": async () => {
    const start = Date.now();
    let connected = false;
    await new Promise((resolve) => {
      const socket = tls.connect(
        {
          host: "127.0.0.1",
          port: HTTPS,
          servername: HOST,
          ca,
        },
        () => {
          connected = true;
          socket.write(`GET / HTTP/1.1\r\nHost: ${HOST}\r\n`);
        },
      );
      // Um cabeçalho por segundo, para sempre.
      const drip = setInterval(() => socket.write("X-A: b\r\n"), 1000);
      socket.on("error", () => {});
      socket.resume();
      socket.on("close", () => resolve(clearInterval(drip)));
      setTimeout(() => socket.destroy(), 20_000).unref();
    });
    assert.ok(connected, "não conectou");
    assert.ok(Date.now() - start < 15_000, "ficou aberta");
  },
  "equipe carregando telas ao mesmo tempo não é barrada": async () => {
    const all = await Promise.all(Array.from({ length: 50 }, () => ask("/")));
    assert.ok(all.every(({ status }) => status === 200));
  },
  "tentativa de senha em série é barrada; o resto segue": async () => {
    const tries = [];
    for (let i = 0; i < 30; i++) {
      // Criar e recuperar a senha dividem o mesmo limite.
      const path = ["login", "activate", "password/forgot"][i % 3];
      const reply = await ask("/api/auth/" + path, {
        method: "POST",
        body: "{}",
      });
      tries.push(reply);
    }
    const blocked = tries.filter(({ status }) => status === 429);
    assert.ok(blocked.length >= 15, `${blocked.length} barradas`);
    assert.match(JSON.parse(blocked[0].text).detail, /Muitas tentativas/);
    assert.equal((await ask("/")).status, 200);
  },
  "código em série é barrado, com limite à parte do da senha": async () => {
    const tries = [];
    for (let i = 0; i < 20; i++)
      tries.push(
        await ask("/api/auth/two-factor", { method: "POST", body: "{}" }),
      );
    const passed = tries.filter(({ status }) => status !== 429).length;
    assert.ok(passed >= 10 && passed < 15, `${passed} passaram`);
  },
  "enxurrada é barrada": async () => {
    let blocked = 0;
    for (let i = 0; i < 10; i++) {
      const all = await Promise.all(Array.from({ length: 50 }, () => ask("/")));
      blocked += all.filter(({ status }) => status === 429).length;
    }
    assert.ok(blocked > 0);
  },
};

let failed = 0;
for (const [name, check] of Object.entries(checks))
  try {
    await check();
    console.log("✓", name);
  } catch (error) {
    failed++;
    console.error("✗", name, "\n ", error.message);
  }
app.close();
process.exit(failed ? 1 : 0);
