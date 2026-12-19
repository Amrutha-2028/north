/*
  Builds North's AI knowledge base: public/ai/knowledge.json + vectors.bin.

    npm run build && npm run knowledge

  1. Crawl: serves the production build and opens every route in headless
     Chromium, so the index sees exactly the text a student sees (the guides
     live in JSX, not in a CMS).
  2. Section: walks the rendered DOM in reading order and splits it at
     h1–h4 headings, so each section keeps its title as context.
  3. Chunk: splits long sections into ~140-word windows with 35 words of
     overlap, so a sentence near a boundary is never cut off from its context.
  4. Structured docs: adds one document per scholarship straight from the
     data file (cleaner than scraping the cards).
  5. Embed: runs all-MiniLM-L6-v2 (the same ONNX model the browser loads) on
     every chunk, mean-pooled and L2-normalized, then quantizes to int8 and
     records how much that changes cosine scores.
*/
import { mkdirSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { chromium } from "@playwright/test";
import { pipeline } from "@huggingface/transformers";
import { quantize, INT8_SCALE } from "../src/lib/ai/vectors.js";
import {
  scholarships,
  BASIS_LABELS,
  CITIZENSHIP_LABELS,
  gradeLabel,
  locationLabel,
} from "../src/lib/scholarships.js";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outDir = path.join(root, "public", "ai");
const PORT = 4199;
export const MODEL = "Xenova/all-MiniLM-L6-v2";

const ROUTES = [
  ["/", "Home"],
  ["/courses", "Courses"],
  ["/schedule", "Planning"],
  ["/ap-classes", "AP Classes"],
  ["/gpa", "GPA Calculator"],
  ["/goals", "Goals"],
  ["/test-prep", "Test Prep"],
  ["/opportunities", "Extracurriculars"],
  ["/resume-maker", "Resume Maker"],
  ["/scholarships", "Scholarships"],
  ["/me", "My North"],
  ["/compass", "Compass"],
];

const CHUNK_WORDS = 140;
const OVERLAP_WORDS = 35;
const MIN_WORDS = 12;
const MERGE_WORDS = 60;

async function startPreview() {
  const child = spawn(process.execPath, [path.join(root, "node_modules/vite/bin/vite.js"), "preview", "--port", String(PORT), "--strictPort"], {
    cwd: root,
    stdio: "ignore",
  });
  // Wait until the server answers (up to 20 s).
  for (let i = 0; i < 80; i += 1) {
    if (child.exitCode !== null) throw new Error("vite preview exited. Run npm run build first.");
    try {
      if ((await fetch(`http://localhost:${PORT}/`)).ok) return child;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  child.kill();
  throw new Error("vite preview did not start");
}

/** Runs in the page: returns [{ heading, level, text }] in reading order. */
function extractSections() {
  const SKIP = "nav, header.navbar, footer, script, style, svg, button, select, option, input, textarea, label, .install-bar, .cmdk, .north-signal, .sch-card, [aria-hidden='true'], .rm-paper, .hiw-live, .section-label, .pillar-number, .journey, .ln-quests, .ln-example";
  // Accordion toggles ("Internships & research  +") act as section titles.
  const TOGGLE = "button[aria-expanded]:not(header.navbar *)";
  const BLOCK = "p, li, td, th, dt, dd, blockquote, summary, figcaption, h1, h2, h3, h4, h5, h6, div, section, article, a";
  const sections = [];
  let current = { heading: "", level: 1, parts: [] };
  let lastBlock = null;
  let lastParent = null;
  // Eyebrow labels like "A TOOL YOU CAN USE TODAY": all caps, short, no children.
  const isEyebrow = (el) => {
    const text = el.textContent.trim();
    return !el.children.length && text.length < 40 && /[A-Z].*\s.*[A-Z]/.test(text) && !/[a-z]/.test(text);
  };

  const flush = () => {
    const text = current.parts.join("").replace(/\s+/g, " ").trim();
    if (text) sections.push({ heading: current.heading, level: current.level, text });
  };

  const walker = document.createTreeWalker(document.querySelector("#root"), NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const el = node.nodeType === 1 ? node : node.parentElement;
      if (node.nodeType === 1 && node.matches(TOGGLE)) return NodeFilter.FILTER_ACCEPT;
      if (node.nodeType === 1 && !/^H[1-4]$/.test(node.tagName) && isEyebrow(node)) return NodeFilter.FILTER_REJECT;
      return el.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
    },
  });

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === 1) {
      if (node.matches(TOGGLE)) {
        flush();
        const title = node.querySelector("[class*='title']")?.textContent || node.textContent;
        current = { heading: title.replace(/[+−]\s*$/, "").replace(/\s+/g, " ").trim(), level: 3, parts: [] };
        lastBlock = node;
      } else if (/^H[1-4]$/.test(node.tagName)) {
        flush();
        current = { heading: node.innerText.replace(/\s+/g, " ").trim(), level: Number(node.tagName[1]), parts: [] };
        lastBlock = node;
      }
      continue;
    }
    if (node.parentElement.closest("h1, h2, h3, h4")) continue;
    const value = node.nodeValue.replace(/[✦✧★☾☀↗]/g, " ");
    if (!value.trim()) continue;
    const block = node.parentElement.closest(BLOCK);
    if (block !== lastBlock && current.parts.length) {
      const prev = current.parts[current.parts.length - 1].trimEnd();
      current.parts.push(/[.!?:;]$/.test(prev) ? " " : ". ");
    } else if (node.parentElement !== lastParent && current.parts.length) {
      // Sibling inline cells (grid/table-like spans) need a gap: "Mar 12 Email", not "Mar 12Email".
      const prev = current.parts[current.parts.length - 1];
      if (!/\s$/.test(prev) && !/^\s/.test(value)) current.parts.push(" ");
    }
    lastBlock = block;
    lastParent = node.parentElement;
    current.parts.push(value);
  }
  flush();
  return sections;
}

