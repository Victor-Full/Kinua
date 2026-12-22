"use client";
import { useState } from "react";
import { ClipboardList, Plus, Settings, Upload, Users } from "lucide-react";
import type { Access } from "@/engines/api/types";
import AccessBadge from "@/features/access/AccessBadge";
import KinuaLogo from "@/shared/brand/KinuaLogo";
import { useContrast } from "@/shared/hooks/useContrast";
import { useTheme } from "@/shared/hooks/useTheme";
import { Button } from "@/shared/ui/Button";
import { useConfirm } from "@/shared/ui/ConfirmProvider";
import { DataTable } from "@/shared/ui/DataTable";
import EmptyState from "@/shared/ui/EmptyState";
import {
  CheckboxField,
  FileButton,
  SearchField,
  SelectField,
  TextAreaField,
  TextField,
} from "@/shared/ui/Field";
import MetricCard from "@/shared/ui/MetricCard";
import { Pagination } from "@/shared/ui/Pagination";
import {
  Badge,
  ErrorMessage,
  Loading,
  LoadError,
  ProgressBar,
  SuccessMessage,
  Warning,
} from "@/shared/ui/feedback";
import {
  colorGroups,
  radiusTokens,
  shadowTokens,
  spaceTokens,
  textTokens,
} from "./tokens";

function Section({
  title,
  source,
  children,
}: {
  title: string;
  /** Arquivo a mexer para mudar esta parte. */
  source: string;
  children: React.ReactNode;
}) {
  return (
    <section className="panel">
      <div className="section-heading">
        <h2>{title}</h2>
        <code>{source}</code>
      </div>
      {children}
    </section>
  );
}

function Colors() {
  return colorGroups.map((group) => (
    <div key={group.title}>
      <h3>{group.title}</h3>
      <ul className="catalog-swatches">
        {group.tokens.map(([token, use]) => (
          <li key={token}>
            <span
              className="catalog-swatch"
              style={{ background: `var(--${token})` }}
            />
            <span>
              <code>--{token}</code>
              <small>{use}</small>
            </span>
          </li>
        ))}
      </ul>
    </div>
  ));
}

