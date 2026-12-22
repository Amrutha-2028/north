import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import ModelStatus from "../components/ModelStatus";
import { retrieveContext, useRetrieverStatus, warmModel } from "../lib/ai/retriever";
import { PROFILE_LABELS, buildProfileSummary, extractiveAnswer, streamAnswer } from "../lib/ai/answer";
import { KEYS, useProfile, usePersistentState } from "../lib/storage";
import { defaultJourney } from "../lib/journey";
import { createGpaState } from "../lib/gpa";
import "./AskNorth.css";

const STARTERS = [
  "I'm a sophomore who likes coding. Which APs should I take next year?",
  "How do I cold email a professor about research?",
  "What should I do this summer if I didn't get into any programs?",
  "Which full-ride scholarships can I apply to as a junior?",
  "My SAT math is weak. How should I study in the next 2 months?",
  "How do I turn my club work into strong resume bullets?",
];

/** Inline formatting: **bold** and [n] citations that link to the source. */
function Inline({ text, sources, onCite }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\[\d+\])/g);
  return parts.map((part, i) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={i}>{part.slice(2, -2)}</strong>;
    const cite = part.match(/^\[(\d+)\]$/);
    if (cite) {
      const source = sources?.[Number(cite[1]) - 1];
      if (!source) return null;
      return (
        <button key={i} type="button" className="ask-cite" onClick={() => onCite(source)} title={`${source.page} › ${source.heading}`}>
          {cite[1]}
        </button>
      );
    }
    return <Fragment key={i}>{part}</Fragment>;
  });
}

/** A tiny, safe Markdown subset: paragraphs, bullet/numbered lists, headings. */
function Answer({ text, sources, onCite }) {
  const blocks = text.trim().split(/\n{2,}/);
  return blocks.map((block, i) => {
    const lines = block.split("\n").filter((line) => line.trim());
    if (lines.length && lines.every((line) => /^\s*([-*•]|\d+[.)])\s+/.test(line))) {
      const ordered = /^\s*\d/.test(lines[0]);
      const Tag = ordered ? "ol" : "ul";
      return (
        <Tag key={i}>
          {lines.map((line, j) => (
            <li key={j}>
              <Inline text={line.replace(/^\s*([-*•]|\d+[.)])\s+/, "")} sources={sources} onCite={onCite} />
            </li>
          ))}
        </Tag>
      );
    }
    if (/^#{1,4}\s/.test(block)) {
      return (
        <p key={i} className="ask-subhead">
          <Inline text={block.replace(/^#{1,4}\s/, "")} sources={sources} onCite={onCite} />
        </p>
      );
    }
    return (
      <p key={i}>
        <Inline text={block} sources={sources} onCite={onCite} />
      </p>
    );
  });
}

