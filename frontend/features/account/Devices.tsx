"use client";
import { useState } from "react";
import { kinua } from "@/engines/api/endpoints";
import { formatDateTime } from "@/engines/domain/formatters";
import { queries } from "@/shared/api/queries";
import { useApiAction } from "@/shared/hooks/useApiMutation";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { Button } from "@/shared/ui/Button";
import { DataTable } from "@/shared/ui/DataTable";
import { ErrorMessage, SuccessMessage } from "@/shared/ui/feedback";

/** Onde a conta está aberta agora, com o botão de desconectar. */
export default function Devices() {
  const list = useApiQuery(queries.devices());
  const { run, busy, error } = useApiAction({
    invalidates: [queries.devices().queryKey],
  });
  const [message, setMessage] = useState("");
  const devices = list.data ?? [];

  async function close(task: () => Promise<unknown>, done: string) {
    setMessage("");
    if (await run(task)) setMessage(done);
  }

  return (
    <section className="panel" aria-busy={busy || list.loading}>
      <h2>Aparelhos conectados</h2>
      <p>
        Não reconhece algum? Desconecte e troque a senha. A sessão também
        encerra sozinha depois de um tempo sem uso.
      </p>
      <DataTable
        label="Aparelhos conectados"
        columns={["Aparelho", "Entrou em", "Último uso", "Ação"]}
      >
        {devices.map((device) => (
          <tr key={device.id}>
            <td>{device.device}</td>
            <td>{formatDateTime(device.created_at)}</td>
            <td>
              {device.current
                ? "Este aparelho"
                : formatDateTime(device.last_seen_at)}
            </td>
            <td>
              {!device.current && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  aria-label={`Desconectar ${device.device}`}
                  onClick={() =>
                    void close(
                      () => kinua.closeDevice(device.id),
                      "Aparelho desconectado.",
                    )
                  }
                >
                  Desconectar
                </Button>
              )}
            </td>
          </tr>
        ))}
      </DataTable>
      {devices.length > 2 && (
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() =>
            void close(
              kinua.closeOtherDevices,
              "Os outros aparelhos foram desconectados.",
            )
          }
        >
          Desconectar todos os outros
        </Button>
      )}
      <ErrorMessage message={error || list.error} />
      <SuccessMessage message={message} />
    </section>
  );
}
