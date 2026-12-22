import { recordActivity } from "./storage";

const STORAGE_KEY = "north-constellation-progress";

export const constellationCatalog = [
  {
    id: "little-dipper",
    name: "Little Dipper",
    description: "Small steps become a steady direction.",
    stars: [
      { x: 25, y: 30 }, { x: 42, y: 22 }, { x: 58, y: 34 },
      { x: 70, y: 48 }, { x: 56, y: 62 }, { x: 38, y: 68 },
    ],
    connections: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]],
  },
  {
    id: "north-star",
    name: "North Star",
    description: "Keep returning to what matters most.",
    stars: [
      { x: 50, y: 16 }, { x: 50, y: 39 }, { x: 30, y: 55 },
      { x: 70, y: 55 }, { x: 50, y: 84 },
    ],
    connections: [[0, 1], [1, 2], [1, 3], [1, 4]],
  },
  {
    id: "wayfinder",
    name: "Wayfinder",
    description: "Your focus makes a path through the unknown.",
    stars: [
      { x: 22, y: 70 }, { x: 34, y: 42 }, { x: 50, y: 24 },
      { x: 66, y: 42 }, { x: 80, y: 70 }, { x: 50, y: 64 },
    ],
    connections: [[0, 1], [1, 2], [2, 3], [3, 4], [1, 5], [3, 5]],
  },
  {
    id: "cassiopeia",
    name: "Cassiopeia",
    description: "Five bright stars in a W. Easy to find, easy to come back to.",
    stars: [
      { x: 12, y: 40 }, { x: 31, y: 64 }, { x: 50, y: 44 },
      { x: 69, y: 62 }, { x: 88, y: 34 },
    ],
    connections: [[0, 1], [1, 2], [2, 3], [3, 4]],
  },
  {
    id: "lyra",
    name: "Lyra",
    description: "A small harp around Vega. Short sessions still make music.",
    stars: [
      { x: 50, y: 16 }, { x: 40, y: 38 }, { x: 60, y: 38 },
      { x: 36, y: 72 }, { x: 64, y: 72 },
    ],
    connections: [[0, 1], [0, 2], [1, 2], [1, 3], [2, 4], [3, 4]],
  },
  {
    id: "cygnus",
    name: "Cygnus",
    description: "The swan flies along the Milky Way. Spread your wings.",
    stars: [
      { x: 50, y: 14 }, { x: 50, y: 34 }, { x: 50, y: 52 },
      { x: 50, y: 86 }, { x: 18, y: 44 }, { x: 34, y: 48 },
      { x: 66, y: 48 }, { x: 82, y: 44 },
    ],
    connections: [[0, 1], [1, 2], [2, 3], [4, 5], [5, 2], [2, 6], [6, 7]],
  },
  {
    id: "big-dipper",
    name: "Big Dipper",
    description: "Its two end stars point the way to the North Star.",
    stars: [
      { x: 10, y: 30 }, { x: 25, y: 36 }, { x: 40, y: 42 },
      { x: 54, y: 50 }, { x: 58, y: 74 }, { x: 84, y: 78 },
      { x: 88, y: 54 },
    ],
    connections: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]],
  },
  {
    id: "orion",
    name: "Orion",
    description: "The hunter with the three-star belt. Big goals, one step at a time.",
    stars: [
      { x: 30, y: 16 }, { x: 70, y: 22 }, { x: 40, y: 50 },
      { x: 50, y: 48 }, { x: 60, y: 46 }, { x: 28, y: 84 },
      { x: 74, y: 80 }, { x: 50, y: 8 },
    ],
    connections: [[7, 0], [7, 1], [0, 2], [1, 4], [2, 3], [3, 4], [2, 5], [4, 6]],
  },
  {
    id: "leo",
    name: "Leo",
    description: "The lion, with a sickle for a mane. Courage for hard subjects.",
    stars: [
      { x: 30, y: 18 }, { x: 20, y: 30 }, { x: 24, y: 46 },
      { x: 36, y: 56 }, { x: 40, y: 34 }, { x: 70, y: 52 },
      { x: 88, y: 66 }, { x: 70, y: 70 }, { x: 40, y: 70 },
    ],
    connections: [[0, 1], [1, 2], [2, 3], [0, 4], [4, 3], [3, 5], [5, 6], [6, 7], [7, 8], [8, 3]],
  },
  {
    id: "scorpius",
    name: "Scorpius",
    description: "A long curving tail ending in a sting. Finish strong.",
    stars: [
      { x: 14, y: 18 }, { x: 22, y: 30 }, { x: 16, y: 42 },
      { x: 32, y: 40 }, { x: 44, y: 50 }, { x: 52, y: 64 },
      { x: 60, y: 78 }, { x: 74, y: 84 }, { x: 86, y: 74 },
      { x: 82, y: 62 },
    ],
    connections: [[0, 1], [2, 1], [1, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9]],
  },
  {
    id: "gemini",
    name: "Gemini",
    description: "Twin stars side by side. Better with a study buddy.",
    stars: [
      { x: 34, y: 14 }, { x: 64, y: 14 }, { x: 32, y: 40 },
      { x: 62, y: 42 }, { x: 28, y: 66 }, { x: 60, y: 68 },
      { x: 22, y: 88 }, { x: 54, y: 90 }, { x: 80, y: 74 },
    ],
    connections: [[0, 1], [0, 2], [2, 4], [4, 6], [1, 3], [3, 5], [5, 7], [5, 8]],
  },
  {
    id: "crux",
    name: "Southern Cross",
    description: "Sailors steered by it. Your own compass in the south.",
    stars: [
      { x: 50, y: 12 }, { x: 50, y: 88 }, { x: 24, y: 46 },
      { x: 74, y: 52 }, { x: 62, y: 66 },
    ],
    connections: [[0, 1], [2, 3]],
  },
  {
    id: "pegasus",
    name: "Pegasus",
    description: "The great square of the winged horse. Room to grow.",
    stars: [
      { x: 30, y: 30 }, { x: 64, y: 30 }, { x: 64, y: 62 },
      { x: 30, y: 62 }, { x: 80, y: 74 }, { x: 90, y: 88 },
      { x: 84, y: 18 }, { x: 94, y: 8 },
    ],
    connections: [[0, 1], [1, 2], [2, 3], [3, 0], [2, 4], [4, 5], [1, 6], [6, 7]],
  },
  {
    id: "draco",
    name: "Draco",
    description: "A dragon winding between the Dippers. The long game pays off.",
    stars: [
      { x: 14, y: 22 }, { x: 26, y: 14 }, { x: 30, y: 28 },
      { x: 18, y: 32 }, { x: 40, y: 44 }, { x: 56, y: 38 },
      { x: 66, y: 52 }, { x: 58, y: 70 }, { x: 74, y: 80 },
      { x: 90, y: 72 },
    ],
    connections: [[0, 1], [1, 2], [2, 3], [3, 0], [2, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9]],
  },
];

function readProgress() {
  try {
    return JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

export function getConstellationProgress() {
  const saved = readProgress();
  return constellationCatalog.map((constellation) => ({
    ...constellation,
    starsLit: Math.min(
      constellation.stars.length,
      Math.max(0, Number(saved[constellation.id]) || 0)
    ),
  }));
}

export function awardConstellationStars(starsEarned) {
  const progress = readProgress();
  let remaining = Math.max(0, Math.floor(starsEarned));
  const newlyUnlocked = [];

  for (const constellation of constellationCatalog) {
    const current = Math.min(
      constellation.stars.length,
      Math.max(0, Number(progress[constellation.id]) || 0)
    );
    const next = Math.min(constellation.stars.length, current + remaining);
    progress[constellation.id] = next;
    remaining -= next - current;

    if (current < constellation.stars.length && next === constellation.stars.length) {
      newlyUnlocked.push(constellation);
    }
    if (remaining === 0) break;
  }

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  recordActivity(STORAGE_KEY);
  window.dispatchEvent(new Event("north-constellations-updated"));
  return { newlyUnlocked };
}
