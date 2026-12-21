// Os mesmos arquivos que o detector pede ao abrir a câmera (~17 MB).
const FILES = [
  "/wasm/vision_wasm_internal.js",
  "/wasm/vision_wasm_internal.wasm",
  "/models/pose_landmarker_lite.task",
];

let started = false;

/**
 * Baixa os arquivos do detector corporal para o cache do navegador enquanto a
 * pessoa posiciona o paciente. Só adianta a espera: o detector continua
 * pedindo e conferindo os arquivos por conta própria.
 */
export async function prefetchDetector(): Promise<void> {
  if (started) return;
  started = true;
  try {
    for (const file of FILES) {
      const response = await fetch(file, { priority: "low" });
      // Sem ler até o fim, o navegador não guarda a resposta.
      await response.body?.pipeTo(new WritableStream());
    }
  } catch {
    // Tenta de novo na próxima captura; o detector avisa se faltar algo.
    started = false;
  }
}
