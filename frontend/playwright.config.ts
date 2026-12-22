import { defineConfig, devices } from "@playwright/test";

const camera = process.env.E2E_CAMERA_FILE;
const chrome = {
  channel: "chrome",
  launchOptions: {
    args: camera
      ? [
          "--use-fake-device-for-media-stream",
          "--use-fake-ui-for-media-stream",
          "--use-file-for-fake-video-capture=" + camera,
        ]
      : [],
  },
};
// O que muda de um navegador para outro; as regras de negócio ficam no Chrome.
const essentials = /(browsers|security|workflow)\.spec\.ts/;

export default defineConfig({
  testDir: "./e2e",
  timeout: 90000,
  workers: 1,
  use: {
    baseURL: process.env.E2E_BASE_URL || "http://127.0.0.1:3000",
    headless: true,
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "chrome", use: chrome },
    {
      name: "firefox",
      testMatch: essentials,
      use: {
        ...devices["Desktop Firefox"],
        // Sem janela, o Firefox do Linux não tem WebGL, que o detector exige.
        // Em servidor sem tela, rode com xvfb-run.
        headless: false,
        launchOptions: {
          // Câmera falsa do próprio Firefox: um padrão colorido, sem pessoa.
          firefoxUserPrefs: {
            "media.navigator.streams.fake": true,
            "media.navigator.permission.disabled": true,
          },
        },
      },
    },
    // iPhone e iPad: o WebKit do Linux não tem WebGL em worker, então o
    // detector só roda no macOS, que também é o mais próximo do Safari real.
    {
      name: "iphone",
      testMatch: essentials,
      use: { ...devices["iPhone 15"] },
    },
    {
      name: "ipad",
      testMatch: essentials,
      use: { ...devices["iPad (gen 7)"] },
    },
    {
      name: "android",
      testMatch: essentials,
      use: { ...devices["Pixel 7"], ...chrome },
    },
  ],
  reporter: "list",
});
