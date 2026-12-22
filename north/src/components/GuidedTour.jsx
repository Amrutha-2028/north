import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { START_TOUR_EVENT } from "../lib/tour";
import "./GuidedTour.css";

/*
  First-visit tour: a short walk through North, one highlighted spot at a time.
  - Starts on its own the first time someone opens the site (not for people
    who already have North data, and not for automated browsers).
  - Moves between pages itself; Back, Next, Skip, Esc and the arrow keys work.
  - "Take the tour" in the footer (or any element firing north:start-tour)
    replays it.
*/

const TOUR_KEY = "north:tour"; // "done" once finished or skipped

const STEPS = [
  {
    route: null,
    title: "Welcome to North",
    body: "North puts your whole high school plan in one place: classes, GPA, scholarships, a resume and a focus timer. Want a one-minute look around?",
    welcome: true,
  },
  {
    route: "/",
    target: [".nav-links", ".nav-burger"],
    title: "Every guide lives up here",
    body: "Plan, Track and Prepare hold the guides: courses, a 4-year plan, AP classes, GPA, goals, the resume maker, test prep and extracurriculars.",
  },
  {
    route: "/",
    target: [".nav-search"],
    title: "Search everything",
    body: "Press Ctrl+K (⌘K on a Mac) to search all of North. It understands questions, not just keywords.",
  },
  {
    route: "/me",
    target: ["#profile"],
    title: "Start here: My North",
    body: "Add just your name and grade and you earn your first star right away. It also unlocks scholarship matches picked for you.",
  },
  {
    route: "/me",
    target: ["#journey"],
    title: "Your journey",
    body: "Quests check themselves off as you use North. Show up 3 days a week to grow your streak, and finish quests to unlock real tools.",
    placement: "top",
  },
  {
    route: "/scholarships",
    target: [".sch-toolbar", ".sch-page"],
    title: "Scholarships",
    body: "30 real scholarships you can sort by deadline, amount or grade. Save the ones you like and track each application.",
  },
  {
    route: "/ask",
    target: [".ask-header", ".ask-main"],
    title: "Ask North",
    body: "Ask anything about high school and get an answer built from North's guides, with links to where it came from.",
  },
  {
    route: "/compass",
    target: [".squad-entry-button", ".enter-compass-button"],
    title: "Compass and study squads",
    body: "Pick a planet and focus. Every 10 minutes lights a star in your constellations. Start a study squad to focus with friends toward one weekly goal.",
  },
  {
    route: null,
    title: "You're all set",
    body: "Best first step: add your name and grade in My North for your first star. You can replay this tour from the bottom of any page.",
    finish: true,
  },
];

function readDone() {
  try {
    return window.localStorage.getItem(TOUR_KEY) === "done";
  } catch {
    return true;
  }
}

/** New visitors only: anyone with saved North data has used the site before. */
function isFirstVisit() {
  if (typeof navigator !== "undefined" && navigator.webdriver) return false;
  if (readDone()) return false;
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i) || "";
      if ((key.startsWith("north:") || key.startsWith("north-")) && key !== "north:install-bar-dismissed" && key !== TOUR_KEY) return false;
    }
  } catch {
    return false;
  }
  return true;
}

function markDone() {
  try {
    window.localStorage.setItem(TOUR_KEY, "done");
  } catch {
    /* private mode: the tour just shows again next time */
  }
}

const reduceMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function findTarget(selectors) {
  for (const selector of selectors || []) {
    const el = document.querySelector(selector);
    if (el) {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) return el;
    }
  }
  return null;
}

