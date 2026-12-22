import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { KEYS, todayKey, useProfile, usePersistentState } from "../lib/storage";
import { PATHS, WEEKLY_GOAL, deadlineCalendarIcs, useJourney, weeklyReminderIcs } from "../lib/journey";
import { matchScholarship, scholarships } from "../lib/scholarships";
import "./JourneyPath.css";

// Each unit on the map has its own color.
const UNIT_COLORS = {
  liftoff: "#63aef5",
  path: "#6ee7a8",
  record: "#b69cf2",
  money: "#f3d89b",
  explore: "#f29b9b",
  orbit: "#8fc7f2",
};
import Icon from "./Icon";

// Zig-zag: each node shifts left/right along a gentle wave.
const WAVE = [0, 56, 84, 56, 0, -56, -84, -56];
const NODE_GAP = 112;

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/calendar" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** Path picker: six directions, switchable anytime. */
function PathPicker({ current, onPick, compact = false }) {
  return (
    <div className={`jp-paths${compact ? " compact" : ""}`} role="group" aria-label="Choose your path">
      {PATHS.map((path) => (
        <button
          key={path.id}
          type="button"
          className={`jp-path-option${current === path.id ? " on" : ""}`}
          aria-pressed={current === path.id}
          onClick={() => onPick(path.id)}
        >
          <strong>{path.name}</strong>
          {!compact && <small>{path.blurb}</small>}
        </button>
      ))}
    </div>
  );
}

/** Where a quest's main button takes you. */
function QuestAction({ quest, j, className = "btn btn-primary btn-sm" }) {
  if (quest.action === "calendar") {
    return (
      <button
        type="button"
        className={className}
        onClick={() => {
          download("north-weekly-check-in.ics", weeklyReminderIcs(window.location.origin));
          j.markManual("reminder");
        }}
      >
        Add to calendar
      </button>
    );
  }
  if (quest.action === "path") {
    return (
      <button
        type="button"
        className={className}
        onClick={() => document.getElementById("jp-path-picker")?.scrollIntoView({ behavior: "smooth", block: "center" })}
      >
        Choose a path
      </button>
    );
  }
  if (quest.to?.startsWith("/me#")) {
    const id = quest.to.split("#")[1];
    return (
      <button
        type="button"
        className={className}
        onClick={() => {
          const target = document.getElementById(id);
          target?.scrollIntoView({ behavior: "smooth", block: "start" });
          window.setTimeout(() => {
            const empty = [...(target?.querySelectorAll("input, select") || [])].find((el) => !el.value);
            empty?.focus({ preventScroll: true });
          }, 450);
        }}
      >
        Fill it in
      </button>
    );
  }
  if (!quest.to) return null;
  return (
    <Link to={quest.to} className={className}>
      Go <span className="arrow">→</span>
    </Link>
  );
}

function statusLine(quest) {
  if (quest.every) {
    if (quest.done) return `Done · re-opens in ${plural(quest.dueIn, "day")}`;
    if (quest.overdueBy != null) return `Due · last done ${plural(quest.overdueBy + quest.every, "day")} ago`;
    return "Not started yet";
  }
  if (quest.progress && !quest.done) return `${Math.min(quest.progress[0], quest.progress[1])} of ${quest.progress[1]}`;
  return quest.done ? "Complete" : "To do";
}

