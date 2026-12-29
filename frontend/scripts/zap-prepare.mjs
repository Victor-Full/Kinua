// Prepara a varredura do ZAP: entra com a pessoa de teste, cria um paciente e
// uma avaliação e grava o OpenAPI com esses registros no lugar dos ids. Sem
// isso o ZAP só veria "não autorizado" e "não encontrado".
//
//   node scripts/zap-prepare.mjs <openapi de saída>   -> imprime a sessão
//   node scripts/zap-prepare.mjs --check <sessão>     -> confere a varredura
import { writeFile } from "node:fs/promises";

const { E2E_BASE_URL, E2E_BACKEND_URL, E2E_EMAIL, E2E_PASSWORD } = process.env;
const NAME = "Paciente da varredura";

async function call(path, body, session) {
  const response = await fetch(`${E2E_BASE_URL}/api${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Requested-With": "Biometria",
      ...(session && { Cookie: `biometria_session=${session}` }),
    },
    body: JSON.stringify(body),
  });
  if (!response.ok)
    throw new Error(`${path}: ${response.status} ${await response.text()}`);
  return { data: await response.json(), headers: response.headers };
}

/** Valor aceito pela validação: sem isso todo pedido pararia nela. */
function exampleOf(name, { type, format, enum: values, minimum, maxLength }) {
  if (values) return values.find(Boolean);
  if (type === "boolean") return true;
  if (type === "number" || type === "integer") return minimum ?? 1;
  if (type !== "string") return undefined;
  if (format === "date") return "1990-01-01";
  if (format === "date-time") return "2030-01-01T00:00:00Z";
  if (name === "email") return "varredura@qa.local";
  return "Texto-da-varredura-1".slice(0, maxLength);
}

async function prepare(output) {
  const login = await call("/auth/login", {
    email: E2E_EMAIL,
    password: E2E_PASSWORD,
  });
  const session = /biometria_session=([^;]+)/.exec(
    login.headers.get("set-cookie") ?? "",
  )?.[1];
  if (!session) throw new Error("O login não devolveu a sessão.");
  const { data: patient } = await call(
    "/patients",
    { name: NAME, birth_date: "1990-01-01" },
    session,
  );
  const { data: assessment } = await call(
    "/assessments",
    { patient_id: patient.id },
    session,
  );
  const ids = { patient_id: patient.id, assessment_id: assessment.id };

  const spec = await (await fetch(`${E2E_BACKEND_URL}/openapi.json`)).json();
  spec.paths = Object.fromEntries(
    Object.entries(spec.paths).map(([path, operations]) => [
      path.replace(/\{(\w+)\}/g, (param, name) => ids[name] ?? param),
      operations,
    ]),
  );
  for (const schema of Object.values(spec.components.schemas))
    for (const [name, property] of Object.entries(schema.properties ?? {})) {
      // Código opcional do cadastro: fixo, só o primeiro pedido gravaria.
      if (property.format === "uuid") {
        delete schema.properties[name];
        continue;
      }
      const { anyOf, ...rest } = property;
      const option = {
        ...rest,
        ...anyOf?.find((choice) => choice.type !== "null"),
      };
      const example = ids[name] ?? exampleOf(name, option);
      schema.properties[name] =
        example === undefined ? option : { ...option, example };
    }
  await writeFile(output, JSON.stringify(spec));
  console.log(session);
}

/** O ZAP grava pacientes quando está mesmo conectado. */
async function check(session) {
  const { data } = await call("/patients/search", {}, session);
  if (data.total < 2)
    throw new Error("O ZAP não gravou nada: a varredura rodou sem sessão.");
  console.log(`Varredura com sessão válida: ${data.total} pacientes gravados.`);
}

const [first, second] = process.argv.slice(2);
await (first === "--check" ? check(second) : prepare(first));
