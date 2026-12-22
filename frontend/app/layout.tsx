import type { Metadata } from "next";
import { connection } from "next/server";
import "./globals.css";
import "./brand.css";
import "./protocols.css";
import AppProviders from "@/shared/providers/AppProviders";
import localFont from "next/font/local";
const manrope = localFont({
  src: "../public/brand/fonts/Manrope-Variable.woff2",
  variable: "--font-manrope",
  display: "swap",
  weight: "200 800",
});
export const metadata: Metadata = {
  title: {
    default: "KINUA · Análise corporal inteligente",
    template: "%s · KINUA",
  },
  description: "Plataforma inteligente de análise corporal e movimento humano.",
  icons: { icon: "/favicon.svg", apple: "/brand/kinua-icon-180.png" },
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
};
export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Página montada a cada pedido: é o que permite o nonce da política de conteúdo.
  await connection();
  return (
    <html lang="pt-BR" className={manrope.variable}>
      <body>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