function QuestCard({ quest, j, locked, lockedBy, onClose }) {
  return (
    <div className="jp-card" role="dialog" aria-label={quest.title}>
      <div className="jp-card-head">
        <span className="jp-card-icon">
          <Icon name={quest.icon} />
        </span>
        <div>
          <strong>{quest.title}</strong>
          <small>
            {statusLine(quest)}
            {quest.xp ? ` · +${quest.xp} ★` : ""}
          </small>
        </div>
        <button type="button" className="jp-card-close" onClick={onClose} aria-label="Close quest">
          ×
        </button>
      </div>
      <p>{quest.desc}</p>
      {locked && !quest.done && (
        <p className="jp-card-lock">
          <Icon name="lock" /> Finish {lockedBy} first, or jump ahead anyway.
        </p>
      )}
      <div className="jp-card-actions">
        {(!quest.done || quest.every) && <QuestAction quest={quest} j={j} />}
        {quest.manual && quest.action !== "calendar" && (
          <button type="button" className="btn btn-sm" onClick={() => j.markManual(quest.id, !quest.done)}>
            {quest.done ? "Undo" : "Mark as done"}
          </button>
        )}
        {quest.done && !quest.every && !quest.manual && (
          <span className="jp-card-done">
            <Icon name="check" /> Checked automatically
          </span>
        )}
      </div>
    </div>
  );
}

/** This week, Monday to Sunday, with the 3-day goal. */
function WeekStrip({ days, thisWeek }) {
  const set = new Set(days || []);
  const [y, m, d] = thisWeek.split("-").map(Number);
  const today = todayKey();
  const week = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(y, m - 1, d + i);
    return { key: todayKey(day), label: day.toLocaleDateString(undefined, { weekday: "narrow" }) };
  });
  return (
    <div className="jp-week" aria-label="This week's active days">
      {week.map((day) => (
        <span key={day.key} className={`${set.has(day.key) ? "on" : ""}${day.key === today ? " today" : ""}`}>
          <i aria-hidden="true">{set.has(day.key) && <Icon name="check" />}</i>
          {day.label}
        </span>
      ))}
    </div>
  );
}

/** The real thing an unlock gives you. */
function UnlockBody({ unlock, j }) {
  const [profile] = useProfile();
  const [tracked] = usePersistentState(KEYS.scholarships, {});
  const [resume] = usePersistentState(KEYS.resume, null);
  const navigate = useNavigate();

  const matches = useMemo(() => {
    if (unlock.id !== "matches") return [];
    const pathWords = { stem: /stem|science|engineer|comput|math/i, health: /health|medic|nurs/i, business: /business|leader|entrepren/i, arts: /art|creativ|music|design|writ/i, humanities: /writ|essay|history|civic|law/i };
    const re = pathWords[j.path?.id];
    return scholarships
      .filter((s) => matchScholarship(s, profile).ok)
      .map((s) => ({ s, fit: re && re.test(`${s.name} ${s.summary} ${(s.requirements || []).join(" ")}`) ? 1 : 0 }))
      .sort((a, b) => b.fit - a.fit || b.s.value - a.s.value)
      .map((m) => m.s);
  }, [unlock.id, profile, j.path]);

  if (unlock.id === "matches") {
    return (
      <div className="jp-unlock-body">
        <ol className="jp-matches">
          {matches.slice(0, 3).map((s) => (
            <li key={s.id}>
              <a href={s.url} target="_blank" rel="noreferrer">
                {s.name}
              </a>
              <small>
                {s.amount} · {s.deadline}
              </small>
            </li>
          ))}
        </ol>
        <Link to="/scholarships" className="jp-unlock-link">
          See all {matches.length} matches <Icon name="arrow-right" />
        </Link>
      </div>
    );
  }
  if (unlock.id === "resume-review") {
    const entries = (resume?.sections || []).flatMap((sec) =>
      (sec.entries || []).filter((e) => e.title || e.details).map((e) => `- ${sec.title}: ${e.title}${e.organization ? ` (${e.organization})` : ""}${e.details ? `: ${e.details.replace(/\n/g, "; ")}` : ""}`)
    );
    const question = `Review my resume and name the three changes that would help it most.\n${entries.join("\n")}`.slice(0, 1900);
    return (
      <div className="jp-unlock-body">
        <button type="button" className="btn btn-sm" onClick={() => navigate("/ask", { state: { question, personalize: true } })}>
          <Icon name="sparkles" /> Review my resume
        </button>
      </div>
    );
  }
  if (unlock.id === "deadlines") {
    const ids = Object.entries(tracked || {})
      .filter(([, v]) => v?.status)
      .map(([id]) => id);
    return (
      <div className="jp-unlock-body">
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => download("north-scholarship-deadlines.ics", deadlineCalendarIcs(ids, window.location.origin))}
        >
          <Icon name="calendar" /> Add {plural(ids.length, "deadline")} to calendar
        </button>
      </div>
    );
  }
  if (unlock.id === "squads") {
    return (
      <div className="jp-unlock-body">
        <Link to="/compass#squad" className="jp-unlock-link">
          Open study squads <Icon name="arrow-right" />
        </Link>
      </div>
    );
  }
  return null;
}