function Fields() {
  const [query, setQuery] = useState("");
  return (
    <>
      <div className="form-grid">
        <TextField label="Nome completo" placeholder="Nome do paciente" />
        <TextField label="Data de nascimento" type="date" />
        <SelectField label="Vista" defaultValue="anterior">
          <option value="anterior">Anterior</option>
          <option value="posterior">Posterior</option>
        </SelectField>
        <TextField label="Campo desligado" defaultValue="Texto" disabled />
        <TextAreaField label="Observações" wide />
      </div>
      <CheckboxField defaultChecked>
        Conferi o nivelamento da câmera.
      </CheckboxField>
      <div className="button-row">
        <SearchField
          label="Buscar paciente"
          placeholder="Buscar paciente…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <FileButton accept="image/*" onSelect={() => {}}>
          <Upload size={16} />
          Enviar foto
        </FileButton>
      </div>
    </>
  );
}

const access = (allowed: boolean) =>
  ({ allowed, code: null, days_remaining: null }) as Access;

/** Todas as peças juntas, sem login nem servidor. Só exemplos, nenhum dado real. */
export default function Catalog() {
  const theme = useTheme();
  const contrast = useContrast();
  const confirm = useConfirm();
  const [offset, setOffset] = useState(0);
  return (
    <main className="catalog">
      <header className="page-heading">
        <div>
          <KinuaLogo size={150} />
          <h1>Catálogo visual</h1>
          <p>Todas as peças do sistema em um só lugar, com exemplos.</p>
        </div>
        <div className="button-row">
          <Button
            variant={theme.dark ? "selected" : "secondary"}
            aria-pressed={theme.dark}
            onClick={theme.toggle}
          >
            Tema escuro
          </Button>
          <Button
            variant={contrast.high ? "selected" : "secondary"}
            aria-pressed={contrast.high}
            onClick={contrast.toggle}
          >
            Alto contraste
          </Button>
        </div>
      </header>

      <Section title="Cores" source="app/tokens.css">
        <Colors />
      </Section>

      <Section title="Letras" source="app/tokens.css">
        {textTokens.map((token) => (
          <p key={token} className="catalog-row">
            <code>--{token}</code>
            <span style={{ fontSize: `var(--${token})` }}>
              Análise do movimento
            </span>
          </p>
        ))}
      </Section>

      <Section title="Espaços, cantos e sombras" source="app/tokens.css">
        {spaceTokens.map((token) => (
          <p key={token} className="catalog-row">
            <code>--{token}</code>
            <span
              className="catalog-space"
              style={{ width: `var(--${token})` }}
            />
          </p>
        ))}
        <ul className="catalog-swatches">
          {radiusTokens.map((token) => (
            <li key={token}>
              <span
                className="catalog-swatch"
                style={{ borderRadius: `var(--${token})` }}
              />
              <code>--{token}</code>
            </li>
          ))}
          {shadowTokens.map((token) => (
            <li key={token}>
              <span
                className="catalog-swatch"
                style={{ boxShadow: `var(--${token})` }}
              />
              <code>--{token}</code>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Botões" source="app/styles/ui/button.css">
        <div className="button-row">
          <Button>
            <Plus size={16} />
            Principal
          </Button>
          <Button variant="secondary">Secundário</Button>
          <Button variant="ghost">Discreto</Button>
          <Button variant="text">Ação em texto</Button>
          <Button variant="selected" aria-pressed>
            Escolhido
          </Button>
          <Button variant="icon" aria-label="Configurações">
            <Settings size={18} />
          </Button>
          <Button disabled>Desligado</Button>
        </div>
      </Section>

      <Section title="Campos" source="app/styles/ui/field.css">
        <Fields />
      </Section>

      <Section title="Avisos e selos" source="app/styles/ui/feedback.css">
        <ErrorMessage message="Não foi possível salvar. Tente de novo." />
        <LoadError
          message="Não foi possível carregar os pacientes."
          onRetry={() => {}}
        />
        <Warning>Confira o plano e a iluminação antes de gravar.</Warning>
        <SuccessMessage message="Alterações salvas." />
        <Loading>Carregando pacientes…</Loading>
        <div className="info-box">
          <strong>Informação</strong>
          <p>As medidas são geométricas e não dão diagnóstico.</p>
        </div>
        <div className="button-row">
          <Badge>Em preparação</Badge>
          <Badge tone="positive">Concluída</Badge>
          <Badge tone="live">Ao vivo</Badge>
          <AccessBadge access={access(true)} />
          <AccessBadge access={access(false)} />
        </div>
        <ProgressBar value={0.6} label="Exemplo de progresso" />
      </Section>

      <Section title="Tabela e páginas" source="app/styles/ui/table.css">
        <DataTable
          label="Exemplo de tabela"
          columns={["Paciente", "Data", "Estado"]}
        >
          {["Paciente Exemplo A", "Paciente Exemplo B"].map((name) => (
            <tr key={name}>
              <td>
                <strong>{name}</strong>
                <small>Postural</small>
              </td>
              <td>22/12/2026</td>
              <td>
                <Badge>A revisar</Badge>
              </td>
            </tr>
          ))}
        </DataTable>
        <Pagination offset={offset} size={20} total={60} onMove={setOffset} />
      </Section>

      <Section title="Cartões" source="app/styles/areas/dashboard.css">
        <div className="stat-grid">
          <MetricCard label="Pacientes cadastrados" value={128} icon={Users} />
          <MetricCard
            label="Avaliações no total"
            value={1540}
            icon={ClipboardList}
          />
        </div>
      </Section>

      <Section title="Tela vazia" source="app/styles/ui/feedback.css">
        <EmptyState description="As avaliações aparecem aqui depois do primeiro registro.">
          <Button>Nova avaliação</Button>
        </EmptyState>
      </Section>

      <Section
        title="Pergunta de confirmação"
        source="app/styles/ui/dialog.css"
      >
        <Button
          variant="secondary"
          onClick={() =>
            void confirm({
              title: "Suspender usuário?",
              message: "A pessoa perde o acesso na hora.",
              confirmLabel: "Suspender usuário",
            })
          }
        >
          Abrir exemplo
        </Button>
      </Section>
    </main>
  );
}
