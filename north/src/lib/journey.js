import { useEffect, useMemo, useState } from "react";
import { KEYS, todayKey, useProfile, usePersistentState } from "./storage";
import { countCourses, createGpaState } from "./gpa";
import { getConstellationProgress } from "./constellationRewards";
import { scholarships } from "./scholarships";

/*
  The North journey: a path through high school planning that students come
  back to.

  - Quests check themselves from what the student actually saved on North
    (profile, GPA, resume, goals, scholarships, focus sessions, guides opened).
  - Students choose a PATH (STEM, health, business, arts, humanities or still
    exploring) and the map gains a unit written for it.
  - SEASONAL EVENTS follow the school year (scholarship season, course
    registration, AP sprint, summer). Their quests only count work done during
    the event, so each season is a fresh reason to return.
  - The STREAK is weekly and forgiving: show up 3 days in a week to keep it.
    Finishing a unit or an event earns a freeze that covers one missed week.
  - Finishing quests UNLOCKS real tools (scholarship matches, an AI resume
    review, a deadline calendar, study squads), not just points.
*/

const DAY = 24 * 60 * 60 * 1000;
export const WEEKLY_GOAL = 3;
export const MAX_FREEZES = 2;

// ---------- Data helpers ----------
const resumeEntriesOf = (resume) =>
  (Array.isArray(resume?.sections) ? resume.sections : []).flatMap((section) =>
    (section.entries || [])
      .filter((entry) => entry.title?.trim() || entry.details?.trim())
      .map((entry) => ({ ...entry, section: section.title || "" }))
  );

const trackedOf = (tracked) =>
  Object.entries(tracked && typeof tracked === "object" ? tracked : {})
    .filter(([, item]) => item?.status)
    .map(([id, item]) => ({ id, status: item.status, updatedAt: item.updatedAt ? new Date(item.updatedAt) : null }));

const entryText = (e) => `${e.section} ${e.title} ${e.organization} ${e.details}`;
const scholarshipText = (id) => {
  const s = scholarships.find((x) => x.id === id);
  return s ? `${s.name} ${s.org} ${s.summary} ${(s.requirements || []).join(" ")} ${s.audience || ""}` : "";
};
const since = (iso, start) => Boolean(iso) && new Date(iso) >= start;
const visitedSince = (c, route, start) => since(c.journey.visited[route], start);
const resumeMatches = (c, re) => c.resumeEntries.some((e) => re.test(entryText(e)));
const savedMatches = (c, re) => c.tracked.some((t) => re.test(scholarshipText(t.id)));
const manual = (c, id) => Boolean(c.journey.manual[id]);