/**
 * My North's journey: a path-specific map of quests, a live seasonal event,
 * a weekly streak and unlocks that open real tools.
 */
function JourneyPath() {
  const j = useJourney();
  const [openId, setOpenId] = useState(null);
  const [toggled, setToggled] = useState({});
  const [changingPath, setChangingPath] = useState(false);
  const isExpanded = (unit, index) => toggled[unit.id] ?? index === j.currentUnitIndex;

  const openQuest = (quest) => {
    const unit = j.units.find((u) => u.quests.some((q) => q.id === quest.id));
    if (unit) setToggled((t) => ({ ...t, [unit.id]: true }));
    setOpenId(quest.id);
    window.setTimeout(() => {
      document.getElementById(`quest-${quest.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 60);
  };

  const unitLayouts = useMemo(
    () =>
      j.units.map((unit) => {
        const points = unit.quests.map((_, i) => ({ x: WAVE[i % WAVE.length], y: i * NODE_GAP + 40 }));
        const d = points
          .map((p, i) => {
            if (i === 0) return `M ${p.x} ${p.y}`;
            const prev = points[i - 1];
            const midY = (prev.y + p.y) / 2;
            return `C ${prev.x} ${midY}, ${p.x} ${midY}, ${p.x} ${p.y}`;
          })
          .join(" ");
        return { points, d, height: (unit.quests.length - 1) * NODE_GAP + 80 };
      }),
    [j.units]
  );

  const currentUnit = j.units[j.currentUnitIndex];
  const daysLeftThisWeek = Math.max(0, WEEKLY_GOAL - j.thisWeekDays);
  const showPicker = !j.path || changingPath;

  return (
    <section className="journey" id="journey" aria-labelledby="journey-title">
      {/* Stats */}
      <div className="jp-stats">
        <div className={`jp-stat jp-streak${j.thisWeekMet ? " lit" : ""}`}>
          <span className="jp-flame">
            <Icon name="flame" />
          </span>
          <div>
            <strong>{plural(j.weekStreak, "week")}</strong>
            <small>streak · {WEEKLY_GOAL} days a week</small>
          </div>
        </div>
        <div className="jp-stat jp-xp">
          <span>
            <Icon name="star" />
          </span>
          <div className="jp-xp-body">
            <strong>
              {j.xp} ★ · {j.rank.name}
            </strong>
            <div className="jp-bar" role="progressbar" aria-label="Progress to next rank" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(j.rankProgress * 100)}>
              <span style={{ width: `${Math.round(j.rankProgress * 100)}%` }} />
            </div>
            <small>{j.nextRank ? `${j.nextRank.min - j.xp} ★ to ${j.nextRank.name}` : "Top rank reached"}</small>
          </div>
        </div>
        <div className="jp-stat jp-freezes" title="Freezes cover a week you miss. Earn them by finishing a unit or an event.">
          <span>
            <Icon name="snowflake" />
          </span>
          <div>
            <strong>{j.freezes}</strong>
            <small>{j.freezes === 1 ? "streak freeze" : "streak freezes"}</small>
          </div>
        </div>
        <div className="jp-week-wrap">
          <WeekStrip days={j.days} thisWeek={j.thisWeek} />
          <small className="jp-week-goal">
            {j.thisWeekMet ? "This week counts. Nice." : `${j.thisWeekDays} of ${WEEKLY_GOAL} days this week`}
          </small>
        </div>
      </div>

      <div className="jp-body">
        <aside className="jp-side">
          <h2 id="journey-title">Your journey</h2>
          <p className="jp-side-sub">
            {j.thisWeekMet
              ? "Your week is in. Anything else you do is extra."
              : j.weekStreak > 0
                ? `Show up ${plural(daysLeftThisWeek, "more day")} this week to keep your ${plural(j.weekStreak, "week")}.`
                : `Show up ${WEEKLY_GOAL} days this week to start a streak.`}
          </p>

          {/* Live seasonal event */}
          {j.event && (
            <div className={`jp-event${j.event.complete ? " done" : ""}`}>
              <span className="jp-event-label">
                <Icon name="flag" /> LIVE EVENT · {j.event.complete ? "COMPLETE" : `${plural(j.event.daysLeft, "day")} left`}
              </span>
              <strong>{j.event.name}</strong>
              <p>{j.event.blurb}</p>
              <ol>
                {j.event.quests.map((q) => (
                  <li key={q.id} className={q.done ? "done" : ""}>
                    <span className="jp-event-check">
                      <Icon name={q.done ? "check" : q.icon} />
                    </span>
                    <span>
                      {q.to && !q.done ? <Link to={q.to}>{q.title}</Link> : q.title}
                      <small>{q.done ? "Done" : q.progress ? statusLine(q) : q.desc}</small>
                    </span>
                    {q.manual && !q.done && (
                      <button type="button" className="jp-mini" onClick={() => j.markManual(q.id)}>
                        Done
                      </button>
                    )}
                  </li>
                ))}
              </ol>
              <small className="jp-event-reward">Finish all three: +60 ★ and a streak freeze.</small>
            </div>
          )}

          {j.today ? (
            <div className="jp-today">
              <span className="jp-today-label">NEXT QUEST</span>
              <div className="jp-today-main">
                <span className="jp-today-icon">
                  <Icon name={j.today.icon} />
                </span>
                <div>
                  <strong>{j.today.title}</strong>
                  <p>{j.today.desc}</p>
                </div>
              </div>
              <div className="jp-today-actions">
                <QuestAction quest={j.today} j={j} />
                {j.today.xp ? <span>+{j.today.xp} ★</span> : null}
              </div>
            </div>
          ) : null}

          {/* Unlocks */}
          <div className="jp-unlocks">
            <h3>Unlocks</h3>
            {j.unlocks.map((u) => (
              <div key={u.id} className={`jp-unlock${u.unlocked ? " on" : ""}`}>
                <span className="jp-unlock-icon">
                  <Icon name={u.unlocked ? u.icon : "lock"} />
                </span>
                <div>
                  <strong>{u.title}</strong>
                  <small>{u.unlocked ? u.desc : `Finish: ${u.missing.join(", ")}`}</small>
                  {u.unlocked && <UnlockBody unlock={u} j={j} />}
                </div>
              </div>
            ))}
          </div>

          <div className="jp-checkins">
            <h3>Check-ins</h3>
            {j.units
              .filter((u) => u.recurring)
              .flatMap((u) => u.quests)
              .map((q) => (
                <button key={q.id} type="button" className={`jp-checkin${q.done ? " done" : ""}`} onClick={() => openQuest(q)}>
                  <span>
                    <Icon name={q.done ? "check" : q.icon} />
                  </span>
                  <span>
                    {q.title}
                    <small>{statusLine(q)}</small>
                  </span>
                </button>
              ))}
          </div>
        </aside>

        <div className="jp-path">
          {/* Path choice */}
          <div className="jp-path-head" id="jp-path-picker">
            {showPicker ? (
              <>
                <p className="jp-path-title">{j.path ? "Switch your path" : "Choose your path"}</p>
                <p className="jp-path-sub">Your map adds a unit of quests for it. You can switch anytime and keep everything you've done.</p>
                <PathPicker
                  current={j.path?.id}
                  onPick={(id) => {
                    j.choosePath(id);
                    setChangingPath(false);
                    setToggled((t) => ({ ...t, [`path-${id}`]: true }));
                  }}
                />
              </>
            ) : (
              <p className="jp-path-current">
                Path: <strong>{j.path.name}</strong>
                <button type="button" className="jp-mini" onClick={() => setChangingPath(true)}>
                  Change
                </button>
              </p>
            )}
          </div>

          {j.units.map((unit, unitIndex) => {
            const unitColor = UNIT_COLORS[unit.path ? "path" : unit.id] || "#63aef5";
            const layout = unitLayouts[unitIndex];
            // Your chosen path is always open; other units unlock in order.
            const locked = !unit.recurring && !unit.path && unitIndex > j.currentUnitIndex;
            const progress = unit.quests.filter((q) => q.done).length;
            return (
              <div key={unit.id} className={`jp-unit${locked ? " locked" : ""}${unit.complete ? " complete" : ""}${unit.path ? " is-path" : ""}`} style={{ "--unit": unitColor }}>
                <button
                  type="button"
                  className="jp-unit-banner"
                  onClick={() => setToggled((t) => ({ ...t, [unit.id]: !isExpanded(unit, unitIndex) }))}
                  aria-expanded={isExpanded(unit, unitIndex)}
                >
                  <div>
                    <small>{unit.recurring ? "ALWAYS ON" : unit.path ? "YOUR PATH" : `UNIT ${unitIndex + 1}`}</small>
                    <strong>{unit.title}</strong>
                    <span>{unit.subtitle}</span>
                  </div>
                  <span className="jp-unit-count">
                    {unit.complete ? <Icon name="check" label="Complete" /> : `${progress}/${unit.quests.length}`}
                    <i className="jp-chevron" aria-hidden="true" />
                  </span>
                </button>

                {!isExpanded(unit, unitIndex) ? (
                  <div className="jp-unit-dots" aria-hidden="true">
                    {unit.quests.map((q) => (
                      <span key={q.id} className={q.done ? "done" : ""} title={q.title} />
                    ))}
                  </div>
                ) : (
                  <div className="jp-track" style={{ height: layout.height }}>
                    <svg className="jp-line" viewBox={`-150 0 300 ${layout.height}`} preserveAspectRatio="xMidYMin meet" aria-hidden="true">
                      <path d={layout.d} />
                    </svg>
                    {unit.quests.map((quest, i) => {
                      const isCurrent = j.current?.id === quest.id;
                      const state = quest.done ? "done" : isCurrent ? "current" : locked ? "locked" : "open";
                      const point = layout.points[i];
                      return (
                        <div key={quest.id} id={`quest-${quest.id}`} className="jp-node-wrap" style={{ top: point.y, "--x": `${point.x}px` }}>
                          {isCurrent && <span className="jp-start">START</span>}
                          <button
                            type="button"
                            className={`jp-node is-${state}`}
                            onClick={() => setOpenId(openId === quest.id ? null : quest.id)}
                            aria-label={`${quest.title}: ${quest.done ? "complete" : isCurrent ? "current quest" : locked ? "locked" : "to do"}`}
                            aria-expanded={openId === quest.id}
                          >
                            <Icon name={quest.done ? "check" : locked ? "lock" : quest.icon} />
                          </button>
                          <span className="jp-node-label">{quest.title}</span>
                          {openId === quest.id && (
                            <QuestCard quest={quest} j={j} locked={locked} lockedBy={currentUnit?.title} onClose={() => setOpenId(null)} />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export default JourneyPath;
