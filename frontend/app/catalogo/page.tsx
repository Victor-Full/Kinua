import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Catalog from "@/features/catalog/Catalog";

export const metadata: Metadata = { title: "Catálogo visual" };

/** Fica fora do ar nas clínicas. Aparece em `npm run dev` ou com CATALOGO=1. */
export default function CatalogPage() {
  const visible =
    process.env.NODE_ENV === "development" || process.env.CATALOGO === "1";
  if (!visible) notFound();
  return <Catalog />;
}
