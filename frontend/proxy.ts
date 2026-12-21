import { NextResponse, type NextRequest } from "next/server";
import { pagePolicy, transportSecurity } from "@/engines/security/csp";

const CSP = "Content-Security-Policy";

/** Cada página sai com um nonce novo; o Next o coloca nos próprios scripts. */
export function proxy(request: NextRequest) {
  const policy = pagePolicy({
    nonce: Buffer.from(crypto.randomUUID()).toString("base64"),
    development: process.env.NODE_ENV === "development",
  });
  const headers = new Headers(request.headers);
  headers.set(CSP, policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set(CSP, policy);
  const transport = transportSecurity(process.env.HSTS_MAX_AGE);
  if (transport) response.headers.set("Strict-Transport-Security", transport);
  return response;
}

export const config = {
  // Fora daqui: a API (envios de até 101 MB não devem passar por esta função)
  // e os arquivos estáticos, que recebem cabeçalhos no next.config.mjs.
  matcher: [
    "/((?!api/|_next/static/|brand/|wasm/|models/|pose-worker\\.js|favicon\\.|icon\\.svg|robots\\.txt|manifest\\.webmanifest).*)",
  ],
};
