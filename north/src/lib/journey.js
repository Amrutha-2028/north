import { useEffect, useMemo, useState } from "react";
import { KEYS, todayKey, useProfile, usePersistentState } from "./storage";
import { countCourses, createGpaState } from "./gpa";
import { getConstellationProgress } from "./constellationRewards";

/*
  The North journey: a Duolingo-style path through high school planning.

  Every quest checks itself from what the student actually saved on North
  (profile, GPA, resume, goals, scholarships, focus stars, pages explored), so
  progress can't be faked by tapping a button and it updates the moment they
  do the real thing. A few quests that happen outside North (sending a cold
  email) are marked done by hand.

  The last unit is the come-back loop: check-ins that re-open when they go
  stale (e.g. "refresh your resume" every 30 days), plus a daily streak
  counted from days the student changed anything on North.
*/

const DAY = 24 * 60 * 60 * 1000;

const resumeEntries = (resume) =>
  (Array.isArray(resume?.sections) ? resume.sections : []).flatMap((section) =>
    (section.entries || []).filter((entry) => entry.title?.trim() || entry.details?.trim())
  );

const trackedStatuses = (tracked) =>
  Object.values(tracked && typeof tracked === "object" ? tracked : {})
    .map((item) => item?.status)
    .filter(Boolean);

