"use client";
import { useState } from "react";
import { ArrowUpRight, ClipboardList } from "lucide-react";
import { kinua } from "@/engines/api/endpoints";
import type { Patient } from "@/engines/api/types";
import { useApiMutation } from "@/shared/hooks/useApiMutation";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { queries } from "@/shared/api/queries";
import EmptyState from "@/shared/ui/EmptyState";
import { Button } from "@/shared/ui/Button";
import { DataTable } from "@/shared/ui/DataTable";
import { ErrorMessage } from "@/shared/ui/feedback";
import { SelectField } from "@/shared/ui/Field";

export default function ProtocolCatalog({
  patients,
  patientId,
  onOpen,
}: {
  patients: Patient[];
  patientId?: string;
  onOpen: (id: string) => void;
}) {
  const [category, setCategory] = useState(""),
    [selectedPatient, setPatient] = useState(
      patientId || patients[0]?.id || "",
    );
  const { data: catalog, error: catalogError } = useApiQuery(
    queries.protocols(),
  );
  const { data: pending = [], error: pendingError } = useApiQuery(
    queries.pendingProtocols(),
  );
  const start = useApiMutation((versionId: string) =>
    kinua.startProtocol(selectedPatient, versionId),
  );
  const error = start.error || catalogError || pendingError;
  return (
    <>
      <section className="panel">
        <span className="eyebrow">KINUA ASSESSMENT PROTOCOLS</span>
        <h2>Um roteiro para cada avaliação</h2>
        <p className="muted">
          Escolha a finalidade, registre as etapas e retome de onde parou. A
          condução permanece com o profissional.
        </p>
        <ErrorMessage message={error} />
        <div className="form-grid">
          <SelectField
            label="Paciente do protocolo"
            value={selectedPatient}
            onChange={(e) => setPatient(e.target.value)}
          >
            <option value="">Selecione</option>
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Categoria"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">Todas as regiões</option>
            {catalog?.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </SelectField>
        </div>
        {!catalog && !error && <p role="status">Carregando protocolos…</p>}
        <div className="protocol-cards">
          {catalog?.versions
            .filter((v) => !category || v.protocol.category_id === category)
            .map((v) => (
              <article className="protocol-card" key={v.id}>
                <ClipboardList size={22} />
                <h3>{v.protocol.name}</h3>
                <p className="muted small">
                  {v.definition.steps.length} etapas · versão {v.version}
                </p>
                <p className="small">
                  {v.definition.steps.filter((s) => s.available).length} etapas
                  disponíveis nesta rodada.
                </p>
                <Button
                  disabled={start.busy || !selectedPatient}
                  onClick={() =>
                    start.run(v.id, (r) => onOpen(r.assessment_id))
                  }
                >
                  Iniciar protocolo <ArrowUpRight size={15} />
                </Button>
              </article>
            ))}
        </div>
        {!patients.length && (
          <p className="info-box">
            Cadastre um paciente para iniciar um protocolo.
          </p>
        )}
      </section>
      <section className="panel">
        <h2>Protocolos em andamento</h2>
        {pending.length ? (
          <DataTable
            columns={["Paciente", "Protocolo", "Progresso", "Retomar"]}
          >
            {pending.map((p) => (
              <tr key={p.assessment.id}>
                <td>
                  {patients.find((x) => x.id === p.assessment.patient_id)?.name}
                </td>
                <td>
                  {p.name} · {p.version}
                </td>
                <td>
                  {p.completed_steps}/{p.total_steps}
                </td>
                <td>
                  <Button
                    variant="text"

                    onClick={() => onOpen(p.assessment.id)}
                  >
                    Continuar
                  </Button>
                </td>
              </tr>
            ))}
          </DataTable>
        ) : (
          <EmptyState
            title="Nenhum roteiro pendente"
            description="Os protocolos iniciados poderão ser retomados aqui."
          />
        )}
      </section>
    </>
  );
}