// ---------- Paths: each adds its own unit to the map ----------
export const PATHS = [
  {
    id: "stem",
    name: "STEM & computer science",
    short: "STEM",
    blurb: "Engineering, coding, math and the sciences.",
    quests: [
      { id: "stem-plan", icon: "map", title: "Plan your math and science ladder", desc: "Read the planning and AP guides and sketch which math and science you'll take each year.", to: "/ap-classes", xp: 15, check: (c) => Boolean(c.journey.visited["/schedule"] && c.journey.visited["/ap-classes"]) },
      { id: "stem-activity", icon: "file", title: "Add a STEM activity", desc: "Put a robotics team, coding club, science fair or research role on your resume.", to: "/resume-maker", xp: 20, check: (c) => resumeMatches(c, /robot|cod(e|ing)|program|engineer|science|math|research|olympiad|hackathon|stem|lab/i) },
      { id: "stem-build", icon: "pen", title: "Build something you can show", desc: "Start a project with a result: an app, a website, a robot, an experiment. Add it to your resume with what it does.", to: "/resume-maker", xp: 40, check: (c) => resumeMatches(c, /project|built|build|app|website|robot|prototype|experiment|designed/i) },
      { id: "stem-compete", icon: "trophy", title: "Pick a competition", desc: "Choose one to enter this year (Science Olympiad, USACO, FIRST, AMC, a hackathon) and mark it.", to: "/opportunities", xp: 30, manual: true, check: (c) => manual(c, "stem-compete") },
      { id: "stem-fund", icon: "bookmark", title: "Save a STEM scholarship", desc: "Save a scholarship that rewards science, math, engineering or computing.", to: "/scholarships", xp: 20, check: (c) => savedMatches(c, /stem|science|engineer|comput|math|technolog/i) },
    ],
  },
  {
    id: "health",
    name: "Health & medicine",
    short: "Health",
    blurb: "Pre-med, nursing, public health and care work.",
    quests: [
      { id: "health-plan", icon: "map", title: "Plan your science sequence", desc: "Map biology, chemistry and the APs that fit before senior year.", to: "/ap-classes", xp: 15, check: (c) => Boolean(c.journey.visited["/schedule"] && c.journey.visited["/ap-classes"]) },
      { id: "health-service", icon: "file", title: "Add care or volunteer work", desc: "Hospital, clinic, nursing home, camp or tutoring volunteering all count. Add it to your resume.", to: "/resume-maker", xp: 20, check: (c) => resumeMatches(c, /volunt|hospital|clinic|care|health|emt|cpr|nurs|medic|patient|first aid/i) },
      { id: "health-shadow", icon: "send", title: "Line up a shadowing day", desc: "Ask a doctor, nurse, therapist or pharmacist if you can shadow them for a day. Mark it once it's scheduled.", to: "/opportunities", xp: 40, manual: true, check: (c) => manual(c, "health-shadow") },
      { id: "health-cert", icon: "check-circle", title: "Get CPR or First Aid certified", desc: "A one-day Red Cross or AHA course. Mark it when you have the card.", to: null, xp: 30, manual: true, check: (c) => manual(c, "health-cert") },
      { id: "health-fund", icon: "bookmark", title: "Save a health scholarship", desc: "Save a scholarship for future doctors, nurses or health workers.", to: "/scholarships", xp: 20, check: (c) => savedMatches(c, /health|medic|nurs|science|hospital/i) },
    ],
  },
  {
    id: "business",
    name: "Business & entrepreneurship",
    short: "Business",
    blurb: "Starting things, leading teams, money and markets.",
    quests: [
      { id: "biz-plan", icon: "map", title: "Map your four years", desc: "Leave room for economics, statistics and a business elective.", to: "/schedule", xp: 15, check: (c) => Boolean(c.journey.visited["/schedule"]) },
      { id: "biz-lead", icon: "file", title: "Add a leadership or work role", desc: "A job, an officer role, a team you organized. Add it with what changed because of you.", to: "/resume-maker", xp: 20, check: (c) => resumeMatches(c, /lead|president|founder|treasurer|captain|manager|job|work|sales|business|intern/i) },
      { id: "biz-club", icon: "trophy", title: "Join DECA or FBLA, or start something", desc: "Join a business competition club, or start a small business or fundraiser. Mark it once you're in.", to: "/opportunities", xp: 30, manual: true, check: (c) => manual(c, "biz-club") },
      { id: "biz-numbers", icon: "trend", title: "Learn the numbers", desc: "Read the AP guide for Economics and Statistics and decide when they fit.", to: "/ap-classes", xp: 15, check: (c) => Boolean(c.journey.visited["/ap-classes"]) },
      { id: "biz-fund", icon: "bookmark", title: "Save a business or leadership scholarship", desc: "Save one that rewards leadership, entrepreneurship or service.", to: "/scholarships", xp: 20, check: (c) => savedMatches(c, /business|entrepren|leader|financ|econom/i) },
    ],
  },
  {
    id: "arts",
    name: "Arts & design",
    short: "Arts",
    blurb: "Visual art, music, film, theater, writing and design.",
    quests: [
      { id: "arts-plan", icon: "map", title: "Make room for your art", desc: "Plan four years so you keep an art, music or design class every year.", to: "/schedule", xp: 15, check: (c) => Boolean(c.journey.visited["/schedule"]) },
      { id: "arts-project", icon: "file", title: "Add a creative project", desc: "A show, gallery, film, album, design job or publication. Add it to your resume.", to: "/resume-maker", xp: 20, check: (c) => resumeMatches(c, /art|design|music|film|theat|photo|portfolio|paint|draw|band|choir|dance|writ|publish/i) },
      { id: "arts-portfolio", icon: "layers", title: "Start a portfolio", desc: "Collect your 10 best pieces in one place (a folder, a site, a reel). Mark it when it exists.", to: null, xp: 40, manual: true, check: (c) => manual(c, "arts-portfolio") },
      { id: "arts-enter", icon: "trophy", title: "Enter a show or contest", desc: "Scholastic Art & Writing, a film festival, a juried show. Mark it once you've submitted.", to: "/opportunities", xp: 30, manual: true, check: (c) => manual(c, "arts-enter") },
      { id: "arts-fund", icon: "bookmark", title: "Save an arts scholarship", desc: "Save one that rewards creative work.", to: "/scholarships", xp: 20, check: (c) => savedMatches(c, /art|creativ|design|music|writ|film/i) },
    ],
  },
  {
    id: "humanities",
    name: "Humanities, law & policy",
    short: "Humanities",
    blurb: "History, writing, languages, government and law.",
    quests: [
      { id: "hum-plan", icon: "map", title: "Plan your reading and writing ladder", desc: "Map English, history and language courses, plus the APs that build on them.", to: "/ap-classes", xp: 15, check: (c) => Boolean(c.journey.visited["/ap-classes"]) },
      { id: "hum-activity", icon: "file", title: "Add debate, MUN or writing", desc: "Debate, Model UN, mock trial, the school paper or a blog. Add it to your resume.", to: "/resume-maker", xp: 20, check: (c) => resumeMatches(c, /debate|model un|\bmun\b|mock trial|writ|journal|newspaper|speech|history|law|govern|civic|editor/i) },
      { id: "hum-publish", icon: "pen", title: "Write for an audience", desc: "Publish something: the school paper, a local outlet, an essay contest. Mark it when it's out.", to: null, xp: 40, manual: true, check: (c) => manual(c, "hum-publish") },
      { id: "hum-civic", icon: "message", title: "Go to a civic meeting", desc: "A school board, city council or court session. Mark it after you've been.", to: null, xp: 30, manual: true, check: (c) => manual(c, "hum-civic") },
      { id: "hum-fund", icon: "bookmark", title: "Save a humanities scholarship", desc: "Save one for writers, historians, future lawyers or civic leaders.", to: "/scholarships", xp: 20, check: (c) => savedMatches(c, /writ|essay|history|civic|leader|law|govern|constitution/i) },
    ],
  },
  {
    id: "exploring",
    name: "Still exploring",
    short: "Exploring",
    blurb: "Not sure yet. Try a few directions first.",
    quests: [
      { id: "exp-guides", icon: "compass", title: "Try three guides", desc: "Open any three of North's guides and see what pulls you in.", to: "/courses", xp: 15, check: (c) => Object.keys(c.journey.visited).length >= 3 },
      { id: "exp-ask", icon: "message", title: "Ask North what fits you", desc: "Tell Ask North what you like doing and ask which paths match it.", to: "/ask", xp: 15, check: (c) => c.journey.asked > 0 },
      { id: "exp-try", icon: "file", title: "Try one new activity", desc: "Join one club or project you haven't tried before and add it to your resume.", to: "/resume-maker", xp: 20, check: (c) => c.resumeEntries.length >= 1 },
      { id: "exp-talk", icon: "send", title: "Talk to someone in a field", desc: "Ask a relative, teacher or neighbor about their job for 15 minutes. Mark it after.", to: null, xp: 30, manual: true, check: (c) => manual(c, "exp-talk") },
      { id: "exp-fund", icon: "bookmark", title: "Save any scholarship", desc: "Save one scholarship you could apply to someday.", to: "/scholarships", xp: 15, check: (c) => c.tracked.length >= 1 },
    ],
  },
];