export const UNITS = [
  {
    id: "liftoff",
    title: "Liftoff",
    subtitle: "Set up your North",
    quests: [
      { id: "name", icon: "north", title: "Name your North", desc: "Add your name and grade so North can tailor everything to you.", to: "/me#profile", xp: 10, check: (c) => Boolean(c.profile.name?.trim() && c.profile.grade) },
      { id: "coordinates", icon: "pin", title: "Set your coordinates", desc: "Add your school, state and graduation year.", to: "/me#profile", xp: 10, check: (c) => Boolean(c.profile.school?.trim() && c.profile.state && c.profile.gradYear) },
      { id: "direction", icon: "compass", title: "Pick a direction", desc: "Add an intended major or a few interests. It powers scholarship matching and Ask North.", to: "/me#profile", xp: 15, check: (c) => Boolean(c.profile.intendedMajor?.trim() || c.profile.interests?.trim()) },
      { id: "grades", icon: "trend", title: "Log your grades", desc: "Enter at least one class in the GPA calculator.", to: "/gpa", xp: 15, check: (c) => c.courses > 0 },
      { id: "first-goal", icon: "target", title: "Set your first goal", desc: "Write down one thing you're working toward this year.", to: "/goals", xp: 15, check: (c) => c.goals.length > 0 },
    ],
  },
  {
    id: "record",
    title: "Build your record",
    subtitle: "Turn what you do into a resume",
    quests: [
      { id: "resume-start", icon: "file", title: "Start your resume", desc: "Add your first activity, job, class or award.", to: "/resume-maker", xp: 20, check: (c) => c.resumeEntries.length >= 1 },
      { id: "resume-three", icon: "layers", title: "Three entries strong", desc: "Get three activities, skills or awards on your resume.", to: "/resume-maker", xp: 25, check: (c) => c.resumeEntries.length >= 3 },
      { id: "resume-details", icon: "pen", title: "Show your impact", desc: "Describe what you actually did in one activity. Try Polish with AI.", to: "/resume-maker", xp: 25, check: (c) => c.resumeEntries.some((e) => (e.details || "").trim().length >= 60) },
      { id: "first-star", icon: "star", title: "Light your first star", desc: "Finish a 10-minute focus session in Compass.", to: "/compass", xp: 20, check: (c) => c.starsLit >= 1 },
      { id: "goal-done", icon: "check-circle", title: "Finish a goal", desc: "Check off one goal you set.", to: "/goals", xp: 25, check: (c) => c.goals.some((g) => g.completed) },
    ],
  },
  {
    id: "money",
    title: "Find the money",
    subtitle: "Scholarships, start to finish",
    quests: [
      { id: "match", icon: "search", title: "Unlock matching", desc: "Add your grade and state so scholarships filter to ones you can win.", to: "/me#profile", xp: 10, check: (c) => Boolean(c.profile.grade && c.profile.state) },
      { id: "save-three", icon: "bookmark", title: "Research three scholarships", desc: "Save three scholarships that fit you.", to: "/scholarships", xp: 20, check: (c) => c.statuses.length >= 3 },
      { id: "ask", icon: "message", title: "Ask North", desc: "Ask the AI advisor a question about your plans.", to: "/ask", xp: 15, check: (c) => c.journey.asked > 0 },
      { id: "applying", icon: "send", title: "Start an application", desc: "Move a saved scholarship to Applying.", to: "/scholarships", xp: 30, check: (c) => c.statuses.some((s) => ["applying", "submitted", "won"].includes(s)) },
      { id: "submitted", icon: "inbox", title: "Hit submit", desc: "Submit a scholarship application and mark it Submitted.", to: "/scholarships", xp: 50, check: (c) => c.statuses.some((s) => ["submitted", "won"].includes(s)) },
    ],
  },
  {
    id: "explore",
    title: "Explore",
    subtitle: "Plan ahead and get involved",
    quests: [
      { id: "four-year", icon: "map", title: "Map four years", desc: "Read the planning guide and sketch your four-year schedule.", to: "/schedule", xp: 15, check: (c) => Boolean(c.journey.visited["/schedule"]) },
      { id: "aps", icon: "book", title: "Scout your APs", desc: "See which APs fit your interests and when people take them.", to: "/ap-classes", xp: 15, check: (c) => Boolean(c.journey.visited["/ap-classes"]) },
      { id: "test-plan", icon: "flask", title: "Make a test plan", desc: "Read the ACT, PSAT and SAT strategy guide.", to: "/test-prep", xp: 15, check: (c) => Boolean(c.journey.visited["/test-prep"]) },
      { id: "opportunities", icon: "bulb", title: "Find an opportunity", desc: "Explore internships, research, competitions and summer ideas.", to: "/opportunities", xp: 15, check: (c) => Boolean(c.journey.visited["/opportunities"]) },
      { id: "cold-email", icon: "mail", title: "Send a cold email", desc: "Use North's template to email a professor, mentor or organization. Mark it done once it's sent.", to: "/opportunities", xp: 50, manual: true, check: (c) => Boolean(c.journey.manual["cold-email"]) },
      { id: "constellation", icon: "constellation", title: "Form a constellation", desc: "Light enough focus stars to complete your first constellation.", to: "/compass", xp: 40, check: (c) => c.constellationsDone >= 1 },
    ],
  },
  {
    id: "orbit",
    title: "Stay in orbit",
    subtitle: "Check-ins that keep you on track",
    recurring: true,
    quests: [
      { id: "reminder", icon: "bell", title: "Set a weekly reminder", desc: "Add a weekly North check-in to your calendar so you keep coming back.", to: null, xp: 20, manual: true, action: "calendar", check: (c) => Boolean(c.journey.manual.reminder) },
      { id: "goals-weekly", icon: "target", title: "Weekly goal review", desc: "Update or check off a goal. Re-opens every 7 days.", to: "/goals", xp: 10, every: 7, key: KEYS.goals },
      { id: "scholarships-sweep", icon: "dollar", title: "Scholarship sweep", desc: "Save, update or apply to a scholarship. Re-opens every 14 days.", to: "/scholarships", xp: 15, every: 14, key: KEYS.scholarships },
      { id: "resume-refresh", icon: "file", title: "Resume refresh", desc: "Add something new you've done. Re-opens every 30 days.", to: "/resume-maker", xp: 20, every: 30, key: KEYS.resume },
      { id: "grades-checkin", icon: "trend", title: "Grades check-in", desc: "Update your GPA with new grades. Re-opens every 90 days (about once a quarter).", to: "/gpa", xp: 20, every: 90, key: KEYS.gpa },
    ],
  },
];

export const ALL_QUESTS = UNITS.flatMap((unit) => unit.quests.map((quest) => ({ ...quest, unit })));

