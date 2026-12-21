import type { Metadata } from "next";
import Link from "next/link";
import KinuaLogo from "@/shared/brand/KinuaLogo";
import { routes } from "@/shared/routes";

export const metadata: Metadata = { title: "Página não encontrada" };

export default function NotFound() {
  return (
    <main className="access-page">
      <section className="panel">
        <KinuaLogo size={190} />
        <h1>Página não encontrada</h1>
        <p>O endereço pode ter mudado ou estar incompleto.</p>
        <Link className="button" href={routes.home}>
          Ir para o início
        </Link>
      </section>
    </main>
  );
}
