// V33 Slice 4: Project home and My projects gallery, Team graph canvas and Split view on the World view's V33
// surfaces, and What if on the playback bar's waveform. Desktop, iPad and phone, dark and light, axe-core clean,
// no console or page errors, and every existing home, canvas and split control still reachable and working.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, validateSociety, type Society } from "@noopolis/model";
import { registryDocument } from "../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../scripts/workspace-driver.ts";

const SIZES = [["desktop", 1440, 900], ["ipad", 1024, 768], ["phone", 390, 844]] as const;
const THEMES = ["dark", "light"] as const;
const axeSource = readFile(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
interface AxeResult { violations: { id: string; impact: string | null; nodes: { target: unknown[] }[] }[] }

async function seriousViolations(page: Page): Promise<string[]> {
  await page.evaluate(() => document.fonts.ready);
  await page.addScriptTag({ content: await axeSource });
  return page.evaluate(async () => {
    const axe = (window as Window & { axe?: { run(c: object, o: object): Promise<AxeResult> } }).axe;
    if (!axe) throw Error("axe-core did not load");
    const result = await axe.run({ exclude: [[".port"]] }, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } });
    return result.violations.filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => v.id + ": " + v.nodes.map((n) => n.target.join(" ")).join(", "));
  });
}

const background = (page: Page, selector: string): Promise<string> =>
  page.locator(selector).first().evaluate((el) => getComputedStyle(el).backgroundColor);

/** A token as the page resolves it, as a computed background colour. */
const tokenColor = (page: Page, token: string): Promise<string> => page.evaluate((name) => {
  const probe = document.body.appendChild(document.createElement("i"));
  probe.style.background = "var(" + name + ")";
  const color = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return color;
}, token);