export const RANKS = [
  { min: 0, name: "Stargazer" },
  { min: 100, name: "Navigator" },
  { min: 250, name: "Pathfinder" },
  { min: 450, name: "Voyager" },
  { min: 700, name: "North Star" },
];

export const defaultJourney = { manual: {}, asked: 0 };

/** Current streak: consecutive active days ending today (or yesterday, still alive). */
export function computeStreak(days, now = new Date()) {
  const set = new Set(Array.isArray(days) ? days : []);
  const today = todayKey(now);
  const yesterday = todayKey(new Date(now.getTime() - DAY));
  let cursor = set.has(today) ? now : set.has(yesterday) ? new Date(now.getTime() - DAY) : null;
  let streak = 0;
  while (cursor && set.has(todayKey(cursor))) {
    streak += 1;
    cursor = new Date(cursor.getTime() - DAY);
  }
  return { streak, activeToday: set.has(today) };
}

/** Pure: turns everything North has saved into quest states, XP, rank and the next step. */
export function computeJourney(ctx, now = new Date()) {
  const units = UNITS.map((unit) => {
    const quests = unit.quests.map((quest) => {
      if (quest.every) {
        const last = ctx.updated?.[quest.key] ? new Date(ctx.updated[quest.key]) : null;
        const age = last ? (now - last) / DAY : Infinity;
        const done = age < quest.every;
        return {
          ...quest,
          done,
          // One celebration (and one XP award) per refresh.
          celebrationKey: done ? `${quest.id}@${todayKey(last)}` : null,
          lastAt: last,
          dueIn: done ? Math.ceil(quest.every - age) : 0,
          overdueBy: last && !done ? Math.floor(age - quest.every) : null,
        };
      }
      const done = Boolean(quest.check(ctx));
      return { ...quest, done, celebrationKey: done ? quest.id : null };
    });
    const doneCount = quests.filter((q) => q.done).length;
    return { ...unit, quests, doneCount, complete: doneCount === quests.length };
  });

  // XP never goes down: finished milestones, plus every check-in ever completed
  // (each refresh is remembered in journey.celebrated as "id@date").
  const celebrated = Object.keys(ctx.journey?.celebrated || {});
  const xp = units.reduce(
    (total, unit) =>
      total +
      unit.quests.reduce((sum, q) => {
        if (q.every) {
          const times = new Set([...celebrated.filter((k) => k.startsWith(`${q.id}@`)), q.celebrationKey].filter(Boolean)).size;
          return sum + times * q.xp;
        }
        return sum + (q.done ? q.xp : 0);
      }, 0),
    0
  );
  const rankIndex = RANKS.reduce((best, rank, i) => (xp >= rank.min ? i : best), 0);
  const rank = RANKS[rankIndex];
  const nextRank = RANKS[rankIndex + 1] || null;

  // The path's "you are here": the first unfinished milestone (check-ins don't block the path).
  const milestoneUnits = units.filter((u) => !u.recurring);
  const current = milestoneUnits.flatMap((u) => u.quests).find((q) => !q.done) || null;
  const currentUnitIndex = current ? units.findIndex((u) => u.quests.some((q) => q.id === current.id)) : units.length - 1;

  // Today's quest: an overdue check-in first (that's what brings people back), else the next milestone.
  const dueCheckin = units
    .filter((u) => u.recurring)
    .flatMap((u) => u.quests)
    .filter((q) => !q.done && !q.manual)
    .sort((a, b) => (b.overdueBy ?? 999) - (a.overdueBy ?? 999))[0];
  const today = current || dueCheckin || null;

  const totalMilestones = milestoneUnits.reduce((n, u) => n + u.quests.length, 0);
  const doneMilestones = milestoneUnits.reduce((n, u) => n + u.doneCount, 0);

  return {
    units,
    xp,
    rank,
    nextRank,
    rankProgress: nextRank ? (xp - rank.min) / (nextRank.min - rank.min) : 1,
    current,
    currentUnitIndex,
    today,
    totalMilestones,
    doneMilestones,
    ...computeStreak(ctx.days, now),
  };
}