function AskNorth() {
  const location = useLocation();
  const navigate = useNavigate();
  const [profile] = useProfile();
  const [gpaState] = usePersistentState(KEYS.gpa, createGpaState);
  const [goals] = usePersistentState(KEYS.goals, []);
  const [resume] = usePersistentState(KEYS.resume, null);
  const [personalize, setPersonalize] = usePersistentState("north:ask-personalize", false);
  const [, setJourney] = usePersistentState(KEYS.journey, defaultJourney);
  const [thread, setThread] = useState([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [aiStatus, setAiStatus] = useState(null);
  const status = useRetrieverStatus();
  const abortRef = useRef(null);
  const endRef = useRef(null);
  const handledRef = useRef(null);

  const summary = useMemo(
    () => buildProfileSummary({ profile, gpaState, goals, resume }),
    [profile, gpaState, goals, resume]
  );

  useEffect(() => {
    warmModel();
    fetch("/api/status")
      .then((r) => (r.ok ? r.json() : { ai: false }))
      .then(setAiStatus)
      .catch(() => setAiStatus({ ai: false }));
  }, []);

  useEffect(() => {
    if (thread.length) endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [thread]);

  const update = (id, patch) =>
    setThread((items) => items.map((item) => (item.id === id ? { ...item, ...(typeof patch === "function" ? patch(item) : patch) } : item)));

  const ask = async (question, { personal = personalize } = {}) => {
    const text = question.trim();
    if (!text || busy) return;
    setDraft("");
    setBusy(true);
    // Counts toward the journey's "Ask North" quest.
    setJourney((current) => {
      const base = { ...defaultJourney, ...(current || {}) };
      return { ...base, asked: (base.asked || 0) + 1, lastAskedAt: new Date().toISOString() };
    });
    const id = `${Date.now()}`;
    const history = thread
      .filter((item) => item.answer && !item.error)
      .slice(-3)
      .flatMap((item) => [
        { role: "user", content: item.question },
        { role: "assistant", content: item.answer },
      ]);
    setThread((items) => [...items, { id, question: text, answer: "", phase: "retrieving", sources: [] }]);

    try {
      // Retrieval runs on-device: the follow-up gets the previous question as context.
      const retrievalQuery = history.length ? `${history.at(-2).content} ${text}` : text;
      const { chunks, mode } = await retrieveContext(retrievalQuery, { count: 6 });
      const sources = chunks.map((r) => r.chunk);
      update(id, { sources: sources.map((c, i) => ({ n: i + 1, ...c })), retrieval: mode, phase: "thinking" });

      const controller = new AbortController();
      abortRef.current = controller;
      try {
        await streamAnswer({
          messages: [...history, { role: "user", content: text }],
          chunkIds: sources.map((c) => c.id),
          profile: personal ? summary : undefined,
          signal: controller.signal,
          onEvent: (event) => {
            if (event.type === "text") update(id, (item) => ({ answer: item.answer + event.text, phase: "writing" }));
            else if (event.type === "start") update(id, { model: event.model });
            else if (event.type === "done") update(id, { phase: "done", usage: event.usage, model: event.model });
            else if (event.type === "error") update(id, { phase: "done", error: event.message });
          },
        });
        update(id, (item) => (item.phase === "done" ? {} : { phase: "done" }));
      } catch (error) {
        if (error.name === "AbortError") {
          update(id, { phase: "done", stopped: true });
        } else if (error.code === "not_configured" || error.status === 404 || error.status === 503 || error instanceof TypeError) {
          // No AI key on this deployment, or offline: answer on-device from the guides.
          const picked = await extractiveAnswer(text, sources, { semantic: status.model === "ready" });
          update(id, {
            phase: "done",
            offline: true,
            answer: picked.length
              ? picked.map((p) => `- ${p.sentence} [${p.sourceIndex + 1}]`).join("\n")
              : "North's guides don't cover that yet. Try rephrasing, or browse the sources below.",
          });
        } else {
          update(id, { phase: "done", error: error.message });
        }
      }
    } catch (error) {
      update(id, { phase: "done", error: `Couldn't search North's guides (${error.message}).` });
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  };

  // Questions handed over from the ⌘K search palette.
  useEffect(() => {
    const question = location.state?.question;
    if (question && handledRef.current !== location.key) {
      handledRef.current = location.key;
      // The resume review unlock asks with personal context on.
      if (location.state?.personalize) setPersonalize(true);
      ask(question, { personal: Boolean(location.state?.personalize) || personalize });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);

  const openSource = (source) =>
    navigate(source.route, { state: { focusHeading: source.heading, focusAt: Date.now() } });

  const summaryEntries = Object.entries(summary);

  return (
    <div className="app ask-page">
      <Navbar />
      <main className="ask-main">
        <header className="ask-header">
          <p className="section-label">ASK NORTH</p>
          <h1>Ask anything about high school planning.</h1>
          <p className="ask-lede">
            Answers come from North's own guides, with numbered sources you can open. Your question is matched to the
            right sections on your device first; only those sections and your question go to the AI.
          </p>
          <div className="ask-status">
            <ModelStatus />
            <span className={`model-status ${aiStatus?.ai ? "is-ready" : "is-idle"}`}>
              <span className="model-dot" aria-hidden="true" />
              {aiStatus === null ? "Checking AI…" : aiStatus.ai ? "AI answers on" : "On-device answers (no AI key set)"}
            </span>
            <Link to="/how-it-works" className="ask-how">How it works →</Link>
          </div>
        </header>

        <section className="ask-personal">
          <label className="ask-toggle">
            <input type="checkbox" checked={Boolean(personalize)} onChange={(e) => setPersonalize(e.target.checked)} />
            <span>
              <strong>Personalize with my North data</strong>
              <small>
                {summaryEntries.length
                  ? "Adds the summary below to each question. Off by default, nothing else leaves your device."
                  : "Fill in My North, GPA, Goals or your resume to get advice tailored to you."}
              </small>
            </span>
          </label>
          {personalize && summaryEntries.length > 0 && (
            <dl className="ask-summary">
              {summaryEntries.map(([key, value]) => (
                <div key={key}>
                  <dt>{PROFILE_LABELS[key] || key}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>

        <section className="ask-thread" aria-live="polite">
          {!thread.length && (
            <div className="ask-starters">
              {STARTERS.map((starter) => (
                <button key={starter} type="button" onClick={() => ask(starter)}>
                  {starter}
                </button>
              ))}
            </div>
          )}

          {thread.map((item) => (
            <article className="ask-turn" key={item.id}>
              <p className="ask-question">{item.question}</p>
              <div className="ask-answer">
                {item.phase === "retrieving" && <p className="ask-phase">Searching North's guides…</p>}
                {item.phase === "thinking" && <p className="ask-phase">Reading {item.sources.length} sections…</p>}
                {item.answer && <Answer text={item.answer} sources={item.sources} onCite={openSource} />}
                {item.error && <p className="ask-error">{item.error}</p>}
                {item.stopped && <p className="ask-phase">Stopped.</p>}
                {item.offline && (
                  <p className="ask-note">
                    On-device answer: the sentences from North's guides closest in meaning to your question. Add an
                    Anthropic API key to the deployment for full AI answers.
                  </p>
                )}
              </div>
              {item.sources.length > 0 && item.phase !== "retrieving" && (
                <ol className="ask-sources">
                  {item.sources.map((source) => (
                    <li key={source.id}>
                      <button type="button" onClick={() => openSource(source)}>
                        <span>{source.n}</span>
                        {source.page}
                        {source.heading && <em> › {source.heading}</em>}
                      </button>
                    </li>
                  ))}
                </ol>
              )}
              {item.phase === "done" && !item.offline && item.model && (
                <p className="ask-meta">
                  {item.model} · retrieval: {item.retrieval === "hybrid" ? "hybrid (BM25 + embeddings)" : "keyword (BM25)"}
                  {item.usage ? ` · ${item.usage.input + item.usage.output} tokens` : ""}
                </p>
              )}
            </article>
          ))}
          <div ref={endRef} />
        </section>

        <form
          className="ask-composer"
          onSubmit={(event) => {
            event.preventDefault();
            ask(draft);
          }}
        >
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                ask(draft);
              }
            }}
            rows={2}
            maxLength={2000}
            placeholder={thread.length ? "Ask a follow-up…" : "Ask about classes, tests, summers, scholarships…"}
            aria-label="Your question"
          />
          {busy ? (
            <button type="button" className="btn" onClick={() => abortRef.current?.abort()}>
              Stop
            </button>
          ) : (
            <button type="submit" className="btn btn-primary" disabled={busy || !draft.trim()}>
              Ask
            </button>
          )}
        </form>
        {status.index === "error" && <p className="ask-error">Couldn't load North's search index. Check your connection.</p>}
      </main>
      <Footer />
    </div>
  );
}

export default AskNorth;
