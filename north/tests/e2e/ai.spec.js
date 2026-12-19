import { expect, test } from "@playwright/test";

/*
  North's AI features. The Anthropic API is always mocked here, and the
  Hugging Face model download is blocked, so these tests are fast, free and
  deterministic: search runs in keyword (BM25) mode, which is exactly what
  students get before the on-device model has loaded.
*/

const ndjson = (events) => events.map((event) => JSON.stringify(event)).join("\n") + "\n";

test.beforeEach(async ({ page }) => {
  await page.route(/huggingface\.co|hf\.co/, (route) => route.abort());
  await page.route("**/api/status", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ai: true, model: "test-model" }) })
  );
});

test("install bar explains how to install and can be dismissed", async ({ page }) => {
  await page.goto("/");
  const bar = page.getByRole("region", { name: "Install North as an app" });
  await expect(bar).toBeVisible();
  await bar.getByRole("button", { name: /^(Install app|How to install)$/ }).click();
  await expect(bar.getByRole("status")).toContainText(/install|Add to/i);
  await bar.getByRole("button", { name: "Hide the install bar" }).click();
  await expect(bar).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("region", { name: "Install North as an app" })).toHaveCount(0);
});

test("manifest has installable icons", async ({ request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  const sizes = manifest.icons.map((icon) => icon.sizes);
  expect(sizes).toContain("192x192");
  expect(sizes).toContain("512x512");
  expect(manifest.icons.some((icon) => icon.purpose === "maskable")).toBe(true);
  for (const icon of manifest.icons) expect((await request.get(icon.src)).ok()).toBe(true);
});

test("Ctrl+K search finds a guide section and opens it", async ({ page }) => {
  await page.goto("/courses");
  // The shortcut listener attaches after React mounts; wait for the app first.
  await expect(page.getByRole("button", { name: /Search North/ })).toBeVisible();
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: "Search North" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("combobox").fill("cold email professor");
  const first = dialog.getByRole("option").first();
  await expect(first).toContainText("Extracurriculars");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/opportunities$/);
  await expect(page.locator(".heading-flash")).toHaveCount(1);
});

test("search hands a question to Ask North", async ({ page }) => {
  await page.route("**/api/ask", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/x-ndjson",
      body: ndjson([{ type: "start", model: "test-model" }, { type: "text", text: "Start early." }, { type: "done" }]),
    })
  );
  await page.goto("/");
  await page.getByRole("button", { name: /Search North/ }).click();
  await page.getByRole("combobox", { name: "Search North" }).fill("when should I start studying for the SAT");
  await page.getByRole("option", { name: /Ask North/ }).click();
  await expect(page).toHaveURL(/\/ask$/);
  await expect(page.locator(".ask-question")).toHaveText("when should I start studying for the SAT");
  await expect(page.locator(".ask-answer")).toContainText("Start early.");
});

test("Ask North streams an answer with clickable citations", async ({ page }) => {
  let sent = null;
  await page.route("**/api/ask", (route) => {
    sent = route.request().postDataJSON();
    return route.fulfill({
      status: 200,
      contentType: "application/x-ndjson",
      body: ndjson([
        { type: "start", model: "test-model" },
        { type: "text", text: "Research the person first, then keep it **short** " },
        { type: "text", text: "and specific [1].\n\n- Follow up once after a week [2]" },
        { type: "done", stopReason: "end_turn", model: "test-model", usage: { input: 900, output: 60, cached: 0 } },
      ]),
    });
  });

  await page.goto("/ask");
  await page.getByRole("textbox", { name: "Your question" }).fill("How do I cold email a professor?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();

  const answer = page.locator(".ask-answer");
  await expect(answer).toContainText("Research the person first");
  await expect(answer.locator("strong")).toHaveText("short");
  await expect(answer.locator("li")).toContainText("Follow up once");
  await expect(page.locator(".ask-sources li").first()).toBeVisible();
  await expect(page.locator(".ask-meta")).toContainText("test-model");

  // The browser sends chunk ids picked by its retriever, never raw context text.
  expect(sent.messages.at(-1)).toEqual({ role: "user", content: "How do I cold email a professor?" });
  expect(sent.chunkIds.length).toBeGreaterThan(0);
  expect(sent.chunkIds.every(Number.isInteger)).toBe(true);
  expect(sent.profile).toBeUndefined();

  await answer.locator(".ask-cite").first().click();
  await expect(page).not.toHaveURL(/\/ask$/);
});

test("Ask North only shares profile data after opting in", async ({ page }) => {
  let sent = null;
  await page.route("**/api/ask", (route) => {
    sent = route.request().postDataJSON();
    return route.fulfill({ status: 200, contentType: "application/x-ndjson", body: ndjson([{ type: "text", text: "Ok." }, { type: "done" }]) });
  });
  await page.goto("/me");
  await page.getByLabel("Full name").fill("Sam Rivera");
  await page.locator("#profile").getByLabel("Grade").selectOption("11");

  await page.goto("/ask");
  await page.getByRole("checkbox", { name: /Personalize/ }).check();
  await expect(page.locator(".ask-summary")).toContainText("Grade");
  await page.getByRole("textbox", { name: "Your question" }).fill("What should I take next year?");
  await page.keyboard.press("Enter");
  await expect(page.locator(".ask-answer")).toContainText("Ok.");
  expect(sent.profile.grade).toBe("11");
  expect(sent.profile.name).toBeUndefined();
});

test("Ask North answers on-device when no AI key is configured", async ({ page }) => {
  await page.route("**/api/ask", (route) =>
    route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "not_configured" }) })
  );
  await page.goto("/ask");
  await page.getByRole("button", { name: /cold email a professor/ }).click();
  await expect(page.locator(".ask-note")).toContainText("On-device answer");
  await expect(page.locator(".ask-answer li").first()).toBeVisible();
  await expect(page.locator(".ask-answer .ask-cite").first()).toBeVisible();
});

