/*
  Shared helpers for North's serverless AI endpoints (Vercel functions).
  Files under api/_lib are not deployed as endpoints.

  Design notes
  - The Anthropic API key stays on the server (ANTHROPIC_API_KEY in Vercel's
    environment variables). The browser never sees it.
  - The browser sends chunk *ids* chosen by its on-device retriever, never
    raw context text. The server looks the text up in its own copy of the
    knowledge base, so this endpoint can't be used as a free general-purpose
    proxy with arbitrary prompts stuffed into "context".
  - Every input is length-checked, and each IP gets a small request budget.
*/
import Anthropic from "@anthropic-ai/sdk";
import knowledge from "../../public/ai/knowledge.json" with { type: "json" };
import { BM25 } from "../../src/lib/ai/bm25.js";

export const MODEL = process.env.NORTH_AI_MODEL || "claude-opus-5-5";
export const chunks = knowledge.chunks;

let bm25 = null;
export function keywordSearch(query, limit) {
  bm25 ||= new BM25(chunks);
  return bm25.search(query, { limit }).map((r) => chunks[r.index]);
}

let client = null;
export function getClient() {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  client ||= new Anthropic({ maxRetries: 2 });
  return client;
}

export const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

/*
  Sliding-window rate limit: at most LIMIT requests per WINDOW per client IP.
  In-memory, so it's per function instance — a speed bump, not a wall.
  (A shared store like Upstash/Redis would make it global.)
*/
const WINDOW_MS = 10 * 60 * 1000;
const LIMIT = 30;
const hits = new Map();

export function rateLimited(request) {
  const ip = (request.headers.get("x-forwarded-for") || "local").split(",")[0].trim();
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= LIMIT) {
    hits.set(ip, recent);
    return Math.ceil((WINDOW_MS - (now - recent[0])) / 1000);
  }
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.delete(hits.keys().next().value);
  return 0;
}

export async function readJson(request, maxBytes = 24_000) {
  const text = await request.text();
  if (text.length > maxBytes) throw new InputError("Request is too large.");
  try {
    return JSON.parse(text);
  } catch {
    throw new InputError("Request body must be JSON.");
  }
}

export class InputError extends Error {}

// Strip control characters (except tab/newline) from user text.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g;
export const cleanString = (value, max) =>
  typeof value === "string" ? value.replace(CONTROL_CHARS, "").trim().slice(0, max) : "";

/** Escape text placed inside the XML-style tags of a prompt. */
export const escapeXml = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Maps SDK errors to a status code and a message a student can act on. */
export function describeError(error) {
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    return [503, "North's AI key isn't set up correctly. The site owner needs to check ANTHROPIC_API_KEY."];
  }
  if (error instanceof Anthropic.RateLimitError) {
    return [429, "North's AI is busy right now. Try again in a minute."];
  }
  if (error instanceof Anthropic.BadRequestError) {
    return [400, "That question couldn't be processed. Try rephrasing it."];
  }
  if (error instanceof Anthropic.APIError) {
    return [502, "North's AI had a problem answering. Try again in a moment."];
  }
  return [500, "Something went wrong on North's side."];
}
