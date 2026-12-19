import { useState } from "react";
import "./PolishButton.css";
import Icon from "./Icon";

/**
 * "Polish with AI" for one resume entry: sends the entry to /api/polish and
 * shows suggested bullets the student can accept or ignore. Nothing changes
 * until they click "Use these".
 */
function PolishButton({ entry, section, onApply }) {
  const [state, setState] = useState({ status: "idle" });
  const hasContent = Boolean(entry.title?.trim() || entry.details?.trim());

  const polish = async () => {
    setState({ status: "loading" });
    try {
      const response = await fetch("/api/polish", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ section, title: entry.title, organization: entry.organization, dates: entry.dates, details: entry.details }),
      });
      const data = await response.json().catch(() => ({}));
      if (data.error === "not_configured" || response.status === 404) {
        setState({ status: "error", message: "AI polish isn't set up on this copy of North (no API key)." });
      } else if (!response.ok) {
        setState({ status: "error", message: data.error || "Couldn't polish this entry. Try again." });
      } else {
        setState({ status: "done", bullets: data.bullets, tips: data.tips });
      }
    } catch {
      setState({ status: "error", message: "You're offline. AI polish needs a connection." });
    }
  };

  return (
    <div className="polish">
      <button type="button" className="polish-button" onClick={polish} disabled={!hasContent || state.status === "loading"}>
        <Icon name="sparkles" /> {state.status === "loading" ? "Polishing…" : "Polish with AI"}
      </button>

      {state.status === "error" && <p className="polish-error">{state.message}</p>}

      {state.status === "done" && (
        <div className="polish-result" role="status">
          <p className="polish-label">Suggested bullets</p>
          <ul>
            {state.bullets.map((bullet) => (
              <li key={bullet}>{bullet}</li>
            ))}
          </ul>
          {state.tips?.length > 0 && (
            <p className="polish-tips">
              <strong>Tip:</strong> {state.tips.join(" ")}
            </p>
          )}
          <p className="polish-note">Replace anything in [brackets] with your real numbers. Never claim more than you did.</p>
          <div className="polish-actions">
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => {
                onApply(state.bullets);
                setState({ status: "idle" });
              }}
            >
              Use these
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setState({ status: "idle" })}>
              Keep mine
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default PolishButton;
