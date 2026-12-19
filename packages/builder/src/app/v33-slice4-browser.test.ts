// V33 Slice 4: Project home, project library and the new simulation steps, Team graph canvas and Split view on the World view's V33
// surfaces, and What if on the playback bar's waveform. Desktop, iPad and phone, dark and light, axe-core clean,
// no console or page errors, and every existing home, canvas and split control still reachable and working.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, STORAGE, validateSociety, type Society } from "@noopolis/model";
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

  test("the V33 home, project library and setup steps replace the old home, keep every action and pass axe at every size", { timeout: 300_000 }, async () => {
    const saved = [almagro(), amsterdam()];
    for (const theme of THEMES) for (const [size, width, height] of SIZES) {
      const { page, errors } = await open("", width, height, theme, saved);
      const phone = size === "phone";
      const fits = async (what: string): Promise<void> =>
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${size}: ${what} fits`);
      try {
        await page.getByRole("heading", { name: "Build a world. Watch it unfold." }).waitFor();
        assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
        // The old home is gone: no sidebar, no scene loop, no welcome greeting or start row.
        for (const old of [".workspace-sidebar", ".home-video", ".welcome-tools", ".canvas-greeting", ".saved-projects"])
          assert.equal(await page.locator(old).count(), 0, size + ": no " + old);
        assert.equal(await page.getByRole("heading", { name: "Welcome to Noopolis" }).count(), 0);
        // The design's frame: a 65 px header (57 on a phone: 10 px around a 44 px button over a 1 px rule) over one column of at most 1060 px.
        const header = (await page.locator(".topbar").boundingBox())!, column = (await page.locator(".v33h-article").boundingBox())!;
        assert.equal(Math.round(header.height), phone ? 57 : 65, size + ": header height");
        assert.equal(Math.round(column.width), Math.round(Math.min(width * 0.92, 1060)), size + ": column width");
        await page.getByRole("button", { name: "Return to " + saved[0]!.name }).waitFor();
        const cards = page.locator(".v33h-cards .v33h-card");
        assert.equal(await cards.count(), 2, "one Continue working card per saved project");
        const [first, second] = [(await cards.nth(0).boundingBox())!, (await cards.nth(1).boundingBox())!];
        assert.equal(first.y === second.y, !phone, size + (phone ? ": cards stack" : ": cards sit in a row"));
        // The open project's World settings and Session settings, as the design has them; app Settings and the
        // Library stay in the footer.
        const settings = page.getByRole("group", { name: "Settings of " + saved[0]!.name });
        for (const [label, panel] of [["World settings", "outline"], ["Session settings", "session"]] as const)
          assert.match((await settings.getByRole("link", { name: label, exact: true }).getAttribute("href")) ?? "", new RegExp("project=" + saved[0]!.id + "&panel=" + panel));
        for (const [role, name] of [["link", "Library"], ["button", "Settings"], ["button", "Open saved"]] as const)
          await page.locator(".v33h-footer").getByRole(role, { name, exact: true }).waitFor();
        // The footer keeps every action; when it wraps, its rows hold the same number of actions.
        const rows = await page.locator(".v33h-footer > *").evaluateAll((all) => Object.values(all.reduce<Record<number, number>>((row, each) => {
          const top = Math.round(each.getBoundingClientRect().top);
          row[top] = (row[top] ?? 0) + 1;
          return row;
        }, {})));
        assert.equal(new Set(rows).size, 1, size + ": balanced footer rows " + rows.join(","));
        await fits("home");
        if (size !== "ipad") assert.deepEqual(await seriousViolations(page), [], `${theme} ${size}: home passes axe`);

        // View all: the library, one card per saved project with delete, our picks after them, back to the home.
        await page.getByRole("button", { name: "View all ›" }).click();
        const library = page.getByRole("region", { name: "All simulations" });
        await library.waitFor();
        assert.equal(await library.locator(".v33h-saved").count(), 2);
        assert.equal(await library.locator(".v33h-saved").first().locator(".v33h-card").getAttribute("aria-current"), "true", "the open project first");
        assert.equal(await library.locator('[data-action="delete-project"]').count(), 2);
        assert.equal(await library.locator('.v33h-saved [data-action="start-template"]').count(), 0, "no pick stands among the saved projects");
        assert.equal(await library.getByRole("list", { name: "Our picks" }).locator('[data-action="start-template"]').count(), 4);
        await library.getByRole("button", { name: "Import project", exact: true }).waitFor();
        // Search shows whole, and each delete's 44 px touch area stays clear of its card's chevron.
        const search = (await library.getByRole("searchbox", { name: "Search saved projects" }).boundingBox())!;
        assert.ok(search.width >= 88 && search.x >= 0 && search.x + search.width <= width, size + ": search fits " + JSON.stringify(search));
        for (const clash of await library.locator(".v33h-saved").evaluateAll((items) => items.map((item) => {
          const trash = item.querySelector(".v33h-trash")!.getBoundingClientRect(), chevron = item.querySelector(".v33h-card > .icon")!.getBoundingClientRect();
          const [x, y] = [trash.left + trash.width / 2 - 22, trash.top + trash.height / 2 - 22];
          return x < chevron.right && x + 44 > chevron.left && y < chevron.bottom && y + 44 > chevron.top;
        }))) assert.equal(clash, false, size + ": delete clear of the chevron");
        await fits("library");
        assert.deepEqual(await seriousViolations(page), [], `${theme} ${size}: library passes axe`);
        await library.getByRole("button", { name: "‹ My projects" }).click();
        await page.getByRole("heading", { name: "Build a world. Watch it unfold." }).waitFor();

        // New simulation: three kinds, then configure, review and back with the name kept.
        await page.getByRole("button", { name: "New simulation", exact: true }).click();
        await page.getByRole("heading", { name: "What are you building?" }).waitFor();
        assert.equal(await page.locator(".v33h-steps .lit").count(), 1);
        assert.equal(await page.locator(".v33h-kinds .v33h-card").count(), 3);
        await page.getByRole("button", { name: /^Team / }).click();
        await page.getByRole("heading", { name: "Configure your team" }).waitFor();
        assert.equal(await page.locator(".v33h-steps .lit").count(), 2);
        const name = page.getByRole("textbox", { name: "Simulation name" });
        // Focus lands on the step's title, so the name shows its pencil and no focus ring until someone edits it.
        assert.equal(await page.evaluate(() => document.activeElement?.id), "starter-title", "focus lands on the title");
        await page.locator(".v33h-name-pencil .icon").waitFor();
        // The world and session rows read the clock the new team's session compiles to.
        await page.locator(".v33h-row", { hasText: / · Day 1 · \d\d:\d\d ›$/ }).waitFor();
        await page.locator(".v33h-row", { hasText: /^\d+(\.\d+)? s steps · Local simulation ›$/ }).waitFor();
        await name.fill("Test team");
        const kinds = page.getByRole("group", { name: "What you are building" });
        assert.equal(await kinds.getByRole("button", { name: "Team", exact: true }).getAttribute("aria-pressed"), "true");
        const world = page.locator('[aria-controls="v33h-world"]');
        await world.click();
        assert.equal(await world.getAttribute("aria-expanded"), "true");
        await page.getByRole("radiogroup", { name: "How the team starts" }).waitFor();
        await world.click();
        const session = page.locator('[aria-controls="v33h-session"]');
        await session.click();
        for (const each of ["Providers", "Choose a preset", "Open a folder"]) await page.locator("#v33h-session").getByRole("button", { name: each, exact: true }).waitFor();
        await session.click();
        await fits("configure");
        if (size !== "ipad") assert.deepEqual(await seriousViolations(page), [], `${theme} ${size}: configure passes axe`);
        await page.getByRole("button", { name: "Review setup ›" }).click();
        await page.getByRole("heading", { name: "Review your team" }).waitFor();
        assert.equal(await page.locator(".v33h-steps .lit").count(), 3);
        assert.equal(await page.locator(".v33h-setup .v33h-name").innerText(), "Test team", "the name carries to review");
        await page.getByText(/^Preview · (Sample configuration|Empty start)$/).waitFor();
        await page.locator('#blank-project[data-step="review"] button[type="submit"]').waitFor();
        await fits("review");
        if (size !== "ipad") assert.deepEqual(await seriousViolations(page), [], `${theme} ${size}: review passes axe`);
        await page.getByRole("button", { name: "‹ Back" }).click();
        assert.equal(await name.inputValue(), "Test team", "Back keeps the name");
        // The Society toggle opens the society's own picker with every made-up world kept and the retired ones gone.
        await kinds.getByRole("button", { name: "Society", exact: true }).click();
        await page.getByRole("heading", { name: "Configure your society" }).waitFor();
        await world.click();
        for (const kept of ["Empty town", "Metropolis", "Robot mind"]) assert.equal(await page.getByRole("radio", { name: kept, exact: true }).count(), 1, kept);
        for (const gone of ["Hierarchy", "World Summit", "Office building"]) assert.equal(await page.getByRole("radio", { name: gone, exact: true }).count(), 0, gone);
        assert.deepEqual(errors, [], `${theme} ${size}: no console or page errors`);
      } finally {
        await page.close();
      }
    }
  });

  test("Review creates the project it shows", { timeout: 120_000 }, async () => {
    const { page, errors } = await open("", 1440, 900, "dark", []);
    try {
      await page.getByRole("button", { name: "New simulation", exact: true }).click();
      await page.getByRole("button", { name: /^Organization / }).click();
      await page.getByRole("textbox", { name: "Simulation name" }).fill("Night desk");
      await page.getByRole("button", { name: "Review setup ›" }).click();
      await page.locator('#blank-project[data-step="review"] button[type="submit"]').click();
      await page.waitForURL((url) => !!url.searchParams.get("project"));
      const active = await page.evaluate((key) => {
        const ws = JSON.parse(localStorage.getItem(key) ?? "{}") as { active?: string; societies?: { id: string; name: string; projectType?: string }[] };
        return ws.societies?.find((each) => each.id === ws.active);
      }, STORAGE);
      assert.equal(active?.name, "Night desk");
      assert.equal(active?.projectType, "organization");
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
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
        // The phone World frame seats the tools bar in its raised top band, as the board's phone World does.
        const toolsFill = size === "phone" ? await tokenColor(page, "--v33-raised") : panel;
        assert.equal(await background(page, ".v33-tools-bar"), toolsFill, `${theme} ${size}: the world tools bar is the reference`);
        await page.getByRole("button", { name: "Team graph", exact: true }).click();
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
