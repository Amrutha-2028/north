import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import ModelStatus from "../components/ModelStatus";
import { search, useRetrieverStatus, warmModel } from "../lib/ai/retriever";
import "./HowItWorks.css";

const PIPELINE = [
  { stage: "Build time", steps: ["Crawl every page in headless Chromium", "Split at headings → 140-word chunks", "MiniLM embeds each chunk", "Quantize to int8 → vectors.bin"] },
  { stage: "In your browser", steps: ["BM25 keyword index", "MiniLM in a Web Worker embeds the query", "Cosine similarity over every chunk", "Reciprocal Rank Fusion → MMR"] },
  { stage: "On the server", steps: ["Look up chunk text by id", "Claude answers from numbered sources", "Stream tokens back as NDJSON", "Citations link to the exact section"] },
];

const PLAYGROUND_EXAMPLES = ["I'm bad at standardized tests", "how to get research experience", "money for college if my family can't pay", "AP Calc AB vs BC"];

function Stat({ label, value, hint }) {
  return (
    <div className="hiw-stat">
      <span>{label}</span>
      <strong>{value ?? "—"}</strong>
      {hint && <small>{hint}</small>}
    </div>
  );
}

function RankList({ title, subtitle, results, scoreLabel, format }) {
  return (
    <div className="hiw-ranks">
      <h4>{title}</h4>
      <p>{subtitle}</p>
      <ol>
        {results.slice(0, 5).map((r) => (
          <li key={r.chunk.id}>
            <span className="hiw-rank-where">
              {r.chunk.page}
              {r.chunk.heading && <em> › {r.chunk.heading}</em>}
            </span>
            <span className="hiw-rank-score">
              {scoreLabel} {format(r)}
            </span>
          </li>
        ))}
        {!results.length && <li className="hiw-rank-empty">No results</li>}
      </ol>
    </div>
  );
}

function Playground() {
  const [query, setQuery] = useState(PLAYGROUND_EXAMPLES[0]);
  const [response, setResponse] = useState(null);
  const status = useRetrieverStatus();

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      search(query, { limit: 5, prefix: false })
        .then((next) => !cancelled && setResponse(next))
        .catch(() => {});
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, status.model]);

  return (
    <section className="hiw-live hiw-playground" aria-label="Retrieval playground">
      <div className="hiw-playground-head">
        <input value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Try a search" />
        <ModelStatus />
      </div>
      <div className="hiw-examples">
        {PLAYGROUND_EXAMPLES.map((example) => (
          <button key={example} type="button" onClick={() => setQuery(example)} className={example === query ? "on" : ""}>
            {example}
          </button>
        ))}
      </div>
      <div className="hiw-ranks-grid">
        <RankList
          title="Keyword (BM25)"
          subtitle="Exact words, weighted by rarity"
          results={response?.keyword || []}
          scoreLabel="bm25"
          format={(r) => r.score.toFixed(2)}
        />
        <RankList
          title="Meaning (embeddings)"
          subtitle={status.model === "ready" ? "Cosine similarity of 384-d vectors" : "Waiting for the on-device model…"}
          results={response?.semantic || []}
          scoreLabel="cos"
          format={(r) => r.score.toFixed(3)}
        />
        <RankList
          title="Fused (RRF)"
          subtitle="What search and Ask North actually use"
          results={response?.results || []}
          scoreLabel="ranks"
          format={(r) => `${r.ranks.keyword ? `K${r.ranks.keyword}` : "–"} ${r.ranks.semantic ? `S${r.ranks.semantic}` : "–"}`}
        />
      </div>
      {response && (
        <p className="hiw-timing">
          {response.mode === "hybrid" ? "Hybrid" : "Keyword-only"} search over {status.meta?.count ?? "…"} chunks in{" "}
          {response.ms} ms{status.lastQueryMs != null && response.mode === "hybrid" ? ` (query embedding ${status.lastQueryMs} ms)` : ""}.
        </p>
      )}
    </section>
  );
}

