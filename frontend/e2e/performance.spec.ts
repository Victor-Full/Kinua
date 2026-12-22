import { test, expect, type Page } from "@playwright/test";

// Limites do plano do frontend. Passou daqui, o PR reprova.
const MAX_JS_KB = 250;
const MAX_LCP_MS = 2500;
const MAX_LAYOUT_SHIFT = 0.1;

async function measure(page: Page, path: string) {
  let bytes = 0;
  const pending: Promise<void>[] = [];
  const count = (response: import("@playwright/test").Response) => {
    if (!response.url().includes("/_next/static/")) return;
    if (response.request().resourceType() !== "script") return;
    pending.push(
      response
        .request()
        .sizes()
        .then((size) => void (bytes += size.responseBodySize)),
    );
  };
  page.on("response", count);
  await page.goto(path);
  await expect(page.locator("h1")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await Promise.all(pending);
  page.off("response", count);
  const { lcp, shift } = await page.evaluate(
    () =>
      new Promise<{ lcp: number; shift: number }>((resolve) => {
        const result = { lcp: 0, shift: 0 };
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) result.lcp = entry.startTime;
        }).observe({ type: "largest-contentful-paint", buffered: true });
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries())
            result.shift += (entry as unknown as { value: number }).value;
        }).observe({ type: "layout-shift", buffered: true });
        setTimeout(() => resolve(result), 300);
      }),
  );
  return { path, js: Math.round(bytes / 1024), lcp: Math.round(lcp), shift };
}

test("telas dentro do limite de peso e de tempo", async ({ browser }) => {
  test.skip(
    process.env.E2E_ISOLATED !== "1" || !process.env.E2E_PASSWORD,
    "Requires isolated QA",
  );
  const signedIn = await browser.newContext();
  const login = await signedIn.request.post("/api/auth/login", {
    headers: {
      "X-Requested-With": "Biometria",
      Origin: process.env.E2E_BASE_URL ?? "",
    },
    data: { email: process.env.E2E_EMAIL, password: process.env.E2E_PASSWORD },
  });
  expect(login.ok()).toBe(true);
  const storageState = await signedIn.storageState();
  await signedIn.close();

  const results = [];
  for (const [path, state] of [
    ["/", undefined],
    ["/", storageState],
    ["/pacientes", storageState],
    ["/avaliacoes/nova", storageState],
    ["/protocolos", storageState],
    ["/rom", storageState],
  ] as const) {
    // Contexto novo: sem nada em cache, como no primeiro acesso do dia.
    const context = await browser.newContext({ storageState: state });
    results.push(await measure(await context.newPage(), path));
    await context.close();
  }
  console.warn("Desempenho:", JSON.stringify(results));
  for (const result of results) {
    expect(result.js, `${result.path} JS (KB)`).toBeLessThanOrEqual(MAX_JS_KB);
    expect(result.js, `${result.path} JS medido`).toBeGreaterThan(0);
    expect(result.lcp, `${result.path} LCP (ms)`).toBeLessThanOrEqual(
      MAX_LCP_MS,
    );
    expect(result.shift, `${result.path} CLS`).toBeLessThanOrEqual(
      MAX_LAYOUT_SHIFT,
    );
  }
});
