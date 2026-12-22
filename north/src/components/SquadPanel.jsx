import { useState } from "react";
import { useProfile } from "../lib/storage";
import { cleanCode, isValidCode, squadsAvailable, useSquad, useSquadPresence, useSquadWeek } from "../lib/squads";
import Icon from "./Icon";
import "./SquadPanel.css";

function minutesLeft(endsAt) {
  if (!endsAt) return null;
  return Math.max(0, Math.round((endsAt - Date.now()) / 60000));
}

/** Create or join a squad. */
function SquadForms({ onCreate, onJoin, defaultName }) {
  const [mode, setMode] = useState("join");
  const [squadName, setSquadName] = useState("");
  const [code, setCode] = useState("");
  const [displayName, setDisplayName] = useState(defaultName);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    if (!displayName.trim()) return setError("Add the name your squad will see.");
    setBusy(true);
    try {
      if (mode === "join") {
        if (!isValidCode(code)) throw new Error("Squad codes are 6 letters and numbers.");
        await onJoin(code, displayName);
      } else {
        if (!squadName.trim()) throw new Error("Give your squad a name.");
        await onCreate(squadName, displayName);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="squad-form" onSubmit={submit}>
      <div className="squad-tabs" role="tablist" aria-label="Join or start a squad">
        <button type="button" role="tab" aria-selected={mode === "join"} onClick={() => setMode("join")}>
          Join with a code
        </button>
        <button type="button" role="tab" aria-selected={mode === "create"} onClick={() => setMode("create")}>
          Start a squad
        </button>
      </div>
      {mode === "join" ? (
        <label>
          Squad code
          <input value={code} onChange={(e) => setCode(cleanCode(e.target.value))} placeholder="e.g. K7M2QX" autoComplete="off" inputMode="text" />
        </label>
      ) : (
        <label>
          Squad name
          <input value={squadName} onChange={(e) => setSquadName(e.target.value.slice(0, 40))} placeholder="e.g. AP Bio crew" />
        </label>
      )}
      <label>
        Your name in the squad
        <input value={displayName} onChange={(e) => setDisplayName(e.target.value.slice(0, 24))} placeholder="First name or nickname" />
      </label>
      {error && <p className="squad-error">{error}</p>}
      <button type="submit" className="squad-submit" disabled={busy}>
        {busy ? "One second…" : mode === "join" ? "Join squad" : "Create squad"}
      </button>
      <p className="squad-note">Your squad sees your name, when you're focusing and your minutes this week. Nothing else from North leaves your device.</p>
    </form>
  );
}

/**
 * Study squad panel for Compass: create or join with a code, see who's
 * focusing right now, and work toward a shared weekly goal.
 */
function SquadPanel({ me }) {
  const [profile] = useProfile();
  const { squad, join, create, leave } = useSquad();
  const { week, error, refresh } = useSquadWeek(squad);
  const live = useSquadPresence(squad, me);
  const [copied, setCopied] = useState(false);

  if (!squadsAvailable) {
    return (
      <section className="squad" id="squad" aria-labelledby="squad-title">
        <h2 id="squad-title">Study squads</h2>
        <p className="squad-muted">Study squads need North's database, which isn't connected on this copy of the site.</p>
      </section>
    );
  }

  const goal = week?.weekly_goal_minutes || 300;
  const total = week?.week_minutes || 0;
  const pct = Math.min(100, Math.round((total / goal) * 100));
  const focusing = live.filter((m) => m.status === "focusing");

  return (
    <section className="squad" id="squad" aria-labelledby="squad-title">
      <div className="squad-head">
        <div>
          <p className="squad-label">
            <Icon name="users" /> STUDY SQUAD
          </p>
          <h2 id="squad-title">{squad ? squad.name : "Focus with friends"}</h2>
          {!squad && <p className="squad-muted">Start a squad, share the code, and see each other focusing live. Every minute counts toward one weekly team goal.</p>}
        </div>
        {squad && (
          <div className="squad-code">
            <span>Code</span>
            <strong>{squad.code}</strong>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(squad.code).then(() => setCopied(true)).catch(() => {});
                window.setTimeout(() => setCopied(false), 1500);
              }}
            >
              <Icon name={copied ? "check" : "copy"} /> {copied ? "Copied" : "Copy"}
            </button>
          </div>
        )}
      </div>

      {!squad ? (
        <SquadForms onCreate={create} onJoin={join} defaultName={profile.name?.trim().split(/\s+/)[0] || ""} />
      ) : (
        <div className="squad-body">
          <div className="squad-goal">
            <div className="squad-goal-top">
              <span>This week's team goal</span>
              <strong>
                {total} / {goal} min
              </strong>
            </div>
            <div className="squad-bar" role="progressbar" aria-label="Team goal progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
              <span style={{ width: `${pct}%` }} />
            </div>
            <small>{pct >= 100 ? "Goal reached. Everything from here is bonus." : `${goal - total} minutes to go, together.`}</small>
            {error && <p className="squad-error">{error}</p>}
          </div>

          <div className="squad-columns">
            <div>
              <h3>Right now</h3>
              {live.length === 0 ? (
                <p className="squad-muted">Connecting…</p>
              ) : (
                <ul className="squad-live">
                  {live.map((m) => (
                    <li key={m.id} className={m.status === "focusing" ? "focusing" : ""}>
                      <span className="squad-dot" aria-hidden="true" />
                      <span>
                        {m.name || "Someone"}
                        {m.id === squad.memberId ? " (you)" : ""}
                      </span>
                      <small>
                        {m.status === "focusing"
                          ? `Focusing${m.planet ? ` on ${m.planet}` : ""}${minutesLeft(m.endsAt) != null ? ` · ${minutesLeft(m.endsAt)} min left` : ""}`
                          : "In Compass"}
                      </small>
                    </li>
                  ))}
                </ul>
              )}
              {focusing.length > 0 && <p className="squad-muted">{focusing.length === 1 ? "1 person is" : `${focusing.length} people are`} focusing. Join them.</p>}
            </div>
            <div>
              <h3>This week</h3>
              {(week?.members || []).length === 0 ? (
                <p className="squad-muted">No focus minutes yet this week. Finish a session to get the squad going.</p>
              ) : (
                <ul className="squad-week">
                  {week.members.map((m) => (
                    <li key={m.member_id}>
                      <span>{m.name}</span>
                      <small>{m.minutes} min</small>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="squad-actions">
            <button type="button" onClick={refresh}>
              Refresh
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.confirm(`Leave ${squad.name}? You can rejoin with the code ${squad.code}.`)) leave();
              }}
            >
              Leave squad
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export default SquadPanel;
