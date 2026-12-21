"use client";
import { Button } from "./Button";

/**
 * O que a pessoa vê quando uma tela quebra. Recarregar a página é o recomeço
 * que resolve todos os casos, inclusive uma versão nova publicada no servidor.
 */
export default function ErrorScreen() {
  return (
    <section className="panel" role="alert">
      <h1>Não foi possível mostrar esta tela</h1>
      <p>
        O que já foi salvo está guardado. Recarregue a tela para continuar. Se o
        problema voltar, avise o responsável pelo sistema.
      </p>
      <div className="button-row">
        <Button onClick={() => window.location.reload()}>
          Recarregar a tela
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            // Carga completa de propósito: descarta o estado que quebrou a tela.
            // eslint-disable-next-line @next/next/no-location-assign-relative-destination
            window.location.assign("/");
          }}
        >
          Ir para o início
        </Button>
      </div>
    </section>
  );
}
