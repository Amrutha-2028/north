import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { SEASON_XP, useJourney, weekToFreeze } from "../lib/journey";
import "./JourneyPath.css";
import Icon from "./Icon";

const COLORS = ["#63aef5", "#f3d89b", "#6ee7a8", "#b69cf2", "#f29b9b", "#8fc7f2"];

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
 * is on: a toast with the stars earned and anything it unlocked, plus confetti. Each completion (and each
 * refresh of a check-in) is celebrated once.
 */
function JourneyCelebrations() {
  const j = useJourney();
  const [toast, setToast] = useState(null);

  // Everything that can be celebrated: quests, event quests, the event itself, unlocks.
  const fresh = useMemo(() => {
    const items = [
      ...j.units.flatMap((u) => u.quests).map((q) => ({ kind: "quest", key: q.celebrationKey, icon: q.icon, title: q.title, xp: q.xp })),
      ...(j.event ? j.event.quests.map((q) => ({ kind: "quest", key: q.celebrationKey, icon: q.icon, title: q.title, xp: 0 })) : []),
      ...(j.event?.celebrationKey ? [{ kind: "event", key: j.event.celebrationKey, icon: "flag", title: `${j.event.name} complete`, xp: SEASON_XP }] : []),
      ...j.unlocks.map((u) => ({ kind: "unlock", key: u.celebrationKey, icon: u.icon, title: u.title, xp: 0 })),
    ];
    return items.filter((item) => item.key && !j.journey.celebrated[item.key]);
  }, [j.units, j.event, j.unlocks, j.journey.celebrated]);
  const freshKey = fresh.map((q) => q.key).join("|");
  const [handledKey, setHandledKey] = useState("");

  // New completions → show the toast (state adjusted during render, React's
  // pattern for reacting to changed inputs without an extra effect pass).
  if (freshKey && freshKey !== handledKey) {
    const firstVisit = !Object.keys(j.journey.celebrated).length;
    const xp = fresh.reduce((sum, q) => sum + q.xp, 0);
    const quests = fresh.filter((f) => f.kind === "quest");
    const unlocks = fresh.filter((f) => f.kind === "unlock");
    const event = fresh.find((f) => f.kind === "event");
    const unlockLine = unlocks.length ? `Unlocked: ${unlocks.map((u) => u.title).join(", ")}` : "";
    setHandledKey(freshKey);
    if (firstVisit && fresh.length > 2) {
      setToast({ icon: "trophy", title: "Your journey is ready", text: `You've already finished ${quests.length} quests on North.`, xp });
    } else if (event) {
      setToast({ icon: "flag", title: event.title, text: "You earned a streak freeze too.", xp });
    } else if (quests.length === 1) {
      setToast({ icon: quests[0].icon, title: "Quest complete!", text: unlockLine || quests[0].title, xp });
    } else if (quests.length > 1) {
      setToast({ icon: "trophy", title: `${quests.length} quests complete!`, text: unlockLine || quests.map((q) => q.title).join(", "), xp });
    } else if (unlocks.length) {
      setToast({ icon: unlocks[0].icon, title: unlockLine, text: unlocks[0].title, xp: 0 });
    }
  }

  // …and remember them, so each completion is celebrated (and its XP counted) once.
  useEffect(() => {
    if (fresh.length) j.markCelebrated(fresh.map((q) => q.key));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [freshKey]);

  // A missed week is covered by a freeze if one is banked, so the streak survives.
  const freezeWeek = weekToFreeze(j);
  useEffect(() => {
    if (freezeWeek) j.useFreeze(freezeWeek);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [freezeWeek]);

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
            {toast.xp > 0 && <span className="jp-toast-xp">+{toast.xp} ★</span>}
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
