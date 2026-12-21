// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { Users } from "lucide-react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { notifyAccessDenied } from "@/engines/session/access";
import { Button } from "@/shared/ui/Button";
import { ConfirmProvider, useConfirm } from "@/shared/ui/ConfirmProvider";
import { DataTable } from "@/shared/ui/DataTable";
import EmptyState from "@/shared/ui/EmptyState";
import ErrorScreen from "@/shared/ui/ErrorScreen";
import {
  Badge,
  ErrorMessage,
  Loading,
  LoadError,
  ProgressBar,
} from "@/shared/ui/feedback";
import { Pagination } from "@/shared/ui/Pagination";
import {
  CheckboxField,
  FileButton,
  SearchField,
  SelectField,
  TextAreaField,
  TextField,
} from "@/shared/ui/Field";
import MetricCard from "@/shared/ui/MetricCard";

afterEach(cleanup);

describe("Button", () => {
  it("não envia formulário, a menos que seja pedido", () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Button>Comum</Button>
        <Button type="submit">Salvar</Button>
      </form>,
    );
    fireEvent.click(screen.getByText("Comum"));
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Salvar"));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("soma variante, largura e classe extra", () => {
    render(
      <>
        <Button variant="secondary" fullWidth className="extra">
          A
        </Button>
        <Button variant="icon" aria-label="Sair">
          x
        </Button>
        <Button>B</Button>
      </>,
    );
    expect(screen.getByText("A").className).toBe("secondary full extra");
    expect(screen.getByRole("button", { name: "Sair" }).className).toBe(
      "icon-button",
    );
    expect(screen.getByText("B").hasAttribute("class")).toBe(false);
  });
});

describe("campos", () => {
  it("todo campo é encontrado pelo rótulo", () => {
    render(
      <>
        <TextField label="Nome" defaultValue="Ana" wide />
        <TextAreaField label="Notas" defaultValue="ok" />
        <SelectField label="Lado" defaultValue="left">
          <option value="right">Direito</option>
          <option value="left">Esquerdo</option>
        </SelectField>
        <SelectField label="FPS" className="fps-label" />
        <CheckboxField defaultChecked>Confirmei a vista.</CheckboxField>
        <SearchField label="Buscar" defaultValue="an" />
      </>,
    );
    const value = (label: string) =>
      screen.getByLabelText<HTMLInputElement>(label).value;
    expect(value("Nome")).toBe("Ana");
    expect(value("Notas")).toBe("ok");
    expect(value("Lado")).toBe("left");
    expect(value("Buscar")).toBe("an");
    expect(
      screen.getByLabelText<HTMLInputElement>("Confirmei a vista.").checked,
    ).toBe(true);
    expect(screen.getByLabelText("Nome").closest("label")?.className).toBe(
      "span2",
    );
    expect(screen.getByLabelText("FPS").closest("label")?.className).toBe(
      "fps-label",
    );
  });

  it("FileButton entrega o arquivo e ignora seleção vazia", () => {
    const onSelect = vi.fn();
    render(
      <FileButton accept="image/png" onSelect={onSelect}>
        Enviar foto
      </FileButton>,
    );
    const input = screen.getByLabelText("Enviar foto");
    fireEvent.change(input, { target: { files: [] } });
    expect(onSelect).not.toHaveBeenCalled();
    const file = new File(["x"], "a.png");
    fireEvent.change(input, { target: { files: [file] } });
    expect(onSelect).toHaveBeenCalledWith(file);
  });
});

describe("retorno ao usuário", () => {
  it("ErrorMessage só aparece com mensagem e pode ter uma ação", () => {
    const { rerender } = render(<ErrorMessage message="" />);
    expect(screen.queryByRole("alert")).toBeNull();
    rerender(
      <ErrorMessage message="Falhou." action={<Button>Repetir</Button>} />,
    );
    expect(screen.getByRole("alert").textContent).toBe("Falhou. Repetir");
  });

  it("ProgressBar informa a porcentagem e respeita os limites", () => {
    const { rerender } = render(<ProgressBar value={0.426} label="Vídeo" />);
    const bar = screen.getByRole("progressbar", { name: "Vídeo" });
    expect(bar.getAttribute("aria-valuenow")).toBe("43");
    rerender(<ProgressBar value={1.7} label="Vídeo" />);
    expect(bar.getAttribute("aria-valuenow")).toBe("100");
  });

  it("Badge, tabela, estado vazio e métrica", () => {
    render(
      <>
        <Badge tone="positive">Concluída</Badge>
        <Badge>Rascunho</Badge>
        <DataTable label="Acessos" columns={["Data", "Ação"]}>
          <tr>
            <td>hoje</td>
            <td>login</td>
          </tr>
        </DataTable>
        <EmptyState description="Nada aqui." />
        <MetricCard label="Pacientes" value={1234} icon={Users} />
      </>,
    );
    expect(screen.getByText("Concluída").className).toBe("badge positive");
    expect(screen.getByText("Rascunho").className).toBe("badge");
    expect(
      screen.getAllByRole("columnheader").map((c) => c.textContent),
    ).toEqual(["Data", "Ação"]);
    expect(screen.getByText("Nada aqui.")).toBeTruthy();
    expect(screen.getByText("1.234")).toBeTruthy();
  });
});

