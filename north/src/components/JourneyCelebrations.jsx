import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useJourney } from "../lib/journey";
import "./JourneyPath.css";
import Icon from "./Icon";

const COLORS = ["#f5c76a", "#ededed", "#8b8b92", "#f5c76a", "#5f5f66"];

function Confetti() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 70 }, (_, i) => {
        // Deterministic scatter (golden-ratio sequence) so renders stay pure.
        const r = (k) => ((i + 1) * 0.6180339887 * k) % 1;
        return {
          left: `${r(1) * 100}%`,
          c: COLORS[i % COLORS.length],
          delay: `${r(3) * 0.4}s`,
          dur: `${1.6 + r(5) * 1.4}s`,
          drift: `${(r(7) - 0.5) * 240}px`,
          spin: `${(r(11) - 0.5) * 1080}deg`,
        };
      }),
    []
  );
  return (
    <div className="jp-confetti" aria-hidden="true">
      {pieces.map((p, i) => (
        <i key={i} style={{ "--left": p.left, "--c": p.c, "--delay": p.delay, "--dur": p.dur, "--drift": p.drift, "--spin": p.spin }} />
      ))}
    </div>
  );
}

/**
 * Celebrates a quest the moment it's finished, on whatever page the student
 * is on: a toast with the XP earned, plus confetti. Each completion (and each
 * refresh of a check-in) is celebrated once.
 */
function JourneyCelebrations() {
  const j = useJourney();
  const [toast, setToast] = useState(null);

  const fresh = useMemo(
    () =>
      j.units
        .flatMap((u) => u.quests)
        .filter((q) => q.celebrationKey && !j.journey.celebrated[q.celebrationKey]),
    [j.units, j.journey.celebrated]
  );
  const freshKey = fresh.map((q) => q.celebrationKey).join("|");
  const [handledKey, setHandledKey] = useState("");

  // New completions → show the toast (state adjusted during render, React's
  // pattern for reacting to changed inputs without an extra effect pass).
  if (freshKey && freshKey !== handledKey) {
    const firstVisit = !Object.keys(j.journey.celebrated).length;
    const xp = fresh.reduce((sum, q) => sum + q.xp, 0);
    setHandledKey(freshKey);
    setToast(
      fresh.length === 1
        ? { icon: fresh[0].icon, title: "Quest complete!", text: fresh[0].title, xp }
        : {
            icon: "trophy",
            title: firstVisit ? "Your journey is ready" : `${fresh.length} quests complete!`,
            text: firstVisit
              ? `You've already finished ${fresh.length} quests on North.`
              : fresh.map((q) => q.title).join(", "),
            xp,
          }
    );
  }

  // …and remember them, so each completion is celebrated (and its XP counted) once.
  useEffect(() => {
    if (fresh.length) j.markCelebrated(fresh.map((q) => q.celebrationKey));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [freshKey]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 5200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;

  return (
    <>
      <Confetti key={toast.text} />
      <div className="jp-toast" role="status">
        <span className="jp-toast-icon"><Icon name={toast.icon} /></span>
        <span>
          <strong>
            {toast.title}
            <span className="jp-toast-xp">+{toast.xp} XP</span>
          </strong>
          <small>
            {toast.text} · <Link to="/me#journey">See your path</Link>
          </small>
        </span>
        <button type="button" className="jp-toast-close" onClick={() => setToast(null)} aria-label="Close">
          ×
        </button>
      </div>
    </>
  );
}

export default JourneyCelebrations;
