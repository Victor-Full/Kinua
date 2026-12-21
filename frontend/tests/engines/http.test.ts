import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, apiBlob, patch, post, upload } from "@/engines/http/client";
import { ApiError, errorMessage } from "@/engines/http/errors";
import { onAccessDenied } from "@/engines/session/access";

const fetchMock = vi.fn();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
const sent = () => {
  const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
  return { url, options, headers: options.headers as Headers };
};

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("window", new EventTarget());
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe("requisições", () => {
  it("envia sessão e cabeçalho de proteção em toda chamada", async () => {
    fetchMock.mockResolvedValue(json({ id: "1" }));
    expect(await api("/auth/me")).toEqual({ id: "1" });
    const { url, options, headers } = sent();
    expect(url).toBe("/api/auth/me");
    expect(options.credentials).toBe("include");
    expect(headers.get("X-Requested-With")).toBe("Biometria");
    expect(headers.get("Content-Type")).toBe("application/json");
  });

  it.each([
    ["POST", post],
    ["PATCH", patch],
  ])("%s serializa o corpo em JSON", async (method, send) => {
    fetchMock.mockResolvedValue(json({}));
    await send("/patients", { name: "Ana" });
    expect(sent().options.method).toBe(method);
    expect(sent().options.body).toBe('{"name":"Ana"}');
  });

  it("deixa o navegador definir o Content-Type de arquivos", async () => {
    fetchMock.mockResolvedValue(json({}));
    await upload("/videos", new FormData());
    expect(sent().headers.has("Content-Type")).toBe(false);
    expect(sent().headers.get("X-Requested-With")).toBe("Biometria");
  });

  it("devolve conteúdo binário", async () => {
    fetchMock.mockResolvedValue(new Response("pdf"));
    expect(await (await apiBlob("/report", "falhou")).text()).toBe("pdf");
  });
});

describe("erros", () => {
  const failure = async (response: Response) => {
    fetchMock.mockResolvedValue(response);
    return (await api("/x").catch((e) => e)) as ApiError;
  };

  it("mostra a mensagem do backend e guarda o status", async () => {
    const error = await failure(json({ detail: "Conflito." }, 409));
    expect(error).toBeInstanceOf(ApiError);
    expect(error.message).toBe("Conflito.");
    expect(error.status).toBe(409);
  });

  it("resume erros de validação", async () => {
    const error = await failure(json({ detail: [{ loc: ["name"] }] }, 422));
    expect(error.message).toContain("Confira os campos");
  });

  it("usa mensagem genérica sem detalhe ou sem JSON", async () => {
    expect((await failure(json({}, 500))).message).toBe(
      "Falha na solicitação.",
    );
    expect(
      (await failure(new Response("<html>", { status: 502 }))).message,
    ).toBe("Não foi possível conectar ao servidor.");
  });

  it("não expõe erro de rede do navegador", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(api("/x")).rejects.toThrow(
      "Não foi possível conectar ao servidor",
    );
  });

  it("usa o texto do chamador quando o download falha sem detalhe", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 500 }));
    await expect(apiBlob("/report", "Sem relatório.")).rejects.toThrow(
      "Sem relatório.",
    );
  });

  it("errorMessage aceita qualquer valor lançado", () => {
    expect(errorMessage(new Error("Falhou"))).toBe("Falhou");
    expect(errorMessage("texto")).toBe("Falha na solicitação.");
  });
});

describe("sessão e acesso", () => {
  const denied = async (response: Response, blob = false) => {
    const listener = vi.fn();
    const off = onAccessDenied(listener);
    fetchMock.mockResolvedValue(response);
    await (blob ? apiBlob("/x", "erro") : api("/x")).catch(() => {});
    off();
    return listener;
  };

  it("401 encerra a sessão, inclusive em downloads", async () => {
    for (const blob of [false, true])
      expect(
        await denied(json({ detail: "Sessão expirada." }, 401), blob),
      ).toHaveBeenCalledWith({ code: "session_expired" });
  });

  it("403 com código repassa o motivo do bloqueio", async () => {
    const detail = { code: "subscription_expired", plan: "Mensal" };
    expect(await denied(json({ detail }, 403))).toHaveBeenCalledWith(detail);
  });

  it("403 comum não derruba a sessão", async () => {
    expect(
      await denied(json({ detail: "Restrito." }, 403)),
    ).not.toHaveBeenCalled();
  });

  it("para de ouvir depois de removido", async () => {
    const listener = vi.fn();
    onAccessDenied(listener)();
    await denied(json({ detail: "x" }, 401));
    expect(listener).not.toHaveBeenCalled();
  });
});