describe("useConfirm", () => {
  let answers: Promise<boolean>[] = [];
  function Screen() {
    const confirm = useConfirm();
    return (
      <Button
        onClick={() => {
          answers.push(
            confirm({
              title: "Suspender?",
              message: "Perde o acesso.",
              confirmLabel: "Suspender",
            }),
          );
        }}
      >
        Abrir
      </Button>
    );
  }
  const open = () => {
    answers = [];
    render(<Screen />, { wrapper: ConfirmProvider });
    fireEvent.click(screen.getByText("Abrir"));
    return screen.getByRole("alertdialog", { name: "Suspender?" });
  };

  it("confirma só quando o usuário escolhe a ação", async () => {
    open();
    fireEvent.click(screen.getByText("Suspender"));
    expect(await answers[0]).toBe(true);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("cancela pelo botão, pela tecla Esc ou por sessão encerrada", async () => {
    open();
    fireEvent.click(screen.getByText("Cancelar"));
    expect(await answers[0]).toBe(false);
    cleanup();

    fireEvent(open(), new Event("cancel", { cancelable: true }));
    expect(await answers[0]).toBe(false);
    cleanup();

    open();
    act(() => notifyAccessDenied({ code: "session_expired" }));
    expect(await answers[0]).toBe(false);
  });

  it("nova pergunta cancela a anterior", async () => {
    open();
    fireEvent.click(screen.getByText("Abrir"));
    expect(await answers[0]).toBe(false);
    fireEvent.click(screen.getByText("Suspender"));
    expect(await answers[1]).toBe(true);
  });

  it("avisa o programador se faltar o provider", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<Screen />)).toThrow("ConfirmProvider");
    vi.restoreAllMocks();
  });
});

describe("LoadError", () => {
  it("mostra o erro e tenta de novo", () => {
    const retry = vi.fn();
    render(<LoadError message="Falhou" onRetry={retry} />);
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(retry).toHaveBeenCalledOnce();
  });
  it("não aparece sem erro, e o carregamento é anunciado", () => {
    render(
      <>
        <LoadError message="" onRetry={() => {}} />
        <Loading>Carregando…</Loading>
      </>,
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Carregando…");
  });
});

it("tela quebrada oferece recarregar ou voltar ao início", () => {
  const reload = vi
    .spyOn(window.location, "reload")
    .mockImplementation(() => {});
  const assign = vi
    .spyOn(window.location, "assign")
    .mockImplementation(() => {});
  render(<ErrorScreen />);
  expect(screen.getByRole("alert").textContent).toContain("já foi salvo");
  fireEvent.click(screen.getByRole("button", { name: "Recarregar a tela" }));
  expect(reload).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "Ir para o início" }));
  expect(assign).toHaveBeenCalledWith("/");
});

describe("Pagination", () => {
  const show = (offset: number, total: number, onMove = vi.fn()) => {
    render(
      <Pagination offset={offset} size={50} total={total} onMove={onMove} />,
    );
    return onMove;
  };
  const button = (name: string) =>
    screen.getByRole<HTMLButtonElement>("button", { name });

  it("some quando tudo cabe em uma página", () => {
    show(0, 50);
    expect(screen.queryByRole("navigation")).toBeNull();
  });
  it("diz onde a pessoa está e avança", () => {
    const onMove = show(0, 1234);
    expect(screen.getByRole("status").textContent).toBe("1–50 de 1.234");
    expect(button("Anteriores").disabled).toBe(true);
    fireEvent.click(button("Próximos"));
    expect(onMove).toHaveBeenCalledWith(50);
  });
  it("para na última página", () => {
    const onMove = show(100, 120);
    expect(screen.getByRole("status").textContent).toBe("101–120 de 120");
    expect(button("Próximos").disabled).toBe(true);
    fireEvent.click(button("Anteriores"));
    expect(onMove).toHaveBeenCalledWith(50);
  });
});
