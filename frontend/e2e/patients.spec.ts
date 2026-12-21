import { test, expect, type Page } from "@playwright/test";

const headers = {
  "X-Requested-With": "Biometria",
  Origin: process.env.E2E_BASE_URL ?? "",
};

async function createPatient(page: Page, name: string): Promise<string> {
  const response = await page.request.post("/api/patients", {
    headers,
    data: { name, birth_date: "1990-01-01" },
  });
  expect(response.status()).toBe(201);
  return (await response.json()).id;
}

test("clínica com muitos pacientes: páginas, busca e escolha do mais antigo", async ({
  page,
}) => {
  test.skip(
    process.env.E2E_ISOLATED !== "1" || !process.env.E2E_PASSWORD,
    "Requires isolated QA",
  );
  page.setDefaultTimeout(12000);
  await page.goto("/pacientes");
  await page.getByLabel("E-mail", { exact: true }).fill(process.env.E2E_EMAIL!);
  await page
    .getByLabel("Senha", { exact: true })
    .fill(process.env.E2E_PASSWORD!);
  await page.getByRole("button", { name: "Entrar na plataforma" }).click();
  await expect(
    page.getByRole("heading", { name: "Pacientes", exact: true }),
  ).toBeVisible();

  const mark = Date.now();
  const oldest = "Antigo Lista " + mark;
  const id = await createPatient(page, oldest);
  await Promise.all(
    Array.from({ length: 55 }, (_, i) =>
      createPatient(page, `Volume ${mark} ${i}`),
    ),
  );
  await page.reload();
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(50);
  await expect(page.getByRole("cell", { name: oldest })).toHaveCount(0);
  await page.getByRole("button", { name: "Próximos" }).click();
  await expect(page.getByRole("cell", { name: oldest })).toBeVisible();

  // Buscar volta ao começo e encontra quem está em outra página.
  const urls: string[] = [];
  page.on("request", (request) => urls.push(request.url()));
  await page.getByLabel("Buscar paciente", { exact: true }).fill(oldest);
  await expect(rows).toHaveCount(1);
  await expect(page.getByRole("cell", { name: oldest })).toBeVisible();
  expect(urls.length).toBeGreaterThan(0);
  expect(urls.some((url) => url.includes("Antigo"))).toBe(false);

  // Endereço direto de quem não está na primeira página.
  await page.goto("/pacientes/" + id);
  await expect(page.getByRole("heading", { name: oldest })).toBeVisible();

  // Formulários: já escolhido pelo endereço, ou achado pelo filtro.
  await page.goto("/rom?paciente=" + id);
  await expect(page.getByLabel("Paciente do ROM")).toHaveValue(id);
  await page.goto("/avaliacoes/nova");
  await page.getByLabel("Filtrar pacientes pelo nome").fill(oldest);
  const choice = page.locator("select[name=patient_id]");
  await choice.selectOption(oldest);
  await page.getByRole("button", { name: "Iniciar captura" }).click();
  await expect(page.getByRole("heading", { name: oldest })).toBeVisible();
});
