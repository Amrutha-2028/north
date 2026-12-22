import { expect, test } from "@playwright/test";

/*
  My North journey and Compass study squads. Supabase is mocked: squad
  functions return canned data, so these run offline and change nothing.
*/

// Dates relative to the browser's own week (weeks start Monday).
const SEED_HELPERS = `
  window.__day = (offsetFromMonday, weeksAgo) => {
    const now = new Date();
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
    const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - weeksAgo * 7 + offsetFromMonday);
    return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  };
`;

test.beforeEach(async ({ page }) => {
  await page.route(/huggingface\.co|hf\.co/, (route) => route.abort());
  await page.addInitScript(() => localStorage.setItem("north:install-bar-dismissed", "1"));
});

test("a tiny first step pays off: name and grade earn stars and unlock matches", async ({ page }) => {
  await page.goto("/me");
  const journey = page.locator("#journey");
  await expect(journey.locator(".jp-today")).toContainText("Name your North");
  await expect(journey.locator(".jp-unlock").filter({ hasText: "Your scholarship matches" })).not.toHaveClass(/on/);

  await page.locator("#profile").getByLabel("Full name").fill("Sam Rivera");
  await page.locator("#profile").getByLabel("Grade").selectOption("11");

  const toast = page.locator(".jp-toast");
  await expect(toast).toContainText("+10 ★");
  await expect(toast).toContainText("Unlocked: Your scholarship matches");
  const matches = journey.locator(".jp-unlock").filter({ hasText: "Your scholarship matches" });
  await expect(matches).toHaveClass(/on/);
  await expect(matches.locator(".jp-matches li").first()).toBeVisible();
  await expect(matches.getByRole("link", { name: /See all \d+ matches/ })).toBeVisible();
  await expect(journey.locator(".jp-xp")).toContainText("10 ★");
  await expect(journey.getByRole("button", { name: /Name your North: complete/ })).toBeVisible();
});

test("choosing a path adds its own unit to the map", async ({ page }) => {
  await page.goto("/me");
  const journey = page.locator("#journey");
  await expect(journey.locator(".jp-path-title")).toHaveText("Choose your path");
  await journey.getByRole("button", { name: /Health & medicine/ }).click();
  await expect(journey.getByRole("button", { name: /Your path: Health/ })).toHaveAttribute("aria-expanded", "true");
  await expect(journey.getByRole("button", { name: /Line up a shadowing day: to do/ })).toBeVisible();
  await expect(journey.locator(".jp-path-current")).toContainText("Health & medicine");

  // Switch paths: the old unit is replaced, choices are kept.
  await journey.getByRole("button", { name: "Change" }).click();
  await journey.getByRole("button", { name: /Arts & design/ }).click();
  await expect(journey.getByRole("button", { name: /Your path: Arts/ })).toBeVisible();
  await expect(journey.getByRole("button", { name: /Your path: Health/ })).toHaveCount(0);
});

test("a live seasonal event is always running, with its own quests", async ({ page }) => {
  await page.goto("/me");
  const event = page.locator(".jp-event");
  await expect(event).toContainText("LIVE EVENT");
  await expect(event).toContainText(/\d+ days? left/);
  await expect(event.locator("li")).toHaveCount(3);
  await expect(event).toContainText("+60 ★ and a streak freeze");
});

test("the weekly streak counts weeks with 3 active days", async ({ page }) => {
  await page.addInitScript(SEED_HELPERS);
  await page.addInitScript(() => {
    if (localStorage.getItem("seeded")) return;
    const d = window.__day;
    // Two full weeks (3 days each), plus 1 day so far this week.
    localStorage.setItem("north:days", JSON.stringify([d(0, 2), d(2, 2), d(4, 2), d(1, 1), d(2, 1), d(3, 1)]));
    localStorage.setItem("seeded", "1");
  });
  await page.goto("/me");
  const journey = page.locator("#journey");
  await expect(journey.locator(".jp-streak strong")).toHaveText("2 weeks");
  await expect(journey.locator(".jp-week-goal")).toContainText(/of 3 days this week|This week counts/);
  await expect(page.locator(".nav-streak")).toContainText("2");
});

