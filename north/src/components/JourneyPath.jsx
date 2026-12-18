import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { todayKey } from "../lib/storage";
import { useJourney, weeklyReminderIcs } from "../lib/journey";
import "./JourneyPath.css";

// Duolingo-style zig-zag: each node shifts left/right along a gentle wave.
const WAVE = [0, 56, 84, 56, 0, -56, -84, -56];
const NODE_GAP = 112;

function plural(n, word) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function downloadReminder(markManual) {
  const ics = weeklyReminderIcs(window.location.origin);
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "north-weekly-check-in.ics";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  markManual("reminder");
}

/** Where a quest's "Go" button takes you. Profile quests scroll to the form on this page. */
function QuestAction({ quest, markManual, className = "btn btn-primary btn-sm" }) {
  if (quest.action === "calendar") {
    return (
      <button type="button" className={className} onClick={() => downloadReminder(markManual)}>
        Add to calendar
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
  return quest.done ? "Complete" : "To do";
}

function QuestCard({ quest, locked, lockedBy, markManual, onClose }) {
  return (
    <div className="jp-card" role="dialog" aria-label={quest.title}>
      <div className="jp-card-head">
        <span className="jp-card-icon" aria-hidden="true">{quest.icon}</span>
        <div>
          <strong>{quest.title}</strong>
          <small>
            {statusLine(quest)} · +{quest.xp} XP
          </small>
        </div>
        <button type="button" className="jp-card-close" onClick={onClose} aria-label="Close quest">
          ×
        </button>
      </div>
      <p>{quest.desc}</p>
      {locked && !quest.done && <p className="jp-card-lock">🔒 Finish {lockedBy} first, or jump ahead anyway.</p>}
      <div className="jp-card-actions">
        {(!quest.done || quest.every) && <QuestAction quest={quest} markManual={markManual} />}
        {quest.manual && quest.action !== "calendar" && (
          <button type="button" className="btn btn-sm" onClick={() => markManual(quest.id, !quest.done)}>
            {quest.done ? "Undo" : "I did it ✓"}
          </button>
        )}
        {quest.done && !quest.every && !quest.manual && <span className="jp-card-done">✓ Checked automatically</span>}
      </div>
    </div>
  );
}

function WeekStrip({ days }) {
  const set = new Set(days || []);
  const now = new Date();
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now.getTime() - (6 - i) * 86400000);
    return { key: todayKey(d), label: d.toLocaleDateString(undefined, { weekday: "narrow" }), today: i === 6 };
  });
  return (
    <div className="jp-week" aria-label="This week's activity">
      {week.map((day) => (
        <span key={day.key} className={`${set.has(day.key) ? "on" : ""}${day.today ? " today" : ""}`}>
          <i aria-hidden="true">{set.has(day.key) ? "🔥" : ""}</i>
          {day.label}
        </span>
      ))}
    </div>
  );
}

/**
 * My North's journey: a winding path of quests that check themselves off as
 * the student uses North, with a streak, XP, ranks and check-ins that re-open
 * so there's always a reason to come back.
 */
