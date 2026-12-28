import { mkdir, cp, writeFile, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { build } from "esbuild";
await mkdir("public/models", { recursive: true });
await cp("node_modules/@mediapipe/tasks-vision/wasm", "public/wasm", {
  recursive: true,
});
const url =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
const model = "public/models/pose_landmarker_lite.task";
// O manifesto é obrigatório: sem o hash esperado, nada é baixado nem gravado.
const { sha256 } = JSON.parse(
  await readFile("vision/model-manifest.json", "utf8"),
);
if (!/^[0-9a-f]{64}$/.test(sha256))
  throw new Error("Manifesto sem o hash do modelo. Não executar.");
let data;
let downloaded = false;
try {
  data = await readFile(model);
} catch {
  const response = await fetch(url);
  if (!response.ok)
    throw new Error("Falha no download do modelo: " + response.status);
  data = Buffer.from(await response.arrayBuffer());
  downloaded = true;
}
const hash = createHash("sha256").update(data).digest("hex");
if (hash !== sha256)
  throw new Error("Hash do modelo diferente do manifesto. Não executar.");
if (downloaded) await writeFile(model, data);
await build({
  entryPoints: ["vision/pose.worker.ts"],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "es2022",
  outfile: "public/pose-worker.js",
  minify: true,
});
console.log("Modelo local verificado e worker preparado. SHA256: " + hash);