/** React hook: the live journey, recomputed whenever any saved data changes. */
export function useJourney() {
  const [profile] = useProfile();
  const [gpaState] = usePersistentState(KEYS.gpa, createGpaState);
  const [resume] = usePersistentState(KEYS.resume, null);
  const [goals] = usePersistentState(KEYS.goals, []);
  const [tracked] = usePersistentState(KEYS.scholarships, {});
  const [updated] = usePersistentState(KEYS.updated, {});
  const [days] = usePersistentState(KEYS.days, []);
  const [storedJourney, setJourney] = usePersistentState(KEYS.journey, defaultJourney);
  const [visited] = usePersistentState(KEYS.visited, {});
  const [celebrated, setCelebrated] = usePersistentState(KEYS.celebrated, {});
  const [constellations, setConstellations] = useState(getConstellationProgress);

  useEffect(() => {
    const refresh = () => setConstellations(getConstellationProgress());
    window.addEventListener("north-constellations-updated", refresh);
    return () => window.removeEventListener("north-constellations-updated", refresh);
  }, []);

  const journey = useMemo(
    () => ({ ...defaultJourney, ...(storedJourney || {}), visited: visited || {}, celebrated: celebrated || {} }),
    [storedJourney, visited, celebrated]
  );

  const state = useMemo(
    () =>
      computeJourney({
        profile,
        courses: countCourses(gpaState),
        resumeEntries: resumeEntries(resume),
        goals: Array.isArray(goals) ? goals : [],
        statuses: trackedStatuses(tracked),
        starsLit: constellations.reduce((n, c) => n + c.starsLit, 0),
        constellationsDone: constellations.filter((c) => c.starsLit >= c.stars.length).length,
        updated: updated || {},
        days,
        journey,
      }),
    [profile, gpaState, resume, goals, tracked, constellations, updated, days, journey]
  );

  const markManual = (id, done = true) =>
    setJourney((current) => {
      const base = { ...defaultJourney, ...(current || {}) };
      const manual = { ...base.manual };
      if (done) manual[id] = new Date().toISOString();
      else delete manual[id];
      return { ...base, manual };
    });

  const markCelebrated = (ids) =>
    setCelebrated((current) => ({ ...(current || {}), ...Object.fromEntries(ids.map((id) => [id, true])) }));

  return { ...state, days: Array.isArray(days) ? days : [], journey, markManual, markCelebrated };
}

/** Records that a guide page was opened (for the Explore quests). Only writes the first time. */
export function useTrackVisit(pathname) {
  const [visited, setVisited] = usePersistentState(KEYS.visited, {});
  const tracked = ["/schedule", "/ap-classes", "/test-prep", "/opportunities", "/courses", "/scholarships"];
  const seen = Boolean(visited?.[pathname]);
  useEffect(() => {
    if (!tracked.includes(pathname) || seen) return;
    setVisited((current) => ({ ...(current || {}), [pathname]: new Date().toISOString() }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, seen]);
}

/** A weekly calendar event (.ics) that links back to North: a reminder that needs no server. */
export function weeklyReminderIcs(origin, now = new Date()) {
  const start = new Date(now);
  start.setDate(start.getDate() + ((7 - start.getDay()) % 7 || 7)); // next Sunday
  start.setHours(17, 0, 0, 0);
  const end = new Date(start.getTime() + 20 * 60 * 1000);
  const fmt = (d) =>
    `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}T${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}00`;
  const url = `${origin}/me`;
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//North//Journey//EN",
    "BEGIN:VEVENT",
    `UID:north-weekly-${now.getTime()}@north`,
    `DTSTAMP:${now.toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART:${fmt(start)}`,
    `DTEND:${fmt(end)}`,
    "RRULE:FREQ=WEEKLY",
    "SUMMARY:North check-in",
    `DESCRIPTION:Keep your streak: finish today's quest\\, update your resume and check scholarship deadlines. ${url}`,
    `URL:${url}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT0M",
    "ACTION:DISPLAY",
    "DESCRIPTION:North check-in",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}
