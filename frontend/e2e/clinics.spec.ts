import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { acceptInvite } from "./convites";

test("um login em duas clínicas: convite, escolha e pacientes separados", async ({
  page,
}) => {
  test.skip(
    process.env.E2E_ISOLATED !== "1" || !process.env.E2E_PASSWORD,
    "Requires isolated QA",
  );
  const password = process.env.E2E_PASSWORD!;
  const suffix = Date.now();
  const email = `duas${suffix}@qa.local`;
  const headers = {
    "X-Requested-With": "Biometria",
    Origin: process.env.E2E_BASE_URL!,
  };
  const login = async (mail: string) => {
    await page.context().clearCookies();
    await page.goto("/");
    await page.getByLabel("E-mail", { exact: true }).fill(mail);
    await page.getByLabel("Senha", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Entrar na plataforma" }).click();
  };

  await login("platform@kinua.local");
  await expect(
    page.getByRole("heading", { name: "Gestão de acessos" }),
  ).toBeVisible();
  const names = [`Clínica Norte ${suffix}`, `Clínica Sul ${suffix}`];
  for (const [index, name] of names.entries()) {
    const clinic = await page.request.post("/api/platform/clinics", {
      headers,
      data: { name },
    });
    const created = await page.request.post("/api/platform/users", {
      headers,
      data: {
        name: "Fisio Fictício",
        email,
        role: "physiotherapist",
        clinic_id: (await clinic.json()).id,
      },
    });
    expect(created.status()).toBe(201);
    // O primeiro convite cria a conta. O segundo espera a resposta dentro dela.
    if (!index) await acceptInvite(page.request, email, password);
  }

  await login(email);
  await expect(
    page.getByRole("heading", { name: "Em qual clínica você vai trabalhar?" }),
  ).toBeVisible();
  await page.screenshot({ path: "test-results/escolha-clinica.png" });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page
    .getByRole("button", { name: `Aceitar convite de ${names[1]}` })
    .click();
  await page.getByRole("button", { name: names[1], exact: true }).click();
  await expect(page.getByRole("heading", { name: /Olá,/ })).toBeVisible();
  await expect(page.locator(".topbar")).toContainText(names[1]);
  const patient = await page.request.post("/api/patients", {
    headers,
    data: { name: "Paciente do Sul", birth_date: "1990-01-01" },
  });
  expect(patient.status()).toBe(201);

  await page.getByRole("button", { name: "Trocar de clínica" }).click();
  await page.getByRole("button", { name: names[0], exact: true }).click();
  await expect(page.locator(".topbar")).toContainText(names[0]);
  await page.screenshot({ path: "test-results/troca-clinica.png" });
  const { id } = await patient.json();
  expect((await page.request.get(`/api/patients/${id}`)).status()).toBe(404);
  await page.getByRole("link", { name: "Pacientes", exact: true }).click();
  await expect(page.getByText("Paciente do Sul")).toHaveCount(0);
});