// ---------- Seasonal events: the school year, as live events ----------
const SEASONS = [
  {
    id: "summer",
    name: "Summer Build",
    start: [6, 1],
    end: [8, 14],
    blurb: "Summer is when projects, jobs and research happen. Build something you can point to.",
    quests: [
      { id: "summer-resume", icon: "file", title: "Add a summer project or job", desc: "Update your resume with something you're doing this summer.", to: "/resume-maker", check: (c, s) => since(c.updated[KEYS.resume], s.start) },
      { id: "summer-email", icon: "mail", title: "Send a cold email", desc: "Email one professor, mentor or organization this summer. Mark it once it's sent.", to: "/opportunities", manual: true, check: (c, s) => since(c.journey.manual["summer-email"], s.start) },
      { id: "summer-focus", icon: "star", title: "Focus 300 minutes", desc: "Log 300 minutes of focus in Compass before the event ends.", to: "/compass", check: (c, s) => c.focusMinutesSince(s.start) >= 300, progress: (c, s) => [c.focusMinutesSince(s.start), 300] },
    ],
  },
  {
    id: "fresh-start",
    name: "Fresh Start",
    start: [8, 15],
    end: [9, 30],
    blurb: "New year, new grade. Set North up for it before classes get busy.",
    quests: [
      { id: "fresh-profile", icon: "north", title: "Update your profile", desc: "Change your grade and anything else that's new this year.", to: "/me#profile", check: (c, s) => since(c.updated[KEYS.profile], s.start) },
      { id: "fresh-goals", icon: "target", title: "Set this year's goals", desc: "Add or update at least one goal for the year.", to: "/goals", check: (c, s) => since(c.updated[KEYS.goals], s.start) },
      { id: "fresh-plan", icon: "map", title: "Check your four-year plan", desc: "Open the planning guide and make sure this year's classes still fit.", to: "/schedule", check: (c, s) => visitedSince(c, "/schedule", s.start) },
    ],
  },
  {
    id: "scholarship-season",
    name: "Scholarship Season",
    start: [10, 1],
    end: [1, 31],
    blurb: "Most big deadlines fall between October and January. Find the money while it's open.",
    quests: [
      { id: "ss-save", icon: "bookmark", title: "Save 5 scholarships", desc: "Save or update five scholarships during the season.", to: "/scholarships", check: (c, s) => c.tracked.filter((t) => t.updatedAt && t.updatedAt >= s.start).length >= 5, progress: (c, s) => [c.tracked.filter((t) => t.updatedAt && t.updatedAt >= s.start).length, 5] },
      { id: "ss-apply", icon: "send", title: "Start an application", desc: "Move one scholarship to Applying.", to: "/scholarships", check: (c, s) => c.tracked.some((t) => ["applying", "submitted", "won"].includes(t.status) && t.updatedAt >= s.start) },
      { id: "ss-submit", icon: "inbox", title: "Submit one", desc: "Finish and submit an application, then mark it Submitted.", to: "/scholarships", check: (c, s) => c.tracked.some((t) => ["submitted", "won"].includes(t.status) && t.updatedAt >= s.start) },
    ],
  },
  {
    id: "registration",
    name: "Course Registration",
    start: [2, 1],
    end: [3, 31],
    blurb: "Next year's classes get picked now. Choose them on purpose.",
    quests: [
      { id: "reg-plan", icon: "map", title: "Plan next year's classes", desc: "Open the planning guide and draft next year.", to: "/schedule", check: (c, s) => visitedSince(c, "/schedule", s.start) },
      { id: "reg-aps", icon: "book", title: "Scout next year's APs", desc: "Read the AP guide before you register.", to: "/ap-classes", check: (c, s) => visitedSince(c, "/ap-classes", s.start) },
      { id: "reg-ask", icon: "message", title: "Ask North about your schedule", desc: "Ask whether your draft schedule fits your path.", to: "/ask", check: (c, s) => since(c.journey.lastAskedAt, s.start) },
    ],
  },
  {
    id: "ap-sprint",
    name: "AP & Test Sprint",
    start: [4, 1],
    end: [5, 31],
    blurb: "AP exams and spring SAT and ACT dates. Steady focus beats cramming.",
    quests: [
      { id: "ap-focus", icon: "star", title: "Focus 120 minutes", desc: "Log 120 minutes of focus in Compass during the sprint.", to: "/compass", check: (c, s) => c.focusMinutesSince(s.start) >= 120, progress: (c, s) => [c.focusMinutesSince(s.start), 120] },
      { id: "ap-plan", icon: "flask", title: "Make a test plan", desc: "Read the test prep guide and pick your review method.", to: "/test-prep", check: (c, s) => visitedSince(c, "/test-prep", s.start) },
      { id: "ap-grades", icon: "trend", title: "Update your grades", desc: "Log this semester's grades in the GPA calculator.", to: "/gpa", check: (c, s) => since(c.updated[KEYS.gpa], s.start) },
    ],
  },
];

