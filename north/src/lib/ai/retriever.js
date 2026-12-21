import { useSyncExternalStore } from "react";
import { BM25 } from "./bm25.js";
import { bestSnippet } from "./text.js";
import { maximalMarginalRelevance, nearest, reciprocalRankFusion, rowSimilarity } from "./vectors.js";

/*
  North's retriever: hybrid search over every guide on the site.

    query ──┬─► BM25 (keywords, instant) ─────────────┐
            └─► Web Worker: MiniLM embedding ─► cosine ┴─► Reciprocal Rank Fusion ─► results
                                                                                └─► MMR ─► AI context

  Keyword search is exact and instant ("AP Calc BC"); semantic search
  understands meaning ("I'm bad at standardized tests" finds the test-prep
  strategy sections even though they never use those words). Fusing the two
  ranked lists beats either alone. Keyword results show immediately; semantic
  results merge in as soon as the on-device model is ready.
*/

const state = {
  index: "idle", // idle | loading | ready | error
  model: "idle", // idle | loading | ready | error | unsupported
  progress: 0,
  modelMs: null,
  lastQueryMs: null,
  error: null,
  meta: null,
};
let snapshot = { ...state };
const listeners = new Set();
const emit = () => {
  snapshot = { ...state };
  listeners.forEach((listener) => listener());
};

let kb = null; // { meta, chunks, vectors, dims, bm25 }
let kbPromise = null;
let worker = null;
let nextId = 1;
const pending = new Map();
const queryCache = new Map();

/** Loads the chunk text, vectors and builds the BM25 index (~50 ms). */
export function loadKnowledge() {
  if (kbPromise) return kbPromise;
  state.index = "loading";
  emit();
  kbPromise = Promise.all([
    fetch("/ai/knowledge.json").then((r) => {
      if (!r.ok) throw new Error(`knowledge.json: ${r.status}`);
      return r.json();
    }),
    fetch("/ai/vectors.bin").then((r) => {
      if (!r.ok) throw new Error(`vectors.bin: ${r.status}`);
      return r.arrayBuffer();
    }),
  ])
    .then(([meta, buffer]) => {
      const started = performance.now();
      const chunks = meta.chunks;
      kb = { meta, chunks, dims: meta.dims, vectors: new Int8Array(buffer), bm25: new BM25(chunks) };
      kb.indexMs = Math.round(performance.now() - started);
      state.index = "ready";
      state.meta = {
        model: meta.model,
        dims: meta.dims,
        count: chunks.length,
        vocabulary: kb.bm25.vocabulary.length,
        avgdl: kb.bm25.avgdl,
        vectorBytes: buffer.byteLength,
        quantization: meta.quantization,
        chunking: meta.chunking,
        builtAt: meta.builtAt,
        indexMs: kb.indexMs,
        pages: [...new Set(chunks.map((c) => c.page))].length,
      };
      emit();
      return kb;
    })
    .catch((error) => {
      kbPromise = null;
      state.index = "error";
      state.error = String(error.message || error);
      emit();
      throw error;
    });
  return kbPromise;
}

function getWorker() {
  if (worker || state.model === "unsupported") return worker;
  if (typeof Worker === "undefined" || typeof WebAssembly === "undefined") {
    state.model = "unsupported";
    emit();
    return null;
  }
  worker = new Worker(new URL("./embed.worker.js", import.meta.url), { type: "module" });
  worker.onmessage = ({ data }) => {
    if (data.type === "progress") {
      state.progress = data.total ? data.loaded / data.total : 0;
      emit();
    } else if (data.type === "ready") {
      state.model = "ready";
      state.progress = 1;
      state.modelMs = data.ms;
      emit();
    } else if (data.type === "vector") {
      pending.get(data.id)?.resolve(data);
      pending.delete(data.id);
    } else if (data.type === "error") {
      if (data.id) {
        pending.get(data.id)?.reject(new Error(data.message));
        pending.delete(data.id);
      } else {
        state.model = "error";
        state.error = data.message;
        emit();
      }
    }
  };
  return worker;
}

