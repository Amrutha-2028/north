/*
  Runs the sentence-embedding model off the main thread, so typing and
  scrolling stay smooth while the model works.

  The model (all-MiniLM-L6-v2, 8-bit ONNX, ~23 MB) downloads once from the
  Hugging Face hub and is kept in the browser's Cache Storage; after that it
  loads from disk and works offline. Inference runs in WebAssembly on the
  student's own device: the text being embedded never leaves it.

  Messages in:  { type: "load" } | { type: "embed", id, text }
  Messages out: { type: "progress", loaded, total } | { type: "ready", ms }
                { type: "vector", id, vector, ms } | { type: "error", id?, message }
*/
import { pipeline, env } from "@huggingface/transformers";

const MODEL = "Xenova/all-MiniLM-L6-v2";

env.allowLocalModels = false;
env.useBrowserCache = true;

let extractorPromise = null;
const fileProgress = new Map();

function load() {
  if (!extractorPromise) {
    const started = performance.now();
    extractorPromise = pipeline("feature-extraction", MODEL, {
      dtype: "q8",
      device: "wasm",
      progress_callback: (event) => {
        if (event.status === "progress" && event.total) {
          fileProgress.set(event.file, [event.loaded, event.total]);
          let loaded = 0;
          let total = 0;
          fileProgress.forEach(([l, t]) => {
            loaded += l;
            total += t;
          });
          self.postMessage({ type: "progress", loaded, total });
        }
      },
    }).then((extractor) => {
      self.postMessage({ type: "ready", ms: Math.round(performance.now() - started) });
      return extractor;
    });
    extractorPromise.catch((error) => {
      extractorPromise = null;
      self.postMessage({ type: "error", message: String(error?.message || error) });
    });
  }
  return extractorPromise;
}

self.onmessage = async ({ data }) => {
  if (data.type === "load") {
    load().catch(() => {});
    return;
  }
  if (data.type === "embed") {
    try {
      const extractor = await load();
      const started = performance.now();
      const output = await extractor(data.text, { pooling: "mean", normalize: true });
      const vector = new Float32Array(output.data);
      self.postMessage({ type: "vector", id: data.id, vector, ms: Math.round(performance.now() - started) }, [vector.buffer]);
    } catch (error) {
      self.postMessage({ type: "error", id: data.id, message: String(error?.message || error) });
    }
  }
};