function HowItWorks() {
  const status = useRetrieverStatus();
  const meta = status.meta;

  useEffect(() => {
    warmModel();
  }, []);

  return (
    <div className="app">
      <Navbar />
      <main className="hiw">
        <header className="hiw-header">
          <p className="section-label">UNDER THE HOOD</p>
          <h1>How North's AI works</h1>
          <p className="hiw-lede">
            North uses two AI models. A small sentence-embedding model runs <strong>on your device</strong> to understand
            what you're searching for. A large language model (Claude) runs <strong>on the server</strong> to write answers,
            but only from the sections of North the first model picked. This page explains each step, with the real
            numbers from the index your browser just loaded.
          </p>
        </header>

        <section className="hiw-pipeline" aria-label="Pipeline overview">
          {PIPELINE.map((column, i) => (
            <div className="hiw-column" key={column.stage}>
              <h2>
                <span>{i + 1}</span>
                {column.stage}
              </h2>
              <ol>
                {column.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>
          ))}
        </section>

        <section className="hiw-live hiw-stats" aria-label="Live index statistics">
          <Stat label="Chunks indexed" value={meta?.count} hint={meta ? `from ${meta.pages} pages + scholarships` : null} />
          <Stat label="Vocabulary" value={meta?.vocabulary?.toLocaleString()} hint="unique stemmed terms" />
          <Stat label="Avg chunk length" value={meta ? `${meta.avgdl.toFixed(0)} terms` : null} hint="BM25 avgdl" />
          <Stat label="Vector size" value={meta ? `${meta.dims}-d int8` : null} hint={meta ? `${(meta.vectorBytes / 1024).toFixed(0)} KB total` : null} />
          <Stat
            label="Quantization error"
            value={meta ? `${(meta.quantization.meanCosineError * 100).toFixed(3)}%` : null}
            hint="mean cosine loss vs float32"
          />
          <Stat label="Index build" value={meta ? `${meta.indexMs} ms` : null} hint="BM25 postings, in your browser" />
          <Stat
            label="Model"
            value={status.model === "ready" ? `ready in ${(status.modelMs / 1000).toFixed(1)} s` : status.model}
            hint="all-MiniLM-L6-v2, 8-bit ONNX"
          />
        </section>

        <h2 className="hiw-h2">Try the retriever</h2>
        <p className="hiw-p">
          Type anything. The left column only matches words; the middle one matches meaning, so "I'm bad at standardized
          tests" finds test strategy even without the word "strategy". The right column is the fused ranking that search
          and Ask North use.
        </p>
        <Playground />

        <article className="hiw-article">
          <h2 className="hiw-h2">1. Turning pages into searchable chunks</h2>
          <p>
            North's guides are written as React components, not stored in a database, so a build script
            (<code>scripts/build-knowledge.mjs</code>) opens every page of the production build in headless Chromium and
            reads the rendered DOM in reading order. It splits the text at each heading, so every chunk knows which section
            it came from, then cuts long sections into windows of about {meta?.chunking?.words ?? 140} words that overlap by{" "}
            {meta?.chunking?.overlap ?? 35}. The overlap means a sentence near a boundary is never separated from the context
            that explains it. Scholarships are added from the structured data file instead of scraped, which gives cleaner
            documents.
          </p>

          <h2 className="hiw-h2">2. Keyword search with BM25</h2>
          <p>
            Each chunk is tokenized (lowercased, stopwords removed, light suffix stemming so "planning" and "plans" match)
            and stored in an inverted index: for every term, the list of chunks containing it. A query only touches chunks
            that share at least one term. Chunks are scored with Okapi BM25:
          </p>
          <pre>
            score(q, d) = Σ idf(t) · tf·(k₁+1) / (tf + k₁·(1 − b + b·|d|/avgdl)){"\n"}idf(t) = ln(1 + (N − df + 0.5) / (df +
            0.5)), k₁ = 1.2, b = 0.75
          </pre>
          <p>
            Rare terms count more than common ones (idf), repeating a word has diminishing returns (k₁), and long chunks
            don't win just for being long (b). Words in a section's heading count three times. While you type, the last
            half-typed word is expanded to matching vocabulary terms with a binary search over the sorted vocabulary.
          </p>

          <h2 className="hiw-h2">3. Meaning search with embeddings</h2>
          <p>
            Keyword search fails on paraphrases. So every chunk is also turned into a 384-number vector by
            all-MiniLM-L6-v2, a sentence-transformer trained so that texts with similar meaning get vectors pointing the
            same way. Vectors are mean-pooled over tokens and normalized to length 1, so similarity is just a dot product
            (cosine similarity).
          </p>
          <p>
            Chunk vectors are computed once at build time. Only your query needs embedding, and that happens in a Web
            Worker running the ONNX model in WebAssembly via Transformers.js, so the page never freezes and your text never
            leaves your device. The model (about 23 MB) is cached by the browser after the first load. Search uses exact
            brute-force nearest neighbours: {meta?.count ?? "~500"} × 384 multiply-adds is well under a millisecond, so an
            approximate index like HNSW would only add complexity at this size.
          </p>

          <h2 className="hiw-h2">4. Smaller vectors with int8 quantization</h2>
          <p>
            Each float in [−1, 1] is stored as a signed byte: round(v × 127). That makes the vector file 4× smaller than
            float32. The build script measures the cost: the average cosine between each original vector and its quantized
            copy differs by {meta ? `${(meta.quantization.meanCosineError * 100).toFixed(3)}%` : "a tiny fraction of a percent"},
            far too little to change rankings.
          </p>

          <h2 className="hiw-h2">5. Fusing both rankings</h2>
          <p>
            BM25 scores are unbounded and cosine scores sit between −1 and 1, so they can't simply be added. North uses
            Reciprocal Rank Fusion, which only looks at positions: rrf(d) = Σ 1 / (60 + rank). A chunk ranked well by both
            methods beats one ranked first by only one. Keyword results appear instantly; once the model has loaded, the
            semantic list is fused in.
          </p>

          <h2 className="hiw-h2">6. Retrieval-augmented answers (RAG)</h2>
          <p>
            For <Link to="/ask">Ask North</Link>, the top 20 fused results are narrowed to 6 with Maximal Marginal
            Relevance, which balances relevance against similarity to chunks already picked (λ = 0.72), so the AI sees
            several angles instead of five near-copies of one paragraph. The browser sends the server only the chunk ids.
            The server looks up the text itself, wraps it as numbered <code>&lt;source&gt;</code> blocks and asks Claude to
            answer from them and cite <code>[n]</code>. Grounding the model in North's own guides keeps answers specific
            and checkable, and the citations become links to the exact section.
          </p>
          <p>
            Answers stream back as newline-delimited JSON events, so text appears as it's written. Follow-up questions
            reuse the previous question for retrieval and send the last few turns as history. The system prompt never
            changes between requests, which makes it cacheable.
          </p>

          <h2 className="hiw-h2">7. Resume bullets with structured output</h2>
          <p>
            The <Link to="/resume-maker">Resume Maker</Link>'s "Polish with AI" button sends one activity and asks for a
            JSON object that must match a schema (an array of bullets and an array of tips), so the page gets clean data
            instead of prose to parse. The model is told never to invent numbers; where a number would help, it leaves a
            placeholder like [# students] for you to fill in.
          </p>

          <h2 className="hiw-h2">8. Privacy and safety</h2>
          <ul>
            <li>Search and query embeddings run entirely on your device.</li>
            <li>
              Ask North sends your question and the matched sections. Your profile, GPA, goals and activities are only
              added if you turn on "Personalize", and you see exactly what is sent.
            </li>
            <li>The API key lives only on the server. Every input is length-checked and each visitor gets a request budget.</li>
            <li>Because the server chooses the context text, the endpoint can't be used as a free general-purpose chatbot.</li>
          </ul>

          <h2 className="hiw-h2">9. When there's no AI key or no internet</h2>
          <p>
            If the deployment has no API key, or you're offline, Ask North still answers: it splits the retrieved sections
            into sentences, embeds each one on-device, and shows the ones closest in meaning to your question
            (extractive summarization), skipping near-duplicates and keeping their citations. The installed app's service
            worker caches the site, the index and the model, so search keeps working offline.
          </p>
        </article>

        <p className="hiw-foot">
          <Link to="/ask" className="btn btn-primary">
            Try Ask North <span className="arrow">→</span>
          </Link>
        </p>
      </main>
      <Footer />
    </div>
  );
}

export default HowItWorks;
