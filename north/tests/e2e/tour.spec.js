import { expect, test } from "@playwright/test";

/*
  First-visit tour, Compass "Surprise me", squad shortcuts and constellations.
  Automated browsers never see the tour on their own (navigator.webdriver), so
  the first-visit tests pretend to be a normal browser.
*/

const asRealVisitor = () => Object.defineProperty(navigator, "webdriver", { get: () => false });

test.beforeEach(async ({ page }) => {
  await page.route(/huggingface\.co|hf\.co/, (route) => route.abort());
  await page.addInitScript(() => localStorage.setItem("north:install-bar-dismissed", "1"));
});

test("a first-time visitor is offered the tour and walked through North", async ({ page }) => {
  await page.addInitScript(asRealVisitor);
  await page.goto("/");
  const card = page.getByRole("dialog", { name: "Welcome to North" });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Show me around" }).click();

  const expected = [
    ["/", "Every guide lives up here"],
    ["/", "Search everything"],
    ["/me", "Start here: My North"],
    ["/me", "Your journey"],
    ["/scholarships", "Scholarships"],
    ["/ask", "Ask North"],
    ["/compass", "Compass and study squads"],
  ];
  for (const [i, [path, title]] of expected.entries()) {
    const step = page.getByRole("dialog", { name: title });
    await expect(step).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${path === "/" ? "/$" : path}`));
    await expect(step).toContainText(`${i + 1} of ${expected.length}`);
    await expect(page.locator(".tour-hole")).toBeVisible();
    await step.getByRole("button", { name: i === expected.length - 1 ? "Finish" : "Next" }).click();
  }

  const done = page.getByRole("dialog", { name: "You're all set" });
  await done.getByRole("button", { name: "Add my name and grade" }).click();
  await expect(page).toHaveURL(/\/me/);
  await expect(page.locator(".tour")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("north:tour"))).toBe("done");

  // Seen once: not offered again.
  await page.reload();
  await expect(page.locator(".tour")).toHaveCount(0);
});

test("the tour can be skipped, goes back, and replays from the footer", async ({ page }) => {
  await page.addInitScript(asRealVisitor);
  await page.goto("/");
  await page.getByRole("button", { name: "No thanks" }).click();
  await expect(page.locator(".tour")).toHaveCount(0);

  await page.getByRole("button", { name: "Take the tour" }).click();
  await expect(page.getByRole("dialog", { name: "Every guide lives up here" })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("dialog", { name: "Search everything" })).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("dialog", { name: "Every guide lives up here" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".tour")).toHaveCount(0);
});

test("returning students with saved data aren't interrupted by the tour", async ({ page }) => {
  await page.addInitScript(asRealVisitor);
  await page.addInitScript(() => localStorage.setItem("north:profile", JSON.stringify({ name: "Sam" })));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /NORTH/ }).first()).toBeVisible();
  await expect(page.locator(".tour")).toHaveCount(0);
});

test("Compass: Surprise me lands on a different planet and shows its time", async ({ page }) => {
  await page.goto("/compass");
  await page.getByRole("button", { name: /Enter Compass/ }).click();
  const name = page.locator(".panel-copy h2");
  const before = await name.innerText();
  await page.getByRole("button", { name: "Surprise me" }).click();
  await expect(name).not.toHaveText(before);
  await expect(page.locator(".duration-number")).toBeVisible();
});

test("Compass: study squads are one click away from the intro, the orbit screen and the menu", async ({ page }) => {
  await page.goto("/compass");
  await page.getByRole("button", { name: "Study with friends" }).click();
  await expect(page.locator("#squad")).toBeInViewport();

  await page.goto("/compass");
  await page.getByRole("button", { name: /Enter Compass/ }).click();
  await page.getByRole("button", { name: /^Study squads/ }).click();
  await expect(page.locator("#squad")).toBeInViewport();

  await page.goto("/");
  await page.getByRole("button", { name: "Prepare" }).click();
  await page.locator(".navbar").getByRole("link", { name: /Study squads/ }).click();
  await expect(page).toHaveURL(/\/compass#squad/);
  await expect(page.locator("#squad")).toBeInViewport();
});

test("Compass has 14 constellations to light", async ({ page }) => {
  await page.goto("/compass");
  await page.getByRole("button", { name: /Enter Compass/ }).click();
  await expect(page.locator(".constellation-card")).toHaveCount(14);
  await expect(page.locator(".constellation-total")).toContainText("/101");
  await expect(page.getByRole("heading", { name: "Orion" })).toBeVisible();
});
