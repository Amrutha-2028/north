import { embed } from "./retriever.js";
import { tokenize } from "./text.js";
import { computeGpa, formatGpa } from "../gpa.js";

/*
  Client side of Ask North: talks to /api/ask and, when no AI key is
  configured (or the network is down), builds an on-device extractive answer
  instead.
*/

/** Streams /api/ask. Calls onEvent for every NDJSON event. */
export async function streamAnswer({ messages, chunkIds, profile, signal, onEvent }) {
  const response = await fetch("/api/ask", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ messages, chunkIds, profile }),
    signal,
  });

  if (!response.ok || !response.body) {
    const data = await response.json().catch(() => ({}));
    const error = new Error(data.error || `HTTP ${response.status}`);
    error.status = response.status;
    error.code = data.error;
    throw error;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newline;
    while ((newline = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (line) onEvent(JSON.parse(line));
    }
  }
  if (buffer.trim()) onEvent(JSON.parse(buffer));
}

const jaccard = (a, b) => {
  const A = new Set(a);
  const B = new Set(b);
  let inter = 0;
  A.forEach((x) => B.has(x) && inter++);
  return inter / Math.max(1, A.size + B.size - inter);
};

/**
 * Extractive answer: the sentences from the retrieved sections that are
 * closest in meaning to the question (cosine similarity of on-device
 * embeddings, or keyword overlap if the model isn't loaded), skipping
 * near-duplicates, kept in reading order with their source number.
 */
export async function extractiveAnswer(question, sources, { semantic }) {
  const candidates = [];
  sources.slice(0, 4).forEach((chunk, sourceIndex) => {
    chunk.text
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.split(" ").length >= 6 && s.length < 400)
      .slice(0, 10)
      .forEach((sentence, position) => candidates.push({ sentence, sourceIndex, position, tokens: tokenize(sentence) }));
  });
  if (!candidates.length) return [];

  if (semantic) {
    const q = await embed(question);
    for (const candidate of candidates) {
      const v = await embed(candidate.sentence);
      let dot = 0;
      for (let i = 0; i < q.length; i += 1) dot += q[i] * v[i];
      candidate.score = dot;
    }
  } else {
    const qTokens = new Set(tokenize(question));
    candidates.forEach((c) => {
      c.score = c.tokens.filter((t) => qTokens.has(t)).length / Math.sqrt(c.tokens.length + 1);
    });
  }

  const picked = [];
  for (const candidate of [...candidates].sort((a, b) => b.score - a.score)) {
    if (picked.length >= 4) break;
    if (picked.some((p) => jaccard(p.tokens, candidate.tokens) > 0.5)) continue;
    picked.push(candidate);
  }
  return picked.sort((a, b) => a.sourceIndex - b.sourceIndex || a.position - b.position);
}

/** The opt-in personal context: a short summary of what North has saved. */
export function buildProfileSummary({ profile, gpaState, goals, resume }) {
  const summary = {};
  const copy = ["grade", "gradYear", "state", "intendedMajor", "interests", "citizenship", "financialNeed"];
  copy.forEach((key) => {
    if (profile?.[key]) summary[key] = String(profile[key]);
  });
  const weighted = computeGpa(gpaState, true);
  const unweighted = computeGpa(gpaState, false);
  if (weighted !== null) summary.weightedGpa = formatGpa(weighted);
  if (unweighted !== null) summary.unweightedGpa = formatGpa(unweighted);

  const openGoals = (Array.isArray(goals) ? goals : []).filter((g) => !g.completed).map((g) => g.title).filter(Boolean);
  if (openGoals.length) summary.goals = openGoals.slice(0, 8).join("; ");

  const activities = (resume?.sections || [])
    .flatMap((section) => section.entries || [])
    .map((entry) => [entry.title, entry.organization].filter(Boolean).join(" at "))
    .filter(Boolean);
  if (activities.length) summary.activities = activities.slice(0, 12).join("; ");
  return summary;
}

export const PROFILE_LABELS = {
  grade: "Grade",
  gradYear: "Graduation year",
  state: "State",
  intendedMajor: "Intended major",
  interests: "Interests",
  citizenship: "Citizenship",
  financialNeed: "Financial need",
  weightedGpa: "Weighted GPA",
  unweightedGpa: "Unweighted GPA",
  goals: "Open goals",
  activities: "Activities",
};