test("a missed week is covered by an earned freeze", async ({ page }) => {
  await page.addInitScript(SEED_HELPERS);
  await page.addInitScript(() => {
    if (localStorage.getItem("seeded")) return;
    const d = window.__day;
    // Finish Liftoff (earns one freeze)…
    localStorage.setItem("north:profile", JSON.stringify({ name: "Sam", grade: "11", school: "Lincoln", state: "TX", gradYear: "2028" }));
    localStorage.setItem("north:journey", JSON.stringify({ path: "stem", manual: {}, asked: 0, freezesUsed: [] }));
    localStorage.setItem("north-goals", JSON.stringify([{ id: "g", title: "Win", completed: false }]));
    localStorage.setItem("north:gpa", JSON.stringify({ years: { freshman: { standard: { A: 1, B: 0, C: 0, D: 0, F: 0 }, honors: { A: 0, B: 0, C: 0, D: 0, F: 0 }, ap: { A: 0, B: 0, C: 0, D: 0, F: 0 } } } }));
    // …kept the week before last, missed last week.
    localStorage.setItem("north:days", JSON.stringify([d(0, 2), d(1, 2), d(2, 2)]));
    localStorage.setItem("seeded", "1");
  });
  await page.goto("/me");
  const journey = page.locator("#journey");
  // The freeze covers last week, so the streak survives at 2 and the freeze is spent.
  await expect(journey.locator(".jp-streak strong")).toHaveText("2 weeks");
  await expect(journey.locator(".jp-freezes strong")).toHaveText("0");
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("north:journey")).freezesUsed.length);
  expect(stored).toBe(1);
});

test("the weekly reminder downloads a calendar file and checks itself off", async ({ page }) => {
  await page.goto("/me");
  const journey = page.locator("#journey");
  await journey.getByRole("button", { name: /Set a weekly reminder/ }).first().click();
  const download = page.waitForEvent("download");
  await journey.getByRole("button", { name: "Add to calendar" }).click();
  expect((await download).suggestedFilename()).toBe("north-weekly-check-in.ics");
  await expect(journey.locator(".jp-checkin").first()).toHaveClass(/done/);
});

test.describe("study squads", () => {
  const calls = [];
  test.beforeEach(async ({ page }) => {
    calls.length = 0;
    await page.route("**/rest/v1/rpc/**", async (route) => {
      const fn = new URL(route.request().url()).pathname.split("/").pop();
      const body = route.request().postDataJSON() || {};
      calls.push({ fn, body });
      if (fn === "create_squad") return route.fulfill({ json: [{ code: "K7M2QX", name: body.p_name, weekly_goal_minutes: 300 }] });
      if (fn === "get_squad") {
        if (body.p_code !== "K7M2QX") return route.fulfill({ json: [] });
        return route.fulfill({ json: [{ code: "K7M2QX", name: "AP Bio crew", weekly_goal_minutes: 300, week_minutes: 125, members: [{ member_id: "a", name: "Sam", minutes: 80 }] }] });
      }
      return route.fulfill({ status: 204, body: "" });
    });
    // Realtime presence is not mocked; block the socket so tests stay offline.
    await page.route(/realtime/, (route) => route.abort());
  });

  test("create a squad, see the code and the weekly team goal", async ({ page }) => {
    await page.goto("/compass#squad");
    const squad = page.locator("#squad");
    await squad.getByRole("tab", { name: "Start a squad" }).click();
    await squad.getByLabel("Squad name").fill("AP Bio crew");
    await squad.getByLabel("Your name in the squad").fill("Maya");
    await squad.getByRole("button", { name: "Create squad" }).click();
    await expect(squad.locator(".squad-code strong")).toHaveText("K7M2QX");
    await expect(squad).toContainText("125 / 300 min");
    await expect(squad.locator(".squad-week")).toContainText("Sam");
    expect(calls.find((c) => c.fn === "create_squad").body).toEqual({ p_name: "AP Bio crew", p_goal: 300 });
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("north:squad")));
    expect(stored.code).toBe("K7M2QX");
    expect(stored.displayName).toBe("Maya");
    expect(stored.memberId).toMatch(/^[0-9a-f-]{36}$/);
  });

  test("joining checks the code and explains a wrong one", async ({ page }) => {
    await page.goto("/compass#squad");
    const squad = page.locator("#squad");
    await squad.getByLabel("Squad code").fill("abc");
    await squad.getByLabel("Your name in the squad").fill("Maya");
    await squad.getByRole("button", { name: "Join squad" }).click();
    await expect(squad.locator(".squad-error")).toContainText("6 letters and numbers");

    await squad.getByLabel("Squad code").fill("ZZZZZZ");
    await squad.getByRole("button", { name: "Join squad" }).click();
    await expect(squad.locator(".squad-error")).toContainText("No squad has that code");

    await squad.getByLabel("Squad code").fill("k7m2qx");
    await squad.getByRole("button", { name: "Join squad" }).click();
    await expect(squad.locator("h2")).toHaveText("AP Bio crew");

    page.once("dialog", (dialog) => dialog.accept());
    await squad.getByRole("button", { name: "Leave squad" }).click();
    await expect(squad.getByRole("button", { name: "Join squad" })).toBeVisible();
  });
});
