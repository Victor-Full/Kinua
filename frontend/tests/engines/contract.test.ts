import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { kinua } from "@/engines/api/endpoints";
import { parseResponse } from "@/engines/api/contract";
import {
  assessmentSummarySchema,
  frameSchema,
  patientSchema,
} from "@/engines/api/schemas";
import { ContractError } from "@/engines/http/errors";

const patient = {
  id: "p1",
  name: "Paciente Sintético",
  birth_date: "1990-01-01",
  revision: "abc",
  details: { height_cm: 170, sport: "", weight_kg: null },
};

const fetchMock = vi.fn();
const answer = (body: unknown) =>
  fetchMock.mockResolvedValue(new Response(JSON.stringify(body)));
const sent = () => {
  const [url, options = {}] = fetchMock.mock.calls[0] as [string, RequestInit];
  return { url, method: options.method ?? "GET", body: options.body };
};

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("conferência da resposta", () => {
  it("aceita o formato combinado e descarta campos internos", () => {
    const parsed = parseResponse(
      patientSchema,
      { ...patient, clinic_id: "interno" },
      "/patients",
    );
    expect(parsed).toEqual(patient);
  });

  it("recusa resposta fora do formato, com mensagem para o usuário", () => {
    const broken = { ...patient, name: null, details: { sport: {} } };
    let error: unknown;
    try {
      parseResponse(patientSchema, broken, "/patients");
    } catch (reason) {
      error = reason;
    }
    expect(error).toBeInstanceOf(ContractError);
    expect((error as ContractError).fields).toEqual(["name", "details.sport"]);
    expect((error as Error).message).toContain("formato inesperado");
  });

  it("registra só nomes de campos, nunca dados do paciente", () => {
    expect(() =>
      parseResponse(patientSchema, { ...patient, id: 7 }, "/patients"),
    ).toThrow(ContractError);
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logged).toContain("id");
    expect(logged).not.toContain(patient.name);
  });

  it("identifica quando a resposta inteira é inválida", () => {
    expect(() => parseResponse(patientSchema, null, "/patients")).toThrow(
      expect.objectContaining({ fields: ["(raiz)"] }),
    );
  });

  it("aceita quadro de foto, que vem sem medidas por instante", () => {
    const frame = {
      frame_index: 0,
      timestamp_ms: 0,
      phase: "not_applicable",
      landmarks: [],
      measurements: {},
    };
    expect(parseResponse(frameSchema, frame, "/x")).toEqual(frame);
  });
});

