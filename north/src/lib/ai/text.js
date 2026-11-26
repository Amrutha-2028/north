/*
  Text processing shared by the browser, the Vercel functions and the
  knowledge-base build script (no DOM, no dependencies).

  tokenize() lowercases, splits on anything that isn't a letter or digit,
  drops stopwords and applies a light suffix-stripping stemmer, so "planning",
  "plans" and "planned" all become "plan". It is deliberately smaller than a
  full Porter stemmer: over-stemming hurts precision on a small corpus, and
  the embedding model already covers synonyms and paraphrases.
*/

export const STOPWORDS = new Set(
  (
    "a an and are as at be been being but by can could did do does doing for from had has have " +
    "having he her here hers him his how i if in into is it its itself just me more most my no nor " +
    "not now of off on once only or other our ours out over own same she should so some such than " +
    "that the their theirs them then there these they this those through to too under until up very " +
    "was we were what when where which while who whom why will with would you your yours yourself " +
    "also about any each few get got im ive dont youre lets let"
  ).split(" ")
);

// Ordered longest-first so "ational" wins over "al".
const SUFFIXES = [
  ["ational", "ate"],
  ["ization", "ize"],
  ["fulness", "ful"],
  ["iveness", "ive"],
  ["ousness", "ous"],
  ["ements", ""],
  ["ement", ""],
  ["ments", ""],
  ["ment", ""],
  ["ingly", ""],
  ["ities", "ity"],
  ["ings", ""],
  ["ing", ""],
  ["ies", "y"],
  ["ied", "y"],
  ["edly", ""],
  ["ed", ""],
  ["ers", "er"],
  ["es", ""],
  ["ly", ""],
  ["s", ""],
];

// Words where stripping a suffix would merge unrelated meanings.
const KEEP = new Set(["ap", "sat", "act", "gpa", "psat", "ss", "us", "gas", "bus", "series", "species", "news", "physics", "economics", "this", "is", "was", "has", "class"]);

export function stem(word) {
  if (word.length <= 3 || KEEP.has(word) || /\d/.test(word)) return word;
  for (const [suffix, replacement] of SUFFIXES) {
    // "calculus", "analysis", "class" keep their final s.
    if (suffix === "s" && /(us|is|ss)$/.test(word)) continue;
    if (word.endsWith(suffix) && word.length - suffix.length >= 3) {
      let base = word.slice(0, -suffix.length) + replacement;
      // "planning" → "plann" → "plan"; "running" → "run"
      if ((suffix === "ing" || suffix === "ed") && /([b-df-hj-np-tv-z])\1$/.test(base) && !/(ll|ss|zz)$/.test(base)) {
        base = base.slice(0, -1);
      }
      return base;
    }
  }
  return word;
}

/** Raw lowercase words, before stopword removal and stemming. */
export function words(text) {
  return (
    String(text || "")
      .toLowerCase()
      // Keep "ap", "4.0" style tokens; split on everything else.
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .match(/[a-z0-9]+(?:\.[0-9]+)?/g) || []
  );
}

export function tokenize(text) {
  const out = [];
  for (const word of words(text)) {
    if (STOPWORDS.has(word)) continue;
    out.push(stem(word));
  }
  return out;
}

/**
 * The most relevant window of `text` for these query terms, for result
 * snippets. Slides a window of ~`size` characters and keeps the one that
 * covers the most distinct query stems.
 */
export function bestSnippet(text, query, size = 180) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= size) return clean;
  const terms = new Set(tokenize(query));
  if (!terms.size) return `${clean.slice(0, size).trimEnd()}…`;

  const sentences = clean.split(/(?<=[.!?])\s+/);
  let best = { score: -1, start: 0 };
  let offset = 0;
  for (let i = 0; i < sentences.length; i += 1) {
    let window = "";
    for (let j = i; j < sentences.length && window.length < size; j += 1) window += `${sentences[j]} `;
    const hits = new Set(tokenize(window).filter((token) => terms.has(token))).size;
    if (hits > best.score) best = { score: hits, start: offset };
    offset += sentences[i].length + 1;
  }
  const snippet = clean.slice(best.start, best.start + size).trim();
  return `${best.start > 0 ? "…" : ""}${snippet}${best.start + size < clean.length ? "…" : ""}`;
}