/**
 * Many sections are a heading and one sentence. On their own they make thin,
 * low-context chunks, so consecutive short sections are merged (keeping each
 * sub-heading inline) until the group has at least MERGE_WORDS words.
 */
function mergeSmall(sections) {
  const unique = [];
  const seen = new Set();
  for (const section of sections) {
    const key = `${section.heading}|${section.text}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(section);
    }
  }
  const merged = [];
  let group = null;
  const count = (text) => text.split(" ").filter(Boolean).length;
  for (const section of unique) {
    const short = count(section.text) < MERGE_WORDS;
    if (group && count(group.text) < MERGE_WORDS) {
      group.text += ` ${section.heading ? `${section.heading}: ` : ""}${section.text}`;
    } else {
      if (group) merged.push(group);
      group = { ...section };
    }
    if (!short && group !== null && count(group.text) >= MERGE_WORDS) {
      merged.push(group);
      group = null;
    }
  }
  if (group) merged.push(group);
  return merged;
}

function chunkSection(words) {
  if (words.length <= CHUNK_WORDS) return [words.join(" ")];
  const chunks = [];
  for (let start = 0; start < words.length; start += CHUNK_WORDS - OVERLAP_WORDS) {
    chunks.push(words.slice(start, start + CHUNK_WORDS).join(" "));
    if (start + CHUNK_WORDS >= words.length) break;
  }
  return chunks;
}

async function crawl() {
  const server = await startPreview();
  // CHROMIUM_PATH lets you point at an already-installed browser.
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const docs = [];
  try {
    for (const [route, pageName] of ROUTES) {
      await page.goto(`http://localhost:${PORT}${route}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(300);
      // Open each collapsed accordion in turn so hidden guides get indexed too.
      const sections = await page.evaluate(extractSections);
      const toggles = page.locator("#root button[aria-expanded]:not(header.navbar *)");
      const total = await toggles.count();
      for (let i = 0; i < total; i += 1) {
        const toggle = toggles.nth(i);
        if ((await toggle.getAttribute("aria-expanded")) !== "false") continue;
        await toggle.click().catch(() => {});
        await page.waitForTimeout(150);
        sections.push(...(await page.evaluate(extractSections)));
      }
      let kept = 0;
      const seen = new Set();
      for (const section of mergeSmall(sections)) {
        const words = section.text.split(" ").filter(Boolean);
        if (words.length < MIN_WORDS) continue;
        for (const text of chunkSection(words)) {
          const key = `${section.heading}|${text}`;
          if (seen.has(key)) continue;
          seen.add(key);
          docs.push({ route, page: pageName, heading: section.heading, text });
          kept += 1;
        }
      }
      console.log(`  ${route.padEnd(16)} ${String(kept).padStart(3)} chunks`);
    }
  } finally {
    await browser.close();
    server.kill();
  }
  return docs;
}

