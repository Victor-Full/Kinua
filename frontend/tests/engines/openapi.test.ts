import * as z from "zod/mini";
import { expect, it, vi } from "vitest";
import { kinua } from "@/engines/api/endpoints";
import openapi from "@/engines/api/openapi.json";

/** Pedaço de JSON Schema, tanto do Zod quanto do OpenAPI. */
type Node = {
  $ref?: string;
  type?: string | string[];
  anyOf?: Node[];
  properties?: Record<string, Node>;
  required?: string[];
  items?: Node;
  additionalProperties?: Node | boolean;
};
type Route = {
  responses: Record<string, { content?: Record<string, { schema: Node }> }>;
};

const parsed = vi.hoisted(() => ({ schema: null as unknown }));
vi.mock("@/engines/api/contract", () => ({
  parseResponse: (schema: unknown) => {
    parsed.schema = schema;
    return {};
  },
}));

const components = openapi.components.schemas as Record<string, Node>;
const paths = openapi.paths as unknown as Record<string, Record<string, Route>>;
const resolve = (node: Node): Node =>
  node.$ref ? resolve(components[node.$ref.split("/").pop()!]) : node;
function options(node: Node): Node[] {
  const found = resolve(node);
  if (found.anyOf) return found.anyOf.flatMap(options);
  if (Array.isArray(found.type))
    return found.type.flatMap((type) => options({ ...found, type }));
  // "integer" também serve onde a tela espera número.
  return [found.type === "integer" ? { type: "number" } : found];
}

/** O que a tela espera e o servidor não promete. */
function gaps(screen: Node, server: Node, path = ""): string[] {
  const expected = options(screen);
  return options(server).flatMap((sent) => {
    const match = expected.find(
      (node) => !node.type || node.type === sent.type,
    );
    if (!match) return [`${path}: servidor pode mandar ${sent.type}`];
    if (match.items) return gaps(match.items, sent.items!, path + "[]");
    return Object.entries(match.properties ?? {}).flatMap(([name, node]) => {
      const field = sent.properties?.[name];
      if (field) return gaps(node, field, `${path}.${name}`);
      // Conteúdo livre da análise: o Zod confere na hora da leitura.
      if (sent.additionalProperties || !match.required?.includes(name))
        return [];
      return [`${path}.${name}: servidor não manda`];
    });
  });
}

const calls = Object.entries(kinua).filter(([name]) => name !== "media");

it.each(calls)("%s: a tela e o servidor combinam", async (_name, call) => {
  const fetchMock = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response("{}"));
  const file = new Blob();
  parsed.schema = null;
  // Os valores não importam: só o endereço e o formato esperado.
  const first = call === kinua.members ? "clinic" : "id";
  const scoped = [
    kinua.createMember,
    kinua.updateMember,
    kinua.resendInvite,
    kinua.cancelInvite,
  ].includes(call as never);
  await (call as (...args: unknown[]) => Promise<unknown>)(
    scoped ? "clinic" : first,
    call === kinua.uploadPhoto || call === kinua.uploadVideo
      ? file
      : call === kinua.members
        ? { q: "", clinic_id: "", status: "" }
        : "id",
    "id",
  );
  const [url, init] = fetchMock.mock.calls[0];
  const asked = String(url).replace(/^\/api|\?.*/g, "");
  const found = Object.entries(paths).find(
    ([template, methods]) =>
      methods[(init?.method ?? "GET").toLowerCase()] &&
      new RegExp(`^${template.replace(/\{\w+\}/g, "[^/]+")}$`).test(asked),
  );
  expect(found, asked).toBeTruthy();
  const { responses } = found![1][(init?.method ?? "GET").toLowerCase()];
  const answer = Object.entries(responses).find(([code]) => code[0] === "2")!;
  const server = answer[1].content!["application/json"].schema;
  const screen = z.toJSONSchema(parsed.schema as z.ZodMiniType) as Node;
  expect(gaps(screen, server)).toEqual([]);
});
