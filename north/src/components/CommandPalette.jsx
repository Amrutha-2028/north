import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { search, useRetrieverStatus, warmModel } from "../lib/ai/retriever";
import { tokenize } from "../lib/ai/text";
import { OPEN_SEARCH_EVENT } from "../lib/ai/searchEvents";
import ModelStatus from "./ModelStatus";
import "./CommandPalette.css";
import Icon from "./Icon";


/** Bold the words whose stems match the query's stems. */
function Highlight({ text, query }) {
  const stems = useMemo(() => new Set(tokenize(query)), [query]);
  if (!stems.size) return text;
  return text.split(/(\s+)/).map((part, i) => {
    const stem = tokenize(part)[0];
    return stem && stems.has(stem) ? <mark key={i}>{part}</mark> : part;
  });
}

/**
 * ⌘K / Ctrl+K / "/" search across every guide on North. Keyword results
 * appear instantly; once the on-device embedding model has loaded,
 * semantic matches are fused in (see lib/ai/retriever.js).
 */
function CommandPalette() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [response, setResponse] = useState({ results: [], mode: "empty", ms: 0 });
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const status = useRetrieverStatus();

  useEffect(() => {
    const onKey = (event) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) || event.target.isContentEditable;
      if ((event.key === "k" && (event.metaKey || event.ctrlKey)) || (event.key === "/" && !typing)) {
        event.preventDefault();
        setOpen(true);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_SEARCH_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_SEARCH_EVENT, onOpen);
    };
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    warmModel();
    const previous = document.activeElement;
    window.setTimeout(() => inputRef.current?.focus(), 0);
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
      previous?.focus?.();
    };
  }, [open]);

  // Search as you type; re-run when the model becomes ready.
  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      search(query, { limit: 8 })
        .then((next) => {
          if (!cancelled) {
            setResponse(next);
            setActive(0);
          }
        })
        .catch(() => {});
    }, 70);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, open, status.model, status.index]);

  if (!open) return null;

  const close = () => {
    setOpen(false);
    setQuery("");
  };

  const items = [
    ...response.results.map((result) => ({ type: "result", result })),
    ...(query.trim() ? [{ type: "ask" }] : []),
  ];

  const choose = (item) => {
    if (!item) return;
    close();
    if (item.type === "ask") {
      navigate("/ask", { state: { question: query.trim() } });
    } else {
      const { chunk } = item.result;
      navigate(chunk.route, { state: { focusHeading: chunk.heading, focusAt: Date.now() } });
    }
  };

  const onKeyDown = (event) => {
    if (event.key === "Escape") close();
    else if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((i) => Math.min(items.length - 1, i + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(items[active]);
    }
  };

  return (
    <div className="cmdk-backdrop" onMouseDown={close}>
      <div
        className="cmdk"
        role="dialog"
        aria-modal="true"
        aria-label="Search North"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="cmdk-input-row">
          <span className="cmdk-glyph" aria-hidden="true">⌕</span>
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Search every guide, or ask a question…"
            aria-label="Search North"
            aria-controls="cmdk-list"
            aria-activedescendant={items.length ? `cmdk-item-${active}` : undefined}
            role="combobox"
            aria-expanded="true"
          />
          <kbd>esc</kbd>
        </div>

        <ul className="cmdk-list" id="cmdk-list" role="listbox">
          {!query.trim() && (
            <li className="cmdk-empty">
              Try “how do I cold email a professor”, “full ride scholarships for juniors” or “what AP should I take for
              CS”.
            </li>
          )}
          {query.trim() && !response.results.length && status.index === "ready" && (
            <li className="cmdk-empty">No guide matches that yet. Ask North instead ↓</li>
          )}
          {items.map((item, i) =>
            item.type === "result" ? (
              <li
                key={item.result.chunk.id}
                id={`cmdk-item-${i}`}
                role="option"
                aria-selected={i === active}
                className={`cmdk-item${i === active ? " active" : ""}`}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(item)}
              >
                <span className="cmdk-where">
                  {item.result.chunk.page}
                  {item.result.chunk.heading && <> › {item.result.chunk.heading}</>}
                </span>
                <span className="cmdk-snippet">
                  <Highlight text={item.result.snippet} query={query} />
                </span>
                <span className="cmdk-why">
                  {item.result.ranks.keyword && <em>keyword #{item.result.ranks.keyword}</em>}
                  {item.result.ranks.semantic && <em>meaning #{item.result.ranks.semantic}</em>}
                </span>
              </li>
            ) : (
              <li
                key="ask"
                id={`cmdk-item-${i}`}
                role="option"
                aria-selected={i === active}
                className={`cmdk-item cmdk-ask${i === active ? " active" : ""}`}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(item)}
              >
                <span className="cmdk-where"><Icon name="sparkles" /> Ask North</span>
                <span className="cmdk-snippet">“{query.trim()}”, answered from North's guides</span>
              </li>
            )
          )}
        </ul>

        <div className="cmdk-foot">
          <ModelStatus />
          <span>
            {response.mode === "hybrid" ? "Hybrid: keyword + meaning" : "Keyword (BM25)"}
            {response.ms ? ` · ${response.ms} ms` : ""}
          </span>
          <span className="cmdk-keys">
            <kbd>↑</kbd>
            <kbd>↓</kbd> move <kbd>↵</kbd> open
          </span>
        </div>
      </div>
    </div>
  );
}

export default CommandPalette;
