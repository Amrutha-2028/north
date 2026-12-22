import { useCallback, useState, useSyncExternalStore } from "react";

/*
  On-device storage for North.

  Everything a student enters (profile, GPA, resume, goals, saved scholarships,
  focus progress) lives in this browser's localStorage. Nothing is sent to a
  server. Components share one in-memory cache, so a change on one page shows
  up everywhere at once, and other open tabs update through the "storage" event.
*/

export const KEYS = {
  profile: "north:profile",
  gpa: "north:gpa",
  resume: "north:resume",
  scholarships: "north:scholarships",
  testScores: "north:test-scores",
  goals: "north-goals",
  constellations: "north-constellation-progress",
  // Journey bookkeeping (see lib/journey.js)
  updated: "north:updated", // { [key]: ISO time it last changed }
  days: "north:days", // ["YYYY-MM-DD", ...] days with any activity, for streaks
  journey: "north:journey", // { manual, asked }: things the student did
  visited: "north:visited", // { [route]: ISO } guides opened
  celebrated: "north:celebrated", // { [celebrationKey]: true } completions already celebrated
  focusLog: "north:focus-log", // [{ at: ISO, minutes, planet }] finished focus sessions
  squad: "north:squad", // { code, name, memberId, displayName } this device's study squad
};

// Keys that record activity rather than being activity themselves, so writing
// them never extends a streak (opening a page or seeing a toast isn't "doing").
const META_KEYS = new Set([KEYS.updated, KEYS.days, KEYS.visited, KEYS.celebrated]);

export const todayKey = (date = new Date()) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};

const PREFIXES = ["north:", "north-"];
const cache = new Map();
const listeners = new Map();

function resolve(initial) {
  return typeof initial === "function" ? initial() : initial;
}

function readRaw(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

// Marks "nothing saved yet". Each component then uses its own default, so one
// page's default (say, null) never leaks into another page that expects a
// blank resume object.
const MISSING = Symbol("north:missing");

function readStored(key) {
  if (cache.has(key)) return cache.get(key);

  let value = MISSING;
  const raw = readRaw(key);
  if (raw !== null) {
    try {
      value = JSON.parse(raw);
    } catch {
      value = MISSING;
    }
  }

  cache.set(key, value);
  return value;
}

function read(key, initial) {
  const value = readStored(key);
  return value === MISSING ? resolve(initial) : value;
}

function notify(key) {
  listeners.get(key)?.forEach((listener) => listener());
}

function rawWrite(key, value) {
  cache.set(key, value);
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be full or blocked (private mode). Keep the in-memory value.
  }
  notify(key);
}

/** Saves a value and records when it changed and that today was an active day. */
function write(key, value) {
  rawWrite(key, value);
  recordActivity(key);
}

/**
 * Notes that `key` just changed: stamps its update time and marks today as an
 * active day (streaks). Called by write(), and by modules that save to
 * localStorage on their own, like the constellation rewards.
 */
export function recordActivity(key) {
  if (META_KEYS.has(key)) return;

  const updated = read(KEYS.updated, {});
  rawWrite(KEYS.updated, { ...(updated && typeof updated === "object" ? updated : {}), [key]: new Date().toISOString() });

  const today = todayKey();
  const days = read(KEYS.days, []);
  const list = Array.isArray(days) ? days : [];
  if (list[list.length - 1] !== today) rawWrite(KEYS.days, [...list.filter((d) => d !== today), today].slice(-400));
}

function subscribe(key, listener) {
  if (!listeners.has(key)) listeners.set(key, new Set());
  listeners.get(key).add(listener);
  return () => listeners.get(key)?.delete(listener);
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === null) {
      const keys = [...cache.keys()];
      cache.clear();
      keys.forEach(notify);
      return;
    }
    if (cache.has(event.key)) {
      cache.delete(event.key);
      notify(event.key);
    }
  });
}

/** Like useState, but saved on this device and shared across pages. */
export function usePersistentState(key, initial) {
  const stored = useSyncExternalStore(
    useCallback((listener) => subscribe(key, listener), [key]),
    () => readStored(key),
    () => MISSING
  );
  // This component's own default, created once (stable, so React doesn't re-render forever).
  const [fallback] = useState(() => resolve(initial));
  const value = stored === MISSING ? fallback : stored;

  const setValue = useCallback(
    (next) => {
      // Build on exactly what's on screen: the saved value, or this component's own default.
      const saved = readStored(key);
      const current = saved === MISSING ? fallback : saved;
      write(key, typeof next === "function" ? next(current) : next);
    },
    [key, fallback]
  );

  return [value, setValue];
}

export const defaultProfile = {
  name: "",
  school: "",
  grade: "",
  gradYear: "",
  state: "",
  citizenship: "",
  financialNeed: "",
  intendedMajor: "",
  interests: "",
  email: "",
};

/** Profile hook. The setter merges a partial update into the saved profile. */
export function useProfile() {
  const [stored, setStored] = usePersistentState(KEYS.profile, defaultProfile);
  const profile = stored && typeof stored === "object" ? stored : defaultProfile;

  const updateProfile = useCallback(
    (patch) => setStored((current) => ({ ...defaultProfile, ...current, ...patch })),
    [setStored]
  );

  return [{ ...defaultProfile, ...profile }, updateProfile];
}

function northKeys() {
  const keys = [];
  try {
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (key && PREFIXES.some((prefix) => key.startsWith(prefix))) keys.push(key);
    }
  } catch {
    // Ignore blocked storage.
  }
  return keys;
}

/** Everything North has saved on this device, as one JSON-ready object. */
export function exportAll() {
  const data = {};
  northKeys().forEach((key) => {
    try {
      data[key] = JSON.parse(readRaw(key));
    } catch {
      data[key] = readRaw(key);
    }
  });
  return { app: "north", version: 1, exportedAt: new Date().toISOString(), data };
}

/** Restore a backup made by exportAll(). Returns how many items were restored. */
export function importAll(backup) {
  if (!backup || backup.app !== "north" || typeof backup.data !== "object") {
    throw new Error("This file is not a North backup.");
  }
  let count = 0;
  Object.entries(backup.data).forEach(([key, value]) => {
    if (!PREFIXES.some((prefix) => key.startsWith(prefix))) return;
    rawWrite(key, value); // keep the backup's own timestamps and streak days
    count += 1;
  });
  window.dispatchEvent(new Event("north-constellations-updated"));
  return count;
}

/** Delete everything North saved on this device. */
export function clearAll() {
  northKeys().forEach((key) => {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore blocked storage.
    }
    cache.delete(key);
    notify(key);
  });
  window.dispatchEvent(new Event("north-constellations-updated"));
}

/** Rough size of North's saved data, in kilobytes. */
export function storageSizeKb() {
  const bytes = northKeys().reduce((total, key) => total + (readRaw(key)?.length || 0) + key.length, 0);
  return Math.max(0, Math.round((bytes * 2) / 102.4) / 10);
}