const dateAt = (year, [m, d], endOfDay = false) => new Date(year, m - 1, d, endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0);

/** The live event for a date, with its concrete start and end (a season can span New Year). */
export function activeSeason(now = new Date()) {
  const year = now.getFullYear();
  for (const season of SEASONS) {
    for (const startYear of [year, year - 1]) {
      const start = dateAt(startYear, season.start);
      const endYear = season.end[0] < season.start[0] ? startYear + 1 : startYear;
      const end = dateAt(endYear, season.end, true);
      if (now >= start && now <= end) return { ...season, start, end, key: `${season.id}-${startYear}`, year: startYear };
    }
  }
  return null;
}

// ---------- The map ----------
const LIFTOFF = {
  id: "liftoff",
  title: "Liftoff",
  subtitle: "Set up your North",
  quests: [
    { id: "name", icon: "north", title: "Name your North", desc: "Add your name and grade so North can tailor everything to you.", to: "/me#profile", xp: 10, check: (c) => Boolean(c.profile.name?.trim() && c.profile.grade) },
    { id: "coordinates", icon: "pin", title: "Set your coordinates", desc: "Add your school, state and graduation year.", to: "/me#profile", xp: 10, check: (c) => Boolean(c.profile.school?.trim() && c.profile.state && c.profile.gradYear) },
    { id: "path", icon: "compass", title: "Choose your path", desc: "Pick the direction you're leaning. Your map adds quests for it, and you can switch anytime.", to: null, action: "path", xp: 15, check: (c) => Boolean(c.path) },
    { id: "grades", icon: "trend", title: "Log your grades", desc: "Enter at least one class in the GPA calculator.", to: "/gpa", xp: 15, check: (c) => c.courses > 0 },
    { id: "first-goal", icon: "target", title: "Set your first goal", desc: "Write down one thing you're working toward this year.", to: "/goals", xp: 15, check: (c) => c.goals.length > 0 },
  ],
};