describe.skipIf(!driver)("V33 Slice 4 home, gallery, canvas, split and What if", () => {
  let browser: Browser;
  let site: StaticSite;
  const almagro = (): Society => validateSociety(registryDocument("society/scene-covid-couple"));
  const amsterdam = (): Society => validateSociety(registryDocument("society/amsterdam"));

  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await browser.close(); await site.close(); };
  });

  async function open(url: string, width: number, height: number, theme: string, societies: Society[]): Promise<{ page: Page; errors: string[] }> {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: "reduce" });
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push("pageerror: " + err.message));
    page.on("console", (msg) => { if (msg.type() === "error") errors.push("console.error: " + msg.text()); });
    await openWithWorkspace(page, site.origin + url, { ...emptyWorkspace(), active: societies[0]?.id ?? "", societies }, {}, { "noopolis:theme": theme });
    return { page, errors };
  }

  test("home hero and My projects gallery keep every action, pass axe in both themes and lay out at every size", { timeout: 240_000 }, async () => {
    const saved = [almagro(), amsterdam()];
    for (const theme of THEMES) for (const [size, width, height] of SIZES) {
      const { page, errors } = await open("", width, height, theme, saved);
      try {
        await page.getByRole("heading", { name: "Welcome to Noopolis" }).waitFor();
        assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
        await page.locator(".v33-hero .v33-eyebrow").waitFor({ state: "visible" });
        assert.equal(await page.locator(".our-picks-grid .pick-card").count(), 4, size + ": four picks");
        for (const name of ["New simulation", "Open saved", "My projects"]) await page.getByRole("button", { name, exact: true }).first().waitFor();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, size + ": no sideways scroll");
        if (size !== "ipad") assert.deepEqual(await seriousViolations(page), [], `${theme} ${size}: home passes axe`);

        // Open saved keeps the welcome and the saved list as before (on a phone the list takes the screen).
        await page.getByRole("button", { name: "Open saved", exact: true }).click();
        await page.getByRole("button", { name: "Close saved projects" }).waitFor();
        if (size !== "phone") await page.getByRole("heading", { name: "Welcome to Noopolis" }).waitFor();
        await page.keyboard.press("Escape");
        await page.locator('.welcome-tools [data-id="projects"]').waitFor();

        // My projects: the gallery, one card per saved project, at every size.
        await page.getByRole("button", { name: "My projects", exact: true }).click();
        const gallery = page.getByRole("region", { name: "All simulations" });
        await gallery.waitFor();
        const cards = gallery.locator(".v33-project-open");
        assert.equal(await cards.count(), 2, size + ": one card per saved project");
        assert.equal(await cards.first().getAttribute("aria-current"), "true", "the open project comes first");
        assert.equal(await cards.first().evaluate((el) => el === document.activeElement), true, "focus lands on the first card");
        assert.equal(await gallery.locator('[data-action="delete-project"]').count(), 2, "each card deletes its project");
        for (const name of ["New simulation", "Import project"]) await gallery.getByRole("button", { name, exact: true }).waitFor();
        assert.equal(await background(page, ".v33-project-open"), await tokenColor(page, "--v33-sheet"), "cards wear the V33 sheet");
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, size + ": gallery fits");
        assert.deepEqual(await seriousViolations(page), [], `${theme} ${size}: gallery passes axe`);
        // Back returns to the welcome; New simulation from the gallery opens the preserved form.
        await gallery.getByRole("button", { name: "Back to welcome" }).click();
        await page.getByRole("heading", { name: "Welcome to Noopolis" }).waitFor();
        await page.getByRole("button", { name: "My projects", exact: true }).click();
        await gallery.getByRole("button", { name: "New simulation", exact: true }).click();
        await page.locator("#blank-project.new-simulation").waitFor();
        for (const kept of ["Empty town", "Metropolis", "Robot mind"]) assert.equal(await page.getByRole("radio", { name: kept, exact: true }).count(), 1, kept);
        for (const gone of ["Hierarchy", "World Summit", "Office building"]) assert.equal(await page.getByRole("radio", { name: gone, exact: true }).count(), 0, gone);
        for (const link of ["Start an organization", "Start a team"]) await page.getByRole("button", { name: link, exact: true }).waitFor();
        assert.equal(await background(page, ".new-simulation > .create-actions"), await tokenColor(page, "--v33-panel"));
        if (size !== "ipad") assert.deepEqual(await seriousViolations(page), [], `${theme} ${size}: New simulation passes axe`);
        assert.deepEqual(errors, [], `${theme} ${size}: no console or page errors`);
      } finally {
        await page.close();
      }
    }
  });

  test("the project menu's My projects opens the gallery, and a gallery card opens its project", { timeout: 120_000 }, async () => {
    const [first, second] = [almagro(), amsterdam()];
    const { page, errors } = await open("canvas/?project=" + first.id + "#world", 1440, 900, "dark", [first, second]);
    try {
      await page.locator(".v33-project-trigger").click();
      await page.locator(".v33-project-menu").getByRole("menuitem", { name: "My projects" }).click();
      await page.getByRole("region", { name: "All simulations" }).waitFor();
      await page.getByRole("button", { name: "Open " + second.name, exact: true }).click();
      await page.waitForURL((url) => url.searchParams.get("project") === second.id);
      assert.equal(await page.locator(".project-nameplate, .v33-project-trigger").first().innerText().then((text) => text.includes(second.name)), true);
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });

  test("Canvas and Split share the World view's V33 surfaces and keep every canvas control working", { timeout: 240_000 }, async () => {
    for (const theme of THEMES) for (const [size, width, height] of SIZES) {
      if (theme === "light" && size === "ipad") continue;
      const project = almagro();
      const { page, errors } = await open("canvas/?project=" + project.id + "#world", width, height, theme, [project]);
      try {
        await page.locator('.orbit-pane[data-world-layer="meshes"]').waitFor({ timeout: 60_000 });
        const panel = await tokenColor(page, "--v33-panel");
        assert.equal(await background(page, ".v33-tools-bar"), panel, "the world tools bar is the reference");
        await page.getByRole("button", { name: "Canvas", exact: true }).click();
        const canvas = page.locator('[data-pane="canvas"]');
        await canvas.locator(".stage-tools").waitFor({ state: "visible" });
        assert.equal(await background(page, '[data-pane="canvas"] .stage-tools'), panel, `${theme} ${size}: canvas tools match`);
        assert.equal(await background(page, '[data-pane="canvas"] .canvas-tools'), panel, `${theme} ${size}: zoom tools match`);
        assert.equal(await background(page, '[data-pane="canvas"] > .cast-strip'), await tokenColor(page, "--v33-header"));

        // Tools, zoom and fit still work.
        await canvas.getByRole("button", { name: "Pan canvas" }).click();
        await canvas.locator('[data-action="tool"][data-id="pan"].on').waitFor();
        await canvas.getByRole("button", { name: "Select and move nodes" }).click();
        await canvas.locator('[data-action="tool"][data-id="select"].on').waitFor();
        const zoom = canvas.locator("[data-zoom]");
        const before = await zoom.innerText();
        await canvas.getByRole("button", { name: "Zoom in" }).click();
        await page.waitForFunction((was) => document.querySelector('[data-pane="canvas"] [data-zoom]')?.textContent !== was, before);
        await canvas.getByRole("button", { name: "Fit view" }).first().click();
        assert.ok(await canvas.locator(".node, [data-node]").count() > 0, "nodes are drawn");

        // The Add palette docks as a V33 sheet; search and close still work.
        await canvas.locator('.add-wrap [data-action="shelf"]').click();
        const palette = page.getByRole("complementary", { name: "Component palette" });
        await palette.waitFor();
        assert.equal(await background(page, ".component-palette"), await tokenColor(page, "--v33-sheet"));
        await palette.getByRole("searchbox", { name: "Search components" }).fill("agent");
        assert.ok(await palette.locator(".palette-entry").count() > 0, "search finds entries");
        if (size === "desktop") assert.deepEqual(await seriousViolations(page), [], `${theme}: canvas and palette pass axe`);
        await palette.getByRole("button", { name: "Close palette" }).click();
        await palette.waitFor({ state: "detached" });

        // Split: both panes, one V33 seam, and the world's playback bar beside the canvas.
        await page.getByRole("button", { name: "Split", exact: true }).click();
        await page.locator('.editor-deck[data-view="split"]').waitFor();
        await page.locator('[data-pane="world"] .live-strip').waitFor({ state: "visible" });
        await canvas.locator(".stage-tools").waitFor({ state: "visible" });
        const seam = await canvas.evaluate((el) => {
          const style = getComputedStyle(el);
          return innerWidth > 715 ? style.borderLeftColor : style.borderTopColor;
        });
        const line = await page.evaluate(() => {
          const probe = document.body.appendChild(document.createElement("i"));
          probe.style.borderTop = "1px solid var(--v33-line)";
          const color = getComputedStyle(probe).borderTopColor;
          probe.remove();
          return color;
        });
        assert.equal(seam, line, `${theme} ${size}: the split seam is the V33 line`);
        await page.getByRole("button", { name: "World", exact: true }).click();
        await page.locator('.editor-deck[data-view="3d"], .editor-deck:not([data-view="split"])').first().waitFor();
        assert.deepEqual(errors, [], `${theme} ${size}: no console or page errors`);
      } finally {
        await page.close();
      }
    }
  });

  test("What if on the waveform replays the recording behind the clock and jumps the live clock ahead", { timeout: 240_000 }, async () => {
    const project = almagro();
    project.liveSession = { ...project.liveSession, speed: 60 };
    const { page, errors } = await open("canvas/?project=" + project.id + "#world", 1440, 900, "dark", [project]);
    try {
      await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 60_000 });
      await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 60_000 });
      const minuteOf = async (): Promise<number> => {
        const [h, m] = (await page.locator(".live-time").innerText()).trim().split(":").map(Number);
        return (h ?? 0) * 60 + (m ?? 0);
      };
      const start = await minuteOf();
      // Play until the clock is at least 20 minutes on, so a moment behind it is recorded, then pause.
      const play = page.getByRole("button", { name: "Play live simulation" });
      if (await play.count()) await play.click();
      await page.waitForFunction((from) => {
        const [h, m] = (document.querySelector(".live-time")?.textContent ?? "").trim().split(":").map(Number);
        return (h ?? 0) * 60 + (m ?? 0) >= from + 20;
      }, start, { timeout: 120_000 });
      await page.getByRole("button", { name: "Pause live simulation" }).click();
      await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached" });

      // Hover opens What if for the moment under the pointer, and leaving the bar closes it.
      const track = (await page.locator(".v33-wave-track").boundingBox())!;
      await page.mouse.move(track.x + track.width * 0.9, track.y + track.height / 2);
      const tip = page.locator(".v33-whatif-tip");
      await tip.waitFor({ state: "visible" });
      assert.equal(await tip.getAttribute("data-past"), "false", "late in the day is ahead of the clock");
      await tip.getByRole("button", { name: "Jump to here" }).waitFor();
      assert.deepEqual(await seriousViolations(page), [], "What if passes axe");
      await page.mouse.move(track.x + track.width / 2, track.y - 300);
      await tip.waitFor({ state: "detached" });

      // Keyboard: the arrow keys pick a moment; one step back is recorded, so it replays read-only.
      const toggle = page.getByRole("button", { name: "Show full timeline", exact: true });
      await toggle.focus();
      await page.keyboard.press("ArrowLeft");
      await tip.waitFor({ state: "visible" });
      assert.equal(await tip.getAttribute("data-past"), "true");
      assert.match(await tip.innerText(), /Recorded/);
      await page.keyboard.press("Escape");
      await tip.waitFor({ state: "detached" });
      assert.equal(await toggle.evaluate((el) => el === document.activeElement), true, "Escape returns focus to the waveform");
      await page.keyboard.press("ArrowLeft");
      await tip.getByRole("button", { name: "Replay from here" }).click();
      const banner = page.locator(".live-replay-banner");
      await banner.waitFor({ state: "visible", timeout: 30_000 });
      await banner.getByRole("button", { name: "Back to live" }).click();
      await banner.waitFor({ state: "detached" });

      // Four steps ahead of the clock jump the live run there.
      const tick = Number(await page.locator(".live-dock").getAttribute("data-live-tick"));
      await toggle.focus();
      for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
      assert.equal(await tip.getAttribute("data-past"), "false");
      await tip.getByRole("button", { name: "Jump to here" }).click();
      await page.waitForFunction((n) => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) > n, tick, { timeout: 120_000 });

      // Open timeline from What if, and a plain click still opens the full timeline.
      await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 120_000 });
      await toggle.focus();
      await page.keyboard.press("ArrowRight");
      await tip.getByRole("button", { name: "Open timeline" }).click();
      await page.locator(".timeline-drawer").waitFor({ state: "visible" });
      await page.keyboard.press("Escape");
      await page.locator(".timeline-drawer").waitFor({ state: "detached" });
      await toggle.click();
      await page.locator(".timeline-drawer").waitFor({ state: "visible" });
      assert.deepEqual(errors, [], "no console or page errors");
    } finally {
      await page.close();
    }
  });
});
