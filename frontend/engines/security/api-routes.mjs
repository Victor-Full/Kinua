/**
 * O que o navegador pode pedir ao backend. O resto (documentação da API,
 * diagnóstico, rota nova ainda sem uso) responde 404 e nem chega lá.
 *
 * É .mjs porque o next.config.mjs lê no build. O teste compara com endpoints.ts.
 */
export const apiRoutes = [
  "admin",
  "analyses",
  "assessment-protocols",
  "assessments",
  "auth",
  "comparisons",
  "dashboard",
  "findings",
  "jobs",
  "media",
  "patients",
  "platform",
  "protocols",
  "rom",
];