test("resume polish suggests bullets and applies them on request", async ({ page }) => {
  await page.route("**/api/polish", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ bullets: ["Tutored [# students] in algebra weekly", "Created practice worksheets"], tips: ["Add how long."] }),
    })
  );
  await page.goto("/resume-maker");
  const polish = page.getByRole("button", { name: /Polish with AI/ }).first();
  await expect(polish).toBeDisabled();
  await page.getByPlaceholder("e.g. Team Captain").first().fill("Math Tutor");
  await polish.click();
  await expect(page.getByText("Suggested bullets")).toBeVisible();
  await page.getByRole("button", { name: "Use these" }).click();
  await expect(page.locator("textarea").first()).toHaveValue("Tutored [# students] in algebra weekly\nCreated practice worksheets");
});

test("how-it-works page shows live index stats and the retrieval playground", async ({ page }) => {
  await page.goto("/how-it-works");
  await expect(page.getByRole("heading", { name: "How North's AI works" })).toBeVisible();
  await expect(page.locator(".hiw-stat").first()).not.toContainText("—");
  const playground = page.getByRole("region", { name: "Retrieval playground" });
  await playground.getByRole("textbox").fill("scholarship for seniors");
  await expect(playground.locator(".hiw-ranks").first().locator("li").first()).not.toContainText("No results");
  await expect(playground.locator(".hiw-timing")).toContainText("Keyword-only");
});

test("AI endpoints validate input", async ({ request }) => {
  const status = await request.get("/api/status");
  expect(status.ok()).toBe(true);
  expect(typeof (await status.json()).ai).toBe("boolean");

  const ask = await request.post("/api/ask", { data: { messages: [] } });
  // 503 when no key is configured, 400 when it is: either way nothing is sent to the model.
  expect([400, 503]).toContain(ask.status());
});

test("My North journey checks quests off from real activity and celebrates", async ({ page }) => {
  await page.goto("/me");
  const journey = page.locator("#journey");
  await expect(journey.getByRole("heading", { name: "Your journey" })).toBeVisible();
  await expect(journey.locator(".jp-today")).toContainText("Name your North");
  await expect(journey.getByRole("button", { name: /Name your North: current quest/ })).toBeVisible();

  // Doing the real thing completes the quest: no "mark done" button needed.
  await page.getByLabel("Full name").fill("Sam Rivera");
  await page.locator("#profile").getByLabel("Grade").selectOption("11");
  await expect(page.locator(".jp-toast")).toContainText("Name your North");
  await expect(journey.getByRole("button", { name: /Name your North: complete/ })).toBeVisible();
  await expect(journey.locator(".jp-today")).toContainText("Set your coordinates");
  await expect(journey.locator(".jp-xp")).toContainText("10 XP");

  // Today counts toward the streak, shown in the navbar too.
  await expect(journey.locator(".jp-streak")).toContainText("1");
  await expect(page.locator(".nav-streak")).toContainText("1");

  // Units collapse and expand.
  const unit2 = journey.getByRole("button", { name: /Build your record/ });
  await expect(unit2).toHaveAttribute("aria-expanded", "false");
  await unit2.click();
  await expect(unit2).toHaveAttribute("aria-expanded", "true");
  await expect(journey.getByRole("button", { name: /Start your resume/ })).toBeVisible();

  // A manual quest: the weekly calendar reminder downloads an .ics file and checks itself off.
  await journey.getByRole("button", { name: /Set a weekly reminder/ }).first().click();
  const download = page.waitForEvent("download");
  await journey.getByRole("button", { name: "Add to calendar" }).click();
  expect((await download).suggestedFilename()).toBe("north-weekly-check-in.ics");
  await expect(journey.locator(".jp-checkin").first()).toHaveClass(/done/);
});

test("journey streaks and check-ins follow saved dates", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("journey-seeded")) return;
    const iso = (n) => new Date(Date.now() - n * 864e5).toISOString();
    const day = (n) => {
      const d = new Date(Date.now() - n * 864e5);
      return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
    };
    localStorage.setItem("north:days", JSON.stringify([day(3), day(2), day(1)]));
    localStorage.setItem("north:updated", JSON.stringify({ "north:resume": iso(45), "north-goals": iso(1) }));
    localStorage.setItem("journey-seeded", "1");
  });
  await page.goto("/me");
  const journey = page.locator("#journey");
  // Active the last 3 days but not yet today: streak still alive, with a nudge.
  await expect(journey.locator(".jp-streak strong")).toHaveText("3");
  await expect(journey.locator(".jp-side-sub")).toContainText("keep your 3-day streak");
  await expect(journey.locator(".jp-checkin").filter({ hasText: "Resume refresh" })).toContainText("last done 45 days ago");
  await expect(journey.locator(".jp-checkin").filter({ hasText: "Weekly goal review" })).toContainText("re-opens in 6 days");
});