/** Starts downloading/loading the embedding model in the background. */
export function warmModel() {
  loadKnowledge().catch(() => {});
  const w = getWorker();
  if (w && (state.model === "idle" || state.model === "error")) {
    state.model = "loading";
    emit();
    w.postMessage({ type: "load" });
  }
}

/** Embeds a query on-device. Resolves to a Float32Array(384). */
export function embed(text) {
  const key = text.trim().toLowerCase();
  if (queryCache.has(key)) return Promise.resolve(queryCache.get(key));
  const w = getWorker();
  if (!w) return Promise.reject(new Error("Embedding model unavailable"));
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage({ type: "embed", id, text });
  }).then(({ vector, ms }) => {
    state.lastQueryMs = ms;
    emit();
    if (queryCache.size > 100) queryCache.delete(queryCache.keys().next().value);
    queryCache.set(key, vector);
    return vector;
  });
}

function decorate(entry, query) {
  const chunk = kb.chunks[entry.index];
  return {
    ...entry,
    chunk,
    snippet: bestSnippet(chunk.text, query),
  };
}

/**
 * Hybrid search. With `semantic: false` (or before the model is ready) it
 * returns keyword-only results immediately.
 *
 * Returns { results, keyword, semantic, mode, ms } where `keyword` and
 * `semantic` are the individual ranked lists (used by the "How it works"
 * playground to show how fusion changes the order).
 */
export async function search(query, { limit = 8, semantic = true, prefix = true } = {}) {
  const started = performance.now();
  await loadKnowledge();
  const trimmed = query.trim();
  if (!trimmed) return { results: [], keyword: [], semantic: [], mode: "empty", ms: 0 };

  const keyword = kb.bm25.search(trimmed, { limit: 50, prefix });
  let vector = [];
  let mode = "keyword";

  if (semantic && state.model === "ready") {
    try {
      const q = await embed(trimmed);
      // Drop weak matches so unrelated chunks don't sneak in through fusion.
      vector = nearest(q, kb.vectors, kb.chunks.length, kb.dims, 50).filter((r) => r.score > 0.18);
      mode = "hybrid";
    } catch {
      mode = "keyword";
    }
  }

  const fused = reciprocalRankFusion([
    { name: "keyword", results: keyword },
    { name: "semantic", results: vector },
  ]);

  return {
    results: fused.slice(0, limit).map((entry) => decorate(entry, trimmed)),
    keyword: keyword.slice(0, limit).map((entry) => decorate(entry, trimmed)),
    semantic: vector.slice(0, limit).map((entry) => decorate(entry, trimmed)),
    mode,
    ms: Math.round(performance.now() - started),
  };
}

/**
 * Context for the AI advisor: hybrid top 20, then MMR down to `count`
 * diverse chunks. Waits briefly for the model so answers get semantic
 * context when possible.
 */
export async function retrieveContext(query, { count = 6 } = {}) {
  await loadKnowledge();
  if (state.model === "loading") {
    await Promise.race([
      new Promise((resolve) => {
        const check = () => (state.model !== "loading" ? resolve() : setTimeout(check, 150));
        check();
      }),
      new Promise((resolve) => setTimeout(resolve, 6000)),
    ]);
  }
  const { results, mode } = await search(query, { limit: 20, prefix: false });
  const diverse = maximalMarginalRelevance(
    results,
    (a, b) => rowSimilarity(kb.vectors, a, b, kb.dims),
    { count, lambda: 0.72 }
  );
  return { chunks: diverse, mode };
}

/** Similarity of free text to specific chunks (used for scholarship fit). */
export async function scoreChunks(text, predicate) {
  await loadKnowledge();
  const q = await embed(text);
  const out = [];
  kb.chunks.forEach((chunk, row) => {
    if (!predicate(chunk)) return;
    let sum = 0;
    const offset = row * kb.dims;
    for (let i = 0; i < kb.dims; i += 1) sum += q[i] * kb.vectors[offset + i];
    out.push({ chunk, score: sum / 127 });
  });
  return out;
}

export function getChunk(id) {
  return kb?.chunks[id] || null;
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** React hook: live status of the index and on-device model. */
export function useRetrieverStatus() {
  return useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
}
