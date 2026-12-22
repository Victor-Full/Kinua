import { apiRoutes } from "./engines/security/api-routes.mjs";

const backend = process.env.BACKEND_URL || "http://127.0.0.1:8000";
const nextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // `npm run dev` não deixa arquivos novos na pasta.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    proxyClientMaxBodySize: "101mb",
    proxyTimeout: 120000,
    // As páginas não levam dados do servidor (eles vêm da API), então a
    // moldura já visitada pode ser reaproveitada: trocar de tela é imediato.
    staleTimes: { dynamic: 300 },
  },
  async rewrites() {
    return [
      { source: "/api/health", destination: backend + "/health" },
      {
        source: `/api/:route(${apiRoutes.join("|")})/:path*`,
        destination: backend + "/:route/:path*",
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          {
            key: "Permissions-Policy",
            value:
              "camera=(self), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=()",
          },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
          {
            key: "X-Robots-Tag",
            value: "noindex, nofollow, noarchive, nosnippet, noimageindex",
          },
        ],
      },
      {
        // O detector corporal tem política própria: só ele compila WebAssembly.
        source: "/pose-worker.js",
        headers: [
          {
            key: "Content-Security-Policy",
            value:
              "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