function scholarshipDocs() {
  return scholarships.map((s) => ({
    route: "/scholarships",
    page: "Scholarships",
    heading: s.name,
    kind: "scholarship",
    ref: s.id,
    text: [
      `${s.name} (${s.org}). Award: ${s.amount}${s.renewable ? ", renewable" : ""}${s.fullRide ? ", full ride" : ""}.`,
      `Basis: ${BASIS_LABELS[s.basis] || s.basis}. Who can apply: ${gradeLabel(s)}. Location: ${locationLabel(s)}.`,
      `Citizenship: ${CITIZENSHIP_LABELS[s.citizenship] || s.citizenship}.${s.citizenshipNote ? ` ${s.citizenshipNote}` : ""}`,
      `Deadline: ${s.deadline}.`,
      s.summary,
      s.requirements?.length ? `Requirements: ${s.requirements.join("; ")}.` : "",
      `Official site: ${s.url}`,
    ]
      .filter(Boolean)
      .join(" "),
  }));
}

/** Text the model sees: page and heading give a short chunk its context. */
export const embeddingText = (doc) => `${doc.page}${doc.heading ? ` — ${doc.heading}` : ""}: ${doc.text}`;

async function embedAll(docs) {
  const extractor = await pipeline("feature-extraction", MODEL, { dtype: "q8" });
  const dims = 384;
  const floats = new Float32Array(docs.length * dims);
  const batch = 16;
  for (let i = 0; i < docs.length; i += batch) {
    const slice = docs.slice(i, i + batch).map(embeddingText);
    const output = await extractor(slice, { pooling: "mean", normalize: true });
    floats.set(output.data, i * dims);
    process.stdout.write(`\r  embedded ${Math.min(i + batch, docs.length)}/${docs.length}`);
  }
  process.stdout.write("\n");

  const int8 = new Int8Array(docs.length * dims);
  let errorSum = 0;
  for (let row = 0; row < docs.length; row += 1) {
    const vector = floats.subarray(row * dims, (row + 1) * dims);
    const q = quantize(vector);
    int8.set(q, row * dims);
    // Cosine between the float vector and its dequantized copy.
    let dot = 0;
    let qNorm = 0;
    for (let d = 0; d < dims; d += 1) {
      dot += vector[d] * (q[d] / INT8_SCALE);
      qNorm += (q[d] / INT8_SCALE) ** 2;
    }
    errorSum += 1 - dot / Math.sqrt(qNorm);
  }
  return { dims, int8, meanCosineError: errorSum / docs.length };
}

async function main() {
  console.log("Crawling the production build…");
  const crawled = await crawl();
  const docs = [...crawled, ...scholarshipDocs()].map((doc, index) => ({ id: index, ...doc }));
  console.log(`Embedding ${docs.length} chunks with ${MODEL}…`);
  const { dims, int8, meanCosineError } = await embedAll(docs);

  mkdirSync(outDir, { recursive: true });
  const meta = {
    version: 1,
    model: MODEL,
    dtype: "q8",
    dims,
    pooling: "mean",
    normalized: true,
    quantization: { type: "int8", scale: INT8_SCALE, meanCosineError: Number(meanCosineError.toExponential(3)) },
    chunking: { words: CHUNK_WORDS, overlap: OVERLAP_WORDS },
    builtAt: new Date().toISOString(),
    count: docs.length,
    chunks: docs,
  };
  writeFileSync(path.join(outDir, "knowledge.json"), JSON.stringify(meta));
  writeFileSync(path.join(outDir, "vectors.bin"), Buffer.from(int8.buffer));
  console.log(
    `Wrote ${docs.length} chunks, ${(int8.byteLength / 1024).toFixed(0)} KB of vectors ` +
      `(int8 cosine error ${(meanCosineError * 100).toFixed(3)}%).`
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
