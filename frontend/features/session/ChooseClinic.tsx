"use client";
import { kinua } from "@/engines/api/endpoints";
import type { User } from "@/engines/api/types";
import { roleLabels } from "@/engines/domain/labels";
import KinuaLogo from "@/shared/brand/KinuaLogo";
import { useApiAction } from "@/shared/hooks/useApiMutation";
import { Button } from "@/shared/ui/Button";
import { ErrorMessage } from "@/shared/ui/feedback";

/** Para quem trabalha em mais de uma clínica ou recebeu um convite. */
export default function ChooseClinic({
  user,
  onEnter,
  onCancel,
  onLogout,
}: {
  user: User;
  onEnter: (user: User) => void;
  onCancel?: () => void;
  onLogout: () => Promise<void>;
}) {
  const { run, busy, error } = useApiAction();
  const invites = user.clinics.filter((clinic) => clinic.invite);
  const clinics = user.clinics.filter((clinic) => !clinic.invite);
  const act = (task: () => Promise<unknown>) =>
    void run(async () => {
      await task();
      onEnter(await kinua.me());
    });
  return (
    <main className="access-page">
      <section className="panel" aria-busy={busy}>
        <KinuaLogo size={190} />
        <span className="eyebrow">ACESSO PROFISSIONAL</span>
        <h1>Em qual clínica você vai trabalhar?</h1>
        <p>Os pacientes de cada clínica ficam separados.</p>
        {clinics.length > 0 && (
          <ul className="clinic-choices">
            {clinics.map((clinic) => (
              <li key={clinic.id}>
                <Button
                  fullWidth
                  disabled={busy}
                  onClick={() => act(() => kinua.chooseClinic(clinic.id))}
                >
                  {clinic.name}
                </Button>
              </li>
            ))}
          </ul>
        )}
        {!user.clinics.length && (
          <p>Nenhuma clínica disponível. Fale com o administrador.</p>
        )}
        {invites.map((clinic) => (
          <div key={clinic.id} className="info-box">
            <p>
              <strong>{clinic.name}</strong> convidou você como{" "}
              {roleLabels[clinic.role] || clinic.role}.
            </p>
            <Button
              disabled={busy}
              aria-label={`Aceitar convite de ${clinic.name}`}
              onClick={() => act(() => kinua.answerInvite(clinic.id, true))}
            >
              Aceitar
            </Button>{" "}
            <Button
              variant="secondary"
              disabled={busy}
              aria-label={`Recusar convite de ${clinic.name}`}
              onClick={() => act(() => kinua.answerInvite(clinic.id, false))}
            >
              Recusar
            </Button>
          </div>
        ))}
        <ErrorMessage message={error} />
        {onCancel && (
          <Button variant="secondary" disabled={busy} onClick={onCancel}>
            Voltar
          </Button>
        )}{" "}
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => void run(onLogout)}
        >
          Sair
        </Button>
      </section>
    </main>
  );
}