const CORE_UNITS = [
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
      { id: "save-three", icon: "bookmark", title: "Research three scholarships", desc: "Save three scholarships that fit you.", to: "/scholarships", xp: 20, check: (c) => c.tracked.length >= 3 },
      { id: "ask", icon: "message", title: "Ask North", desc: "Ask the AI advisor a question about your plans.", to: "/ask", xp: 15, check: (c) => c.journey.asked > 0 },
      { id: "applying", icon: "send", title: "Start an application", desc: "Move a saved scholarship to Applying.", to: "/scholarships", xp: 30, check: (c) => c.tracked.some((t) => ["applying", "submitted", "won"].includes(t.status)) },
      { id: "submitted", icon: "inbox", title: "Hit submit", desc: "Submit a scholarship application and mark it Submitted.", to: "/scholarships", xp: 50, check: (c) => c.tracked.some((t) => ["submitted", "won"].includes(t.status)) },
    ],
  },
  {
    id: "explore",
    title: "Explore",
    subtitle: "Plan ahead and get involved",
    quests: [
      { id: "test-plan", icon: "flask", title: "Make a test plan", desc: "Read the ACT, PSAT and SAT strategy guide.", to: "/test-prep", xp: 15, check: (c) => Boolean(c.journey.visited["/test-prep"]) },
      { id: "opportunities", icon: "bulb", title: "Find an opportunity", desc: "Explore internships, research, competitions and summer ideas.", to: "/opportunities", xp: 15, check: (c) => Boolean(c.journey.visited["/opportunities"]) },
      { id: "cold-email", icon: "mail", title: "Send a cold email", desc: "Use North's template to email a professor, mentor or organization. Mark it once it's sent.", to: "/opportunities", xp: 50, manual: true, check: (c) => manual(c, "cold-email") },
      { id: "squad", icon: "users", title: "Join a study squad", desc: "Focus alongside friends in Compass. Create a squad or join one with a code.", to: "/compass#squad", xp: 30, check: (c) => Boolean(c.squad?.code) },
      { id: "constellation", icon: "constellation", title: "Form a constellation", desc: "Light enough focus stars to complete your first constellation.", to: "/compass", xp: 40, check: (c) => c.constellationsDone >= 1 },
    ],
  },
];

const ORBIT = {
  id: "orbit",
  title: "Stay in orbit",
  subtitle: "Check-ins that re-open on a schedule",
  recurring: true,
  quests: [
    { id: "reminder", icon: "bell", title: "Set a weekly reminder", desc: "Add a weekly North check-in to your calendar so you keep coming back.", to: null, xp: 20, manual: true, action: "calendar", check: (c) => manual(c, "reminder") },
    { id: "goals-weekly", icon: "target", title: "Weekly goal review", desc: "Update or check off a goal. Re-opens every 7 days.", to: "/goals", xp: 10, every: 7, key: KEYS.goals },
    { id: "scholarships-sweep", icon: "dollar", title: "Scholarship sweep", desc: "Save, update or apply to a scholarship. Re-opens every 14 days.", to: "/scholarships", xp: 15, every: 14, key: KEYS.scholarships },
    { id: "resume-refresh", icon: "file", title: "Resume refresh", desc: "Add something new you've done. Re-opens every 30 days.", to: "/resume-maker", xp: 20, every: 30, key: KEYS.resume },
    { id: "grades-checkin", icon: "trend", title: "Grades check-in", desc: "Update your GPA with new grades. Re-opens every 90 days.", to: "/gpa", xp: 20, every: 90, key: KEYS.gpa },
  ],
};

