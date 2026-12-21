"use client";
import "./globals.css";
import "./brand.css";
import RootError from "./error";

/** Último recurso: a própria moldura do sistema falhou. */
export default function GlobalError() {
  return (
    <html lang="pt-BR">
      <body>
        <title>KINUA</title>
        <RootError />
      </body>
    </html>
  );
}