function GuidedTour() {
  const [step, setStep] = useState(() => (isFirstVisit() ? 0 : -1));
  const [rect, setRect] = useState(null);
  const targetRef = useRef(null);
  const cardRef = useRef(null);
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const active = step >= 0;
  const current = active ? STEPS[step] : null;

  const close = useCallback(() => {
    markDone();
    setStep(-1);
    setRect(null);
    targetRef.current = null;
  }, []);

  const go = useCallback((next) => {
    if (next < 0) return;
    if (next >= STEPS.length) return close();
    setRect(null);
    targetRef.current = null;
    setStep(next);
  }, [close]);

  // Replay from the footer.
  useEffect(() => {
    const start = () => {
      setRect(null);
      targetRef.current = null;
      setStep(1);
    };
    window.addEventListener(START_TOUR_EVENT, start);
    return () => window.removeEventListener(START_TOUR_EVENT, start);
  }, []);

  // Go to the step's page, then find and frame its target.
  useEffect(() => {
    if (!current) return undefined;
    if (current.route && pathname !== current.route) {
      navigate(current.route);
      return undefined;
    }
    if (!current.target) return undefined;

    let cancelled = false;
    let tries = 0;
    const look = () => {
      if (cancelled) return;
      const el = findTarget(current.target);
      if (el) {
        targetRef.current = el;
        el.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: current.placement === "top" ? "start" : "center" });
        window.setTimeout(() => {
          if (cancelled) return;
          setRect(el.getBoundingClientRect());
        }, reduceMotion() ? 0 : 380);
      } else if (tries++ < 30) {
        window.setTimeout(look, 100);
      }
      // Not found (e.g. not on this screen size): the card shows on its own.
    };
    const timer = window.setTimeout(look, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [current, pathname, navigate]);

  // Keep the highlight on the target while scrolling or resizing.
  useEffect(() => {
    if (!active) return undefined;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (targetRef.current?.isConnected) setRect(targetRef.current.getBoundingClientRect());
      });
    };
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [active]);

  // Keyboard: Esc closes, arrows move.
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") close();
      if (event.key === "ArrowRight" && !current?.welcome) go(step + 1);
      if (event.key === "ArrowLeft" && step > 1) go(step - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, step, current, go, close]);

  // Move focus to the card so keyboard and screen reader users follow along.
  useEffect(() => {
    if (active) cardRef.current?.focus({ preventScroll: true });
  }, [active, step]);

  // Place the card next to the highlight (below if there's room, else above).
  const [cardStyle, setCardStyle] = useState({});
  useLayoutEffect(() => {
    if (!active) return;
    const card = cardRef.current;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(360, vw - 32);
    if (!rect || !card) {
      setCardStyle({ width, left: (vw - width) / 2, top: Math.max(16, vh / 2 - (card?.offsetHeight || 220) / 2) });
      return;
    }
    const h = card.offsetHeight || 220;
    const gap = 14;
    const m = 16;
    const clampTop = (t) => Math.min(vh - h - m, Math.max(m, t));
    const centeredLeft = Math.min(vw - width - m, Math.max(m, rect.left + rect.width / 2 - width / 2));
    let place;
    if (rect.bottom + gap + h <= vh - m) place = { top: rect.bottom + gap, left: centeredLeft };
    else if (rect.top - gap - h >= m) place = { top: rect.top - gap - h, left: centeredLeft };
    else if (rect.right + gap + width <= vw - m) place = { top: clampTop(rect.top + 24), left: rect.right + gap };
    else if (rect.left - gap - width >= m) place = { top: clampTop(rect.top + 24), left: rect.left - gap - width };
    else place = { top: vh - h - m, left: (vw - width) / 2 }; // Tall target: pin to the bottom.
    setCardStyle({ width, ...place });
  }, [active, rect, step]);

  if (!active || !current) return null;

  const pad = 8;
  const hole = rect && {
    top: Math.max(4, rect.top - pad),
    left: Math.max(4, rect.left - pad),
    width: Math.min(window.innerWidth - 8, rect.width + pad * 2),
    height: Math.min(window.innerHeight - 8, rect.height + pad * 2),
  };
  const shown = STEPS.length - 2; // steps between welcome and finish
  const numbered = !current.welcome && !current.finish;

  return (
    <div className="tour" role="presentation">
      {hole ? <div className="tour-hole" style={hole} aria-hidden="true" /> : <div className="tour-dim" aria-hidden="true" />}

      <div
        ref={cardRef}
        className={`tour-card${current.welcome || current.finish ? " is-center" : ""}`}
        role="dialog"
        aria-modal="false"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        tabIndex={-1}
        style={cardStyle}
      >
        <div className="tour-top">
          <span className="tour-star" aria-hidden="true">✦</span>
          {numbered && (
            <span className="tour-count">
              {step} of {shown}
            </span>
          )}
          <button type="button" className="tour-x" onClick={close} aria-label="Close the tour">
            ×
          </button>
        </div>
        <h2 id="tour-title">{current.title}</h2>
        <p id="tour-body">{current.body}</p>

        {numbered && (
          <div className="tour-dots" aria-hidden="true">
            {STEPS.slice(1, -1).map((s, i) => (
              <span key={s.title} className={i + 1 === step ? "on" : i + 1 < step ? "done" : ""} />
            ))}
          </div>
        )}

        <div className="tour-actions">
          {current.welcome ? (
            <>
              <button type="button" className="tour-skip" onClick={close}>
                No thanks
              </button>
              <button type="button" className="tour-next" onClick={() => go(1)}>
                Show me around
              </button>
            </>
          ) : current.finish ? (
            <>
              <button type="button" className="tour-skip" onClick={close}>
                Explore on my own
              </button>
              <button
                type="button"
                className="tour-next"
                onClick={() => {
                  close();
                  navigate("/me#profile");
                  window.setTimeout(() => document.getElementById("profile")?.scrollIntoView({ block: "center" }), 250);
                }}
              >
                Add my name and grade
              </button>
            </>
          ) : (
            <>
              <button type="button" className="tour-skip" onClick={close}>
                Skip tour
              </button>
              <span className="tour-nav">
                {step > 1 && (
                  <button type="button" className="tour-back" onClick={() => go(step - 1)}>
                    Back
                  </button>
                )}
                <button type="button" className="tour-next" onClick={() => go(step + 1)}>
                  {step === shown ? "Finish" : "Next"}
                </button>
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default GuidedTour;