/** The units on this student's map, in order. */
export function unitsFor(pathId) {
  const path = PATHS.find((p) => p.id === pathId);
  const pathUnit = path
    ? { id: `path-${path.id}`, title: `Your path: ${path.short}`, subtitle: path.blurb, path: path.id, quests: path.quests }
    : null;
  return [LIFTOFF, ...(pathUnit ? [pathUnit] : []), ...CORE_UNITS, ORBIT];
}

// Kept for the landing page, which previews the first quests.
export const UNITS = unitsFor(null);

// ---------- Unlocks: finishing quests opens real tools ----------
export const UNLOCKS = [
  { id: "matches", icon: "search", title: "Your scholarship matches", desc: "Scholarships you can apply to, picked for your grade, state and path.", requires: ["name"] },
  { id: "resume-review", icon: "sparkles", title: "AI resume review", desc: "Ask North reads your resume and names the three changes that would help most.", requires: ["resume-three"] },
  { id: "deadlines", icon: "bell", title: "Deadline calendar", desc: "Every saved scholarship's deadline month, added to your calendar.", requires: ["save-three"] },
  { id: "squads", icon: "users", title: "Study squads", desc: "Focus alongside friends in Compass, with a shared weekly goal.", requires: ["first-star"] },
];

export const RANKS = [
  { min: 0, name: "Stargazer" },
  { min: 100, name: "Navigator" },
  { min: 250, name: "Pathfinder" },
  { min: 450, name: "Voyager" },
  { min: 700, name: "North Star" },
];

export const SEASON_XP = 60;
export const defaultJourney = { manual: {}, asked: 0, lastAskedAt: null, path: null, freezesUsed: [] };

// ---------- Weekly streak ----------
/** Monday of the week containing `date`, as YYYY-MM-DD (local time). */
export function weekKey(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const offset = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - offset);
  return todayKey(d);
}

const addWeeks = (key, n) => {
  const [y, m, d] = key.split("-").map(Number);
  return todayKey(new Date(y, m - 1, d + n * 7));
};

/**
 * Weekly streak: a week counts when the student was active on WEEKLY_GOAL or
 * more days, or a freeze covered it. The current week counts once it's met
 * and doesn't break the streak while it's still in progress.
 */
export function computeWeekly(days, freezesUsed = [], now = new Date()) {
  const perWeek = new Map();
  (Array.isArray(days) ? days : []).forEach((day) => {
    const [y, m, d] = day.split("-").map(Number);
    const key = weekKey(new Date(y, m - 1, d));
    perWeek.set(key, (perWeek.get(key) || 0) + 1);
  });
  const frozen = new Set(freezesUsed);
  const thisWeek = weekKey(now);
  const thisWeekDays = perWeek.get(thisWeek) || 0;
  const met = (key) => (perWeek.get(key) || 0) >= WEEKLY_GOAL || frozen.has(key);

  let streak = 0;
  let cursor = addWeeks(thisWeek, -1);
  while (met(cursor)) {
    streak += 1;
    cursor = addWeeks(cursor, -1);
  }
  if (met(thisWeek)) streak += 1;

  const history = Array.from({ length: 8 }, (_, i) => {
    const key = addWeeks(thisWeek, i - 7);
    return { key, days: perWeek.get(key) || 0, met: met(key), frozen: frozen.has(key), current: key === thisWeek };
  });

  return { weekStreak: streak, thisWeekDays, thisWeekMet: met(thisWeek), thisWeek, history, met };
}