describe("operações", () => {
  it("lê e confere listas", async () => {
    answer([patient]);
    expect(await kinua.patientAssessments("p1").catch(() => "recusada")).toBe(
      "recusada",
    );
    expect(sent()).toMatchObject({
      url: "/api/patients/p1/assessments",
      method: "GET",
    });
  });

  it("a busca de pacientes não leva o nome na URL", async () => {
    answer({ items: [patient], total: 1 });
    const body = { q: "Maria", offset: 0, limit: 50 };
    expect(await kinua.searchPatients(body)).toEqual({
      items: [patient],
      total: 1,
    });
    expect(sent()).toMatchObject({
      url: "/api/patients/search",
      method: "POST",
    });
  });

  it("não confunde avaliação resumida com avaliação aberta", async () => {
    const summary = {
      id: "a1",
      patient_id: "p1",
      kind: "postural",
      mode: "camera",
      protocol: "static",
      side: "bilateral",
      status: "draft",
      notes: "",
      conclusion: "",
      created_at: "2026-12-21T10:00:00+00:00",
    };
    expect(parseResponse(assessmentSummarySchema, summary, "/x")).toEqual(
      summary,
    );
    answer(summary);
    await expect(kinua.assessment("a1")).rejects.toThrow(ContractError);
  });

  it("codifica parâmetros de busca", async () => {
    answer([]);
    await kinua.members("platform", {
      q: "ana & cia",
      clinic_id: "",
      status: "active",
    });
    expect(sent().url).toBe(
      "/api/platform/users?q=ana+%26+cia&clinic_id=&status=active",
    );
  });

  it("envia foto com a vista escolhida e devolve o id", async () => {
    answer({ id: "m1", sha256: "x" });
    const media = await kinua.uploadPhoto("a1", new Blob(["x"]), "anterior");
    expect(media).toEqual({ id: "m1" });
    const form = sent().body as FormData;
    expect(form.get("view")).toBe("anterior");
    expect((form.get("file") as File).name).toBe("capture.jpg");
  });

  it("envia vídeo com o nome original", async () => {
    answer({ id: "m2" });
    await kinua.uploadVideo("a1", new File(["x"], "passo.webm"), "posterior");
    expect(sent().url).toBe("/api/assessments/a1/videos");
    expect(((sent().body as FormData).get("file") as File).name).toBe(
      "passo.webm",
    );
  });

  // Tabela de rotas: um erro de digitação aqui só apareceria na clínica.
  const nothing = {} as never;
  it.each<[string, () => Promise<unknown>, string, string]>([
    ["login", () => kinua.login(nothing), "POST", "/auth/login"],
    ["logout", () => kinua.logout(), "POST", "/auth/logout"],
    ["me", () => kinua.me(), "GET", "/auth/me"],
    ["chooseClinic", () => kinua.chooseClinic("c"), "POST", "/auth/clinic"],
    [
      "answerInvite",
      () => kinua.answerInvite("c", true),
      "POST",
      "/auth/invite",
    ],
    ["dashboard", () => kinua.dashboard(), "GET", "/dashboard"],
    ["createPatient", () => kinua.createPatient(nothing), "POST", "/patients"],
    [
      "updatePatient",
      () => kinua.updatePatient("1", nothing),
      "PATCH",
      "/patients/1",
    ],
    [
      "patientAssessments",
      () => kinua.patientAssessments("1"),
      "GET",
      "/patients/1/assessments",
    ],
    ["patientROM", () => kinua.patientROM("1"), "GET", "/patients/1/rom"],
    [
      "createAssessment",
      () => kinua.createAssessment(nothing),
      "POST",
      "/assessments",
    ],
    [
      "updateAssessment",
      () => kinua.updateAssessment("1", nothing),
      "PATCH",
      "/assessments/1",
    ],
    [
      "analysisSeries",
      () => kinua.analysisSeries("1"),
      "GET",
      "/analyses/1/series",
    ],
    [
      "reviewFinding",
      () => kinua.reviewFinding("1", nothing),
      "POST",
      "/findings/1/review",
    ],
    ["compare", () => kinua.compare("1", "2"), "GET", "/comparisons?a=1&b=2"],
    ["media", () => kinua.media("1"), "GET", "/media/1"],
    [
      "analyze",
      () => kinua.analyze("1", nothing),
      "POST",
      "/assessments/1/analyze",
    ],
    ["jobs", () => kinua.jobs("1"), "GET", "/assessments/1/jobs"],
    [
      "createJob",
      () => kinua.createJob("1", nothing),
      "POST",
      "/assessments/1/jobs",
    ],
    ["cancelJob", () => kinua.cancelJob("1"), "POST", "/jobs/1/cancel"],
    ["protocols", () => kinua.protocols(), "GET", "/protocols"],
    [
      "pendingProtocols",
      () => kinua.pendingProtocols(),
      "GET",
      "/protocols/pending",
    ],
    [
      "startProtocol",
      () => kinua.startProtocol("1", "2"),
      "POST",
      "/assessment-protocols",
    ],
    [
      "saveStep",
      () => kinua.saveStep("1", "k", nothing),
      "PATCH",
      "/assessment-protocols/1/steps/k",
    ],
    [
      "captureStep",
      () => kinua.captureStep("1", "k", nothing),
      "POST",
      "/assessment-protocols/1/steps/k/capture",
    ],
    [
      "completeProtocol",
      () => kinua.completeProtocol("1", "ok"),
      "POST",
      "/assessment-protocols/1/complete",
    ],
    ["romMovements", () => kinua.romMovements(), "GET", "/rom/movements"],
    ["startROM", () => kinua.startROM(nothing), "POST", "/rom/assessments"],
    ["previewROM", () => kinua.previewROM(nothing), "POST", "/rom/preview"],
    [
      "createMember",
      () => kinua.createMember("clinic", nothing),
      "POST",
      "/admin/users",
    ],
    [
      "updateMember",
      () => kinua.updateMember("platform", "1", nothing),
      "PATCH",
      "/platform/users/1",
    ],
    [
      "resendInvite",
      () => kinua.resendInvite("clinic", "1"),
      "POST",
      "/admin/users/1/invite",
    ],
    [
      "cancelInvite",
      () => kinua.cancelInvite("platform", "1"),
      "POST",
      "/platform/users/1/invite/cancel",
    ],
    [
      "checkInvite",
      () => kinua.checkInvite("x"),
      "POST",
      "/auth/activate/check",
    ],
    ["activate", () => kinua.activate(nothing), "POST", "/auth/activate"],
    [
      "forgotPassword",
      () => kinua.forgotPassword("a"),
      "POST",
      "/auth/password/forgot",
    ],
    [
      "checkReset",
      () => kinua.checkReset("x"),
      "POST",
      "/auth/password/reset/check",
    ],
    [
      "resetPassword",
      () => kinua.resetPassword(nothing),
      "POST",
      "/auth/password/reset",
    ],
    [
      "changePassword",
      () => kinua.changePassword(nothing),
      "POST",
      "/auth/password",
    ],
    ["keepSession", () => kinua.keepSession(), "POST", "/auth/session/keep"],
    ["devices", () => kinua.devices(), "GET", "/auth/sessions"],
    [
      "closeDevice",
      () => kinua.closeDevice("1"),
      "POST",
      "/auth/sessions/1/close",
    ],
    [
      "closeOtherDevices",
      () => kinua.closeOtherDevices(),
      "POST",
      "/auth/sessions/close-others",
    ],
    ["twoFactor", () => kinua.twoFactor(), "GET", "/auth/two-factor"],
    ["verifyCode", () => kinua.verifyCode("1"), "POST", "/auth/two-factor"],
    [
      "setupTwoFactor",
      () => kinua.setupTwoFactor(""),
      "POST",
      "/auth/two-factor/setup",
    ],
    [
      "enableTwoFactor",
      () => kinua.enableTwoFactor("1"),
      "POST",
      "/auth/two-factor/enable",
    ],
    [
      "newRecoveryCodes",
      () => kinua.newRecoveryCodes("1"),
      "POST",
      "/auth/two-factor/codes",
    ],
    [
      "releaseTwoFactor",
      () => kinua.releaseTwoFactor("1"),
      "POST",
      "/platform/users/1/two-factor/release",
    ],
    ["clinicAudit", () => kinua.clinicAudit(), "GET", "/admin/audit"],
    ["clinics", () => kinua.clinics(), "GET", "/platform/clinics"],
    [
      "createClinic",
      () => kinua.createClinic(nothing),
      "POST",
      "/platform/clinics",
    ],
    [
      "updateClinic",
      () => kinua.updateClinic("1", nothing),
      "PATCH",
      "/platform/clinics/1",
    ],
    [
      "extendClinic",
      () => kinua.extendClinic("1", nothing),
      "POST",
      "/platform/clinics/1/extend",
    ],
    [
      "platformStats",
      () => kinua.platformStats(),
      "GET",
      "/platform/dashboard",
    ],
    ["platformAudit", () => kinua.platformAudit(), "GET", "/platform/audit"],
  ])("%s usa a rota certa", async (_name, call, method, path) => {
    answer({});
    // A resposta vazia pode ser recusada; aqui importa só o pedido enviado.
    await call().catch(() => {});
    expect(sent()).toMatchObject({ url: "/api" + path, method });
  });
});
