/*
  Vector math for North's semantic search.

  Every chunk of North's guides is embedded at build time into a 384-number
  vector (all-MiniLM-L6-v2, L2-normalized). Vectors that point the same way
  mean similar things, so similarity is just the dot product (cosine
  similarity, since every vector has length 1).

  To keep the download small the vectors ship as int8: each float in [-1, 1]
  is stored as round(v · 127). That's 4× smaller than float32 and, measured
  at build time, changes cosine scores by well under 1%.
*/

export const INT8_SCALE = 127;

export function quantize(vector) {
  const out = new Int8Array(vector.length);
  for (let i = 0; i < vector.length; i += 1) {
    out[i] = Math.max(-127, Math.min(127, Math.round(vector[i] * INT8_SCALE)));
  }
  return out;
}

/** Cosine similarity between a float query and row `row` of an int8 matrix. */
export function dotInt8(query, matrix, row, dims) {
  let sum = 0;
  const offset = row * dims;
  for (let i = 0; i < dims; i += 1) sum += query[i] * matrix[offset + i];
  return sum / INT8_SCALE;
}

/** Cosine similarity between two rows of the int8 matrix. */
export function rowSimilarity(matrix, a, b, dims) {
  let sum = 0;
  const oa = a * dims;
  const ob = b * dims;
  for (let i = 0; i < dims; i += 1) sum += matrix[oa + i] * matrix[ob + i];
  return sum / (INT8_SCALE * INT8_SCALE);
}

/** Exact nearest-neighbor search (brute force is fine for ~1k vectors). */
export function nearest(query, matrix, count, dims, limit = 50) {
  const results = new Array(count);
  for (let row = 0; row < count; row += 1) results[row] = { index: row, score: dotInt8(query, matrix, row, dims) };
  return results.sort((a, b) => b.score - a.score).slice(0, limit);
}

/**
 * Reciprocal Rank Fusion: merges ranked lists without needing their scores
 * to be on the same scale (BM25 scores are unbounded, cosine is in [-1, 1]).
 *   rrf(d) = Σ_lists 1 / (k + rank_list(d))
 * k = 60 is the constant from the original paper (Cormack et al., 2009).
 */
export function reciprocalRankFusion(lists, k = 60) {
  const fused = new Map();
  lists.forEach(({ name, results }) => {
    results.forEach((result, rank) => {
      const entry = fused.get(result.index) || { index: result.index, score: 0, ranks: {}, scores: {} };
      entry.score += 1 / (k + rank + 1);
      entry.ranks[name] = rank + 1;
      entry.scores[name] = result.score;
      fused.set(result.index, entry);
    });
  });
  return [...fused.values()].sort((a, b) => b.score - a.score);
}

/**
 * Maximal Marginal Relevance: picks results that are relevant to the query
 * but not near-duplicates of each other, so an AI answer gets context from
 * several angles instead of five copies of the same paragraph.
 *   mmr(d) = λ · relevance(d) − (1 − λ) · max_{s ∈ selected} similarity(d, s)
 */
export function maximalMarginalRelevance(candidates, similarity, { count = 6, lambda = 0.7 } = {}) {
  if (!candidates.length) return [];
  const top = candidates[0].score || 1;
  const pool = candidates.map((c) => ({ ...c, relevance: c.score / top }));
  const selected = [];
  while (selected.length < count && pool.length) {
    let bestIndex = 0;
    let bestScore = -Infinity;
    pool.forEach((candidate, i) => {
      const redundancy = selected.length
        ? Math.max(...selected.map((s) => similarity(candidate.index, s.index)))
        : 0;
      const score = lambda * candidate.relevance - (1 - lambda) * redundancy;
      if (score > bestScore) {
        bestScore = score;
        bestIndex = i;
      }
    });
    selected.push(pool.splice(bestIndex, 1)[0]);
  }
  return selected;
}