// ---------- The whole journey ----------
/** Pure: turns everything North has saved into the map, events, unlocks, streak and XP. */
export function computeJourney(ctx, now = new Date()) {
  const c = {
    ...ctx,
    journey: { ...defaultJourney, visited: {}, celebrated: {}, ...ctx.journey, manual: ctx.journey?.manual || {} },
    focusMinutesSince: (start) =>
      (ctx.focusLog || []).filter((f) => new Date(f.at) >= start).reduce((sum, f) => sum + (Number(f.minutes) || 0), 0),
  };
  c.journey.visited = ctx.journey?.visited || {};
  c.journey.celebrated = ctx.journey?.celebrated || {};
  const celebrated = Object.keys(c.journey.celebrated);

  const units = unitsFor(c.path).map((unit) => {
    const quests = unit.quests.map((quest) => {
      if (quest.every) {
        const last = c.updated?.[quest.key] ? new Date(c.updated[quest.key]) : null;
        const age = last ? (now - last) / DAY : Infinity;
        const done = age < quest.every;
        return {
          ...quest,
          done,
          celebrationKey: done ? `${quest.id}@${todayKey(last)}` : null,
          lastAt: last,
          dueIn: done ? Math.ceil(quest.every - age) : 0,
          overdueBy: last && !done ? Math.floor(age - quest.every) : null,
        };
      }
      const done = Boolean(quest.check(c));
      return { ...quest, done, celebrationKey: done ? quest.id : null };
    });
    const doneCount = quests.filter((q) => q.done).length;
    return { ...unit, quests, doneCount, complete: doneCount === quests.length };
  });

  // Seasonal event
  const season = activeSeason(now);
  let event = null;
  if (season) {
    const quests = season.quests.map((q) => {
      const done = Boolean(q.check(c, season));
      return { ...q, xp: 0, done, progress: q.progress ? q.progress(c, season) : null, celebrationKey: done ? `${q.id}@${season.key}` : null };
    });
    const doneCount = quests.filter((q) => q.done).length;
    const complete = doneCount === quests.length;
    event = {
      ...season,
      quests,
      doneCount,
      complete,
      daysLeft: Math.max(0, Math.ceil((season.end - now) / DAY)),
      celebrationKey: complete ? `event:${season.key}` : null,
    };
  }
  const eventsFinished = celebrated.filter((k) => k.startsWith("event:")).length + (event?.complete && !c.journey.celebrated[event.celebrationKey] ? 1 : 0);

  // XP never goes down: milestones, every check-in refresh ever completed, finished events.
  const xp =
    units.reduce(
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
    ) +
    eventsFinished * SEASON_XP;
  const rankIndex = RANKS.reduce((best, rank, i) => (xp >= rank.min ? i : best), 0);
  const rank = RANKS[rankIndex];
  const nextRank = RANKS[rankIndex + 1] || null;

  // Where you are on the map
  const milestoneUnits = units.filter((u) => !u.recurring);
  const current = milestoneUnits.flatMap((u) => u.quests).find((q) => !q.done) || null;
  const currentUnitIndex = current ? units.findIndex((u) => u.quests.some((q) => q.id === current.id)) : units.length - 1;
  const dueCheckin = units
    .filter((u) => u.recurring)
    .flatMap((u) => u.quests)
    .filter((q) => !q.done && !q.manual)
    .sort((a, b) => (b.overdueBy ?? 999) - (a.overdueBy ?? 999))[0];
  const today = current || event?.quests.find((q) => !q.done) || dueCheckin || null;
  const totalMilestones = milestoneUnits.reduce((n, u) => n + u.quests.length, 0);
  const doneMilestones = milestoneUnits.reduce((n, u) => n + u.doneCount, 0);

  // Unlocks
  const doneIds = new Set(units.flatMap((u) => u.quests).filter((q) => q.done).map((q) => q.id));
  const questTitle = (id) => units.flatMap((u) => u.quests).find((q) => q.id === id)?.title || id;
  const unlocks = UNLOCKS.map((u) => {
    const missing = u.requires.filter((id) => !doneIds.has(id));
    return { ...u, unlocked: missing.length === 0, missing: missing.map(questTitle), celebrationKey: missing.length === 0 ? `unlock:${u.id}` : null };
  });

  // Weekly streak with freezes earned from finished units and events
  const weekly = computeWeekly(c.days, c.journey.freezesUsed, now);
  const freezesEarned = milestoneUnits.filter((u) => u.complete).length + eventsFinished;
  const freezes = Math.max(0, Math.min(MAX_FREEZES, freezesEarned - (c.journey.freezesUsed || []).length));

  return {
    units,
    event,
    unlocks,
    xp,
    rank,
    nextRank,
    rankProgress: nextRank ? (xp - rank.min) / (nextRank.min - rank.min) : 1,
    current,
    currentUnitIndex,
    today,
    totalMilestones,
    doneMilestones,
    path: PATHS.find((p) => p.id === c.path) || null,
    freezes,
    ...weekly,
  };
}

/**
 * Which past week, if any, a freeze should cover now: last week was missed,
 * the week before it was kept (so there's a streak worth saving), and a
 * freeze is available.
 */
