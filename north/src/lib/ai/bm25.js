import { tokenize } from "./text.js";

/*
  Okapi BM25 keyword index with a heading boost (a simple form of BM25F).

    score(q, d) = Σ_t idf(t) · tf(t,d)·(k1+1) / (tf(t,d) + k1·(1 − b + b·|d|/avgdl))
    idf(t)      = ln(1 + (N − df(t) + 0.5) / (df(t) + 0.5))

  k1 controls term-frequency saturation (the 5th mention of "scholarship"
  matters less than the 1st) and b controls length normalization (long
  chunks don't win just for being long). Heading words are counted
  HEADING_WEIGHT times, because a word in a section title says more about
  the section than the same word in passing.

  Postings are stored per term, so a query only touches documents that
  contain at least one of its terms.
*/

const HEADING_WEIGHT = 3;

export class BM25 {
  constructor(docs, { k1 = 1.2, b = 0.75 } = {}) {
    this.k1 = k1;
    this.b = b;
    this.n = docs.length;
    this.lengths = new Float32Array(docs.length);
    this.postings = new Map(); // term -> [[docIndex, tf], ...]

    let total = 0;
    docs.forEach((doc, index) => {
      const counts = new Map();
      const add = (tokens, weight) => tokens.forEach((t) => counts.set(t, (counts.get(t) || 0) + weight));
      add(tokenize(`${doc.page} ${doc.heading || ""}`), HEADING_WEIGHT);
      add(tokenize(doc.text), 1);

      let length = 0;
      counts.forEach((tf, term) => {
        length += tf;
        if (!this.postings.has(term)) this.postings.set(term, []);
        this.postings.get(term).push([index, tf]);
      });
      this.lengths[index] = length;
      total += length;
    });

    this.avgdl = total / Math.max(1, docs.length);
    this.idf = new Map();
    this.postings.forEach((list, term) => {
      this.idf.set(term, Math.log(1 + (this.n - list.length + 0.5) / (list.length + 0.5)));
    });
    this.vocabulary = [...this.postings.keys()].sort();
  }

  /**
   * Terms that start with `prefix`, most informative first. Used so a
   * half-typed last word ("scholar") still matches while you type.
   */
  expandPrefix(prefix, limit = 8) {
    if (prefix.length < 3) return [];
    let lo = 0;
    let hi = this.vocabulary.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.vocabulary[mid] < prefix) lo = mid + 1;
      else hi = mid;
    }
    const matches = [];
    for (let i = lo; i < this.vocabulary.length && this.vocabulary[i].startsWith(prefix); i += 1) {
      matches.push(this.vocabulary[i]);
    }
    return matches.sort((a, b) => this.idf.get(b) - this.idf.get(a)).slice(0, limit);
  }

  /** Returns [{ index, score }] sorted by score, best first. */
  search(query, { limit = 50, prefix = false } = {}) {
    const terms = tokenize(query);
    const weights = new Map();
    terms.forEach((term) => weights.set(term, (weights.get(term) || 0) + 1));

    // While typing, the last word may be unfinished: add its completions at half weight.
    if (prefix) {
      const raw = String(query).toLowerCase().match(/[a-z0-9]+$/)?.[0];
      if (raw && !this.postings.has(terms.at(-1))) {
        this.expandPrefix(raw).forEach((term) => weights.set(term, Math.max(weights.get(term) || 0, 0.5)));
      }
    }

    const scores = new Map();
    weights.forEach((queryWeight, term) => {
      const list = this.postings.get(term);
      if (!list) return;
      const idf = this.idf.get(term);
      for (const [index, tf] of list) {
        const norm = this.k1 * (1 - this.b + (this.b * this.lengths[index]) / this.avgdl);
        const partial = queryWeight * idf * ((tf * (this.k1 + 1)) / (tf + norm));
        scores.set(index, (scores.get(index) || 0) + partial);
      }
    });

    return [...scores.entries()]
      .map(([index, score]) => ({ index, score }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }
}
