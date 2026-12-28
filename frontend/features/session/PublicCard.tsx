import KinuaLogo from "@/shared/brand/KinuaLogo";
import { useContrast } from "@/shared/hooks/useContrast";
import { useTheme } from "@/shared/hooks/useTheme";

/** Moldura das telas que abrem sem login, a partir de um e-mail. */
export default function PublicCard({
  label,
  title,
  busy,
  children,
}: {
  label: string;
  title: string;
  busy: boolean;
  children: React.ReactNode;
}) {
  useTheme();
  useContrast();
  return (
    <main className="access-page">
      <section className="panel" aria-busy={busy}>
        <KinuaLogo size={190} />
        <span className="eyebrow">{label}</span>
        <h1>{title}</h1>
        {children}
      </section>
    </main>
  );
}