export function weekToFreeze(state) {
  const last = state.history[state.history.length - 2];
  const before = state.history[state.history.length - 3];
  if (!last || last.met || !before?.met || state.freezes < 1) return null;
  return last.key;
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
  const [focusLog] = usePersistentState(KEYS.focusLog, []);
  const [squad] = usePersistentState(KEYS.squad, null);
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
        path: journey.path,
        courses: countCourses(gpaState),
        resumeEntries: resumeEntriesOf(resume),
        goals: Array.isArray(goals) ? goals : [],
        tracked: trackedOf(tracked),
        starsLit: constellations.reduce((n, c) => n + c.starsLit, 0),
        constellationsDone: constellations.filter((c) => c.starsLit >= c.stars.length).length,
        updated: updated || {},
        days,
        focusLog: Array.isArray(focusLog) ? focusLog : [],
        squad,
        journey,
      }),
    [profile, gpaState, resume, goals, tracked, constellations, updated, days, focusLog, squad, journey]
  );

  const update = (fn) => setJourney((current) => fn({ ...defaultJourney, ...(current || {}) }));

  const markManual = (id, done = true) =>
    update((base) => {
      const next = { ...base.manual };
      if (done) next[id] = new Date().toISOString();
      else delete next[id];
      return { ...base, manual: next };
    });

  const choosePath = (pathId) => update((base) => ({ ...base, path: pathId }));

  const useFreeze = (week) =>
    update((base) => ({ ...base, freezesUsed: [...new Set([...(base.freezesUsed || []), week])] }));

  const markCelebrated = (ids) =>
    setCelebrated((current) => ({ ...(current || {}), ...Object.fromEntries(ids.map((id) => [id, true])) }));

  return { ...state, days: Array.isArray(days) ? days : [], journey, markManual, choosePath, useFreeze, markCelebrated };
}

/** Records the latest visit to a guide page (for path and event quests). One write per page per day. */
export function useTrackVisit(pathname) {
  const [visited, setVisited] = usePersistentState(KEYS.visited, {});
  const tracked = ["/schedule", "/ap-classes", "/test-prep", "/opportunities", "/courses", "/scholarships"];
  const last = visited?.[pathname];
  const fresh = last && todayKey(new Date(last)) === todayKey();
  useEffect(() => {
    if (!tracked.includes(pathname) || fresh) return;
    setVisited((current) => ({ ...(current || {}), [pathname]: new Date().toISOString() }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, fresh]);
}

/** Called when a focus session ends: feeds event quests and study squads. */
export function focusLogEntry(minutes, planet) {
  return { at: new Date().toISOString(), minutes: Math.max(0, Math.round(minutes)), planet: planet || null };
}

/** A weekly calendar event (.ics) that links back to North: a reminder that needs no server. */
export function weeklyReminderIcs(origin, now = new Date()) {
  const start = new Date(now);
  start.setDate(start.getDate() + ((7 - start.getDay()) % 7 || 7)); // next Sunday
  start.setHours(17, 0, 0, 0);
  const end = new Date(start.getTime() + 20 * 60 * 1000);
  const url = `${origin}/me`;
  return icsFile([
    [
      "BEGIN:VEVENT",
      `UID:north-weekly-${now.getTime()}@north`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART:${localStamp(start)}`,
      `DTEND:${localStamp(end)}`,
      "RRULE:FREQ=WEEKLY",
      "SUMMARY:North check-in",
      `DESCRIPTION:Show up 3 days this week to keep your streak. ${url}`,
      `URL:${url}`,
      "BEGIN:VALARM",
      "TRIGGER:-PT0M",
      "ACTION:DISPLAY",
      "DESCRIPTION:North check-in",
      "END:VALARM",
      "END:VEVENT",
    ],
  ]);
}

/** All-day reminders on the 1st of each saved scholarship's usual deadline month. */
export function deadlineCalendarIcs(trackedIds, origin, now = new Date()) {
  const events = trackedIds
    .map((id) => scholarships.find((s) => s.id === id))
    .filter((s) => s && s.month)
    .map((s) => {
      const year = s.month - 1 >= now.getMonth() ? now.getFullYear() : now.getFullYear() + 1;
      const day = `${year}${String(s.month).padStart(2, "0")}01`;
      return [
        "BEGIN:VEVENT",
        `UID:north-deadline-${s.id}-${year}@north`,
        `DTSTAMP:${stamp(now)}`,
        `DTSTART;VALUE=DATE:${day}`,
        `SUMMARY:Deadline month: ${s.name}`,
        `DESCRIPTION:Usual deadline: ${s.deadline}. Confirm the exact date on the official site: ${s.url}`,
        `URL:${s.url}`,
        "END:VEVENT",
      ];
    });
  return icsFile(events);
}

const stamp = (d) => `${d.toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`;
const localStamp = (d) =>
  `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}T${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}00`;
const icsFile = (events) => ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//North//Journey//EN", ...events.flat(), "END:VCALENDAR"].join("\r\n");