function JourneyPath() {
  const j = useJourney();
  const [openId, setOpenId] = useState(null);
  // Only the unit you're on is open by default; tap any banner to open or close it.
  const [toggled, setToggled] = useState({});
  const isExpanded = (unit, index) => toggled[unit.id] ?? index === j.currentUnitIndex;

  // Open a quest from the sidebar: expand its unit, then bring the node into view.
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
        // Smooth curve through the node centers (x is relative to the column center).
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

  return (
    <section className="journey" id="journey" aria-labelledby="journey-title">
      <div className="jp-stats">
        <div className={`jp-stat jp-streak${j.activeToday ? " lit" : ""}`}>
          <span className="jp-flame" aria-hidden="true">🔥</span>
          <div>
            <strong>{j.streak}</strong>
            <small>day streak</small>
          </div>
        </div>
        <div className="jp-stat jp-xp">
          <span aria-hidden="true">⭐</span>
          <div className="jp-xp-body">
            <strong>
              {j.xp} XP · {j.rank.name}
            </strong>
            <div className="jp-bar" role="progressbar" aria-label="Progress to next rank" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(j.rankProgress * 100)}>
              <span style={{ width: `${Math.round(j.rankProgress * 100)}%` }} />
            </div>
            <small>{j.nextRank ? `${j.nextRank.min - j.xp} XP to ${j.nextRank.name}` : "Top rank reached ✦"}</small>
          </div>
        </div>
        <div className="jp-stat">
          <span aria-hidden="true">🗺️</span>
          <div>
            <strong>
              {j.doneMilestones}/{j.totalMilestones}
            </strong>
            <small>quests done</small>
          </div>
        </div>
        <WeekStrip days={j.days} />
      </div>

      <div className="jp-body">
        <aside className="jp-side">
          <h2 id="journey-title">Your journey</h2>
          <p className="jp-side-sub">
            {j.activeToday
              ? "Streak safe for today. Keep the momentum going."
              : j.streak > 0
                ? `Do one thing today to keep your ${j.streak}-day streak.`
                : "Do one quest today to start a streak."}
          </p>

          {j.today ? (
            <div className="jp-today" style={{ "--unit": j.today.unit?.color || currentUnit?.color }}>
              <span className="jp-today-label">TODAY'S QUEST</span>
              <div className="jp-today-main">
                <span className="jp-today-icon" aria-hidden="true">{j.today.icon}</span>
                <div>
                  <strong>{j.today.title}</strong>
                  <p>{j.today.desc}</p>
                </div>
              </div>
              <div className="jp-today-actions">
                <QuestAction quest={j.today} markManual={j.markManual} />
                <span>+{j.today.xp} XP</span>
              </div>
            </div>
          ) : (
            <div className="jp-today">
              <span className="jp-today-label">ALL CAUGHT UP</span>
              <p>Every quest and check-in is done. Come back when a check-in re-opens.</p>
            </div>
          )}

          <div className="jp-checkins">
            <h3>Check-ins</h3>
            {j.units
              .filter((u) => u.recurring)
              .flatMap((u) => u.quests)
              .map((q) => (
                <button key={q.id} type="button" className={`jp-checkin${q.done ? " done" : ""}`} onClick={() => openQuest(q)}>
                  <span aria-hidden="true">{q.done ? "✓" : q.icon}</span>
                  <span>
                    {q.title}
                    <small>{statusLine(q)}</small>
                  </span>
                </button>
              ))}
          </div>
        </aside>

        <div className="jp-path">
          {j.units.map((unit, unitIndex) => {
            const layout = unitLayouts[unitIndex];
            const locked = !unit.recurring && unitIndex > j.currentUnitIndex;
            const progress = layout.points.filter((_, i) => unit.quests[i].done).length;
            return (
              <div key={unit.id} className={`jp-unit${locked ? " locked" : ""}${unit.complete ? " complete" : ""}`} style={{ "--unit": unit.color }}>
                <button
                  type="button"
                  className="jp-unit-banner"
                  onClick={() => setToggled((t) => ({ ...t, [unit.id]: !isExpanded(unit, unitIndex) }))}
                  aria-expanded={isExpanded(unit, unitIndex)}
                >
                  <div>
                    <small>{unit.recurring ? "ALWAYS ON" : `UNIT ${unitIndex + 1}`}</small>
                    <strong>{unit.title}</strong>
                    <span>{unit.subtitle}</span>
                  </div>
                  <span className="jp-unit-count">
                    {unit.complete ? "✓" : `${progress}/${unit.quests.length}`}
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
                          <span aria-hidden="true">{quest.done ? "✓" : locked ? "🔒" : quest.icon}</span>
                        </button>
                        <span className="jp-node-label">{quest.title}</span>
                        {openId === quest.id && (
                          <QuestCard
                            quest={quest}
                            locked={locked}
                            lockedBy={currentUnit?.title}
                            markManual={j.markManual}
                            onClose={() => setOpenId(null)}
                          />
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
