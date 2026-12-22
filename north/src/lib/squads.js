import { useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";
import { KEYS, usePersistentState } from "./storage";

/*
  Study squads: small groups that focus together in Compass.

  - Membership lives on this device (KEYS.squad): the squad code, its name,
    a random member id and the display name you chose.
  - Team data goes through three database functions (see
    supabase/migrations/*_study_squads.sql): create_squad, get_squad and
    log_squad_session. The browser can't read the tables directly.
  - "Who's focusing right now" uses Supabase Realtime presence on a channel
    named after the squad code. Nothing about presence is stored.
*/

export const squadsAvailable = Boolean(supabase);

const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;
export const cleanCode = (code) => String(code || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
export const isValidCode = (code) => CODE_RE.test(cleanCode(code));

function friendlyError(error) {
  const message = String(error?.message || error || "");
  if (error?.code === "PGRST202" || /could not find the function/i.test(message)) {
    return "Study squads aren't set up on this copy of North yet.";
  }
  if (/No squad with that code/i.test(message)) return "No squad has that code. Check it with your friend.";
  if (/Daily focus limit/i.test(message)) return "That's 12 hours of focus today. Get some rest.";
  if (/Failed to fetch|NetworkError/i.test(message)) return "You're offline. Squads need a connection.";
  return message || "Something went wrong with squads.";
}

async function call(fn, args) {
  if (!supabase) throw new Error("Study squads aren't set up on this copy of North yet.");
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(friendlyError(error));
  return data;
}

export async function createSquad(name, goalMinutes = 300) {
  const rows = await call("create_squad", { p_name: name.trim(), p_goal: goalMinutes });
  return rows?.[0] || null;
}

export async function fetchSquad(code) {
  const rows = await call("get_squad", { p_code: cleanCode(code) });
  return rows?.[0] || null;
}

export async function logSquadSession(squad, minutes, planet) {
  if (!squad?.code || minutes < 1) return;
  await call("log_squad_session", {
    p_code: squad.code,
    p_member: squad.memberId,
    p_name: squad.displayName,
    p_minutes: Math.min(240, Math.round(minutes)),
    p_planet: planet || null,
  });
}

const newMemberId = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (c ^ ((Math.random() * 16) >> (c / 4))).toString(16));

/** This device's squad membership, with join/create/leave. */
export function useSquad() {
  const [squad, setSquad] = usePersistentState(KEYS.squad, null);

  const join = async (code, displayName) => {
    const found = await fetchSquad(code);
    if (!found) throw new Error("No squad has that code. Check it with your friend.");
    const membership = {
      code: found.code,
      name: found.name,
      memberId: squad?.code === found.code ? squad.memberId : newMemberId(),
      displayName: displayName.trim().slice(0, 24),
      joinedAt: new Date().toISOString(),
    };
    setSquad(membership);
    return found;
  };

  const create = async (name, displayName, goal) => {
    const made = await createSquad(name, goal);
    if (!made) throw new Error("Couldn't create the squad. Try again.");
    setSquad({ code: made.code, name: made.name, memberId: newMemberId(), displayName: displayName.trim().slice(0, 24), joinedAt: new Date().toISOString() });
    return made;
  };

  const leave = () => setSquad(null);

  return { squad: squad?.code ? squad : null, join, create, leave };
}

/** This week's team total and members for the squad, refreshed every minute. */
export function useSquadWeek(squad) {
  const [week, setWeek] = useState(null);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!squad?.code) return undefined;
    let cancelled = false;
    fetchSquad(squad.code)
      .then((data) => {
        if (!cancelled) {
          setWeek(data);
          setError("");
        }
      })
      .catch((err) => !cancelled && setError(err.message));
    const timer = window.setInterval(() => setTick((t) => t + 1), 60000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [squad?.code, tick]);

  return { week, error, refresh: () => setTick((t) => t + 1) };
}

/**
 * Live presence: everyone in the squad with Compass open, and whether they're
 * focusing (and on which planet, until when). `me` is what this device shares.
 */
export function useSquadPresence(squad, me) {
  const [members, setMembers] = useState([]);
  const channelRef = useRef(null);

  useEffect(() => {
    if (!supabase || !squad?.code) return undefined;
    const channel = supabase.channel(`squad-${squad.code}`, { config: { presence: { key: squad.memberId } } });
    channelRef.current = channel;
    channel.on("presence", { event: "sync" }, () => {
      const state = channel.presenceState();
      setMembers(
        Object.entries(state).map(([id, metas]) => ({ id, ...(metas[metas.length - 1] || {}) }))
      );
    });
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") channel.track({ name: squad.displayName, status: "here", at: Date.now() });
    });
    return () => {
      channelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [squad?.code, squad?.memberId, squad?.displayName]);

  // Share what I'm doing whenever it changes.
  const status = me?.status;
  const planet = me?.planet;
  const endsAt = me?.endsAt;
  useEffect(() => {
    const channel = channelRef.current;
    if (!channel || !squad?.code) return;
    channel.track({ name: squad.displayName, status: status || "here", planet: planet || null, endsAt: endsAt || null, at: Date.now() }).catch(() => {});
  }, [status, planet, endsAt, squad?.code, squad?.displayName]);

  return members;
}
