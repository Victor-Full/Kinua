import Link from "next/link";
import { routes } from "@/shared/routes";
import PublicCard from "./PublicCard";

/** Fim do convite e da recuperação: a pessoa entra com a senha nova. */
export default function PasswordCreated() {
  return (
    <PublicCard label="ACESSO PROFISSIONAL" title="Senha criada" busy={false}>
      <p role="status">Agora entre com o seu e-mail e a senha nova.</p>
      <Link className="button" href={routes.home}>
        Entrar
      </Link>
    </PublicCard>
  );
}
