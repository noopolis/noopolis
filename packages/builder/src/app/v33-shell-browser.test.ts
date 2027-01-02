// The V33 World frame (Design Board V31 to V33, sky state) once Amsterdam has loaded: the header, toolbar, gesture
// hint, minimap and playback bar sit on the design's boxes at desktop, tablet and phone; none of the legacy chrome
// (rail, brand, Canvas, GitHub, Add, the resting world card) shows; every control still works and docks where the
// design docks it; axe finds no serious violation; and a second project keeps every Builder feature reachable.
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

type Rect = [x: number, y: number, w: number, h: number];
interface Box { x: number; y: number; w: number; h: number; r: number; b: number }

// The design's boxes, measured from the Design Board's V33 sky frames (render-devices.mjs --v33).
const DEVICES = [
  { name: "desktop", width: 1440, height: 900, touch: false, boxes: {
    ".topbar": [0, 0, 1440, 56], ".view-picker": [560, 6, 321, 44], ".v33-tools-bar": [16, 72, 344, 46],
    ".gesture-hint": [567, 72, 306, 46], ".map-dock": [16, 742, 182, 142], ".live-strip": [214, 822, 1210, 62] } },
  { name: "landscape", width: 1194, height: 834, touch: true, boxes: {
    ".topbar": [0, 0, 1194, 56], ".view-picker": [437, 2, 321, 52], ".v33-tools-bar": [16, 72, 344, 54],
    ".gesture-hint": [464, 72, 266, 54], ".map-dock": [16, 620, 182, 126], ".live-strip": [16, 758, 1162, 62] } },
  { name: "portrait", width: 834, height: 1194, touch: true, boxes: {
    ".topbar": [0, 0, 834, 56], ".view-picker": [269, 2, 297, 52], ".v33-tools-bar": [16, 72, 344, 54],
    ".gesture-hint": [284, 128, 266, 54], ".map-dock": [16, 980, 182, 126], ".live-strip": [16, 1118, 802, 62] } },
  { name: "phone", width: 390, height: 844, touch: true, boxes: {
    ".topbar": [0, 0, 390, 104], ".view-picker": [195, 44, 187, 52], ".v33-tools-bar": [8, 44, 179, 52],
    ".gesture-hint": [62, 104, 266, 44], ".map-dock": [0, 800, 390, 44], ".live-strip": [12, 746, 366, 54] } },
] as const satisfies readonly { name: string; width: number; height: number; touch: boolean; boxes: Record<string, Rect> }[];

// The design's bar sits 14px above the bottom on tablets, the app keeps the 16px edge the desktop uses.
const TOLERANCE = 2.5;
const axeSource = readFile(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

async function boxOf(page: Page, selector: string): Promise<Box | null> {
  return page.locator(selector).first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom };
  });
}

async function openScene(browser: Browser, origin: string, society: Society, device: { width: number; height: number; touch: boolean }): Promise<{ page: Page; errors: string[] }> {
  const page = await browser.newPage({
    viewport: { width: device.width, height: device.height }, deviceScaleFactor: 1, reducedMotion: "reduce",
    hasTouch: device.touch, isMobile: device.touch,
  });
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push("pageerror: " + err.message));
  page.on("console", (msg) => { if (msg.type() === "error") errors.push("console.error: " + msg.text()); });
  await openWithWorkspace(page, `${origin}canvas/?project=${society.id}#world`, { ...emptyWorkspace(), active: society.id, societies: [society] });
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 60_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  return { page, errors };
}

// The open clock panel: below the World tools, and every control in its form reachable by scrolling and hit by a tap.
async function panelReach(page: Page): Promise<{ clear: boolean; tall: boolean; controls: number; missed: string[] }> {
  return page.evaluate(() => {
    const panel = document.querySelector(".live-panel") as HTMLElement, scroll = panel.querySelector(".activity-scroll") as HTMLElement;
    const tools = (document.querySelector(".v33-tools-bar") as HTMLElement).getBoundingClientRect();
    // Fields inside a closed disclosure are not drawn until it opens; its summary is the control then.
    const controls = [...scroll.querySelectorAll<HTMLElement>("button, input, select, textarea, summary")].filter((el) => el.checkVisibility());
    const missed: string[] = [];
    for (const el of controls) {
      el.scrollIntoView({ block: "nearest" });
      const r = el.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const label = hit?.closest("label");
      if (!hit || !(el.contains(hit) || hit.contains(el) || label?.contains(el) || (label && label.htmlFor === el.id)))
        missed.push((el.getAttribute("aria-label") || el.textContent?.trim() || el.tagName).slice(0, 40));
    }
    return { clear: panel.getBoundingClientRect().top >= tools.bottom, tall: scroll.clientHeight >= Math.min(scroll.scrollHeight, 200),
      controls: controls.length, missed };
  });
}

async function seriousViolations(page: Page): Promise<string[]> {
  await page.addScriptTag({ content: await axeSource });
  return page.evaluate(async () => {
    type Result = { violations: { id: string; impact: string | null; nodes: { target: unknown[] }[] }[] };
    const axe = (window as Window & { axe?: { run(context: object, options: object): Promise<Result> } }).axe;
    if (!axe) throw Error("axe-core did not load");
    const result = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } });
    return result.violations.filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => v.id + ": " + v.nodes.map((n) => n.target.join(" ")).join(", "));
  });
}

describe.skipIf(!driver)("V33 World frame", () => {
  let browser: Browser;
  let site: StaticSite;

  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => {
      await browser.close();
      await site.close();
    };
  });

  test("Amsterdam matches the V33 sky frame, without legacy chrome, at desktop, tablet and phone", { timeout: 300_000 }, async () => {
    const amsterdam = validateSociety(registryDocument("society/amsterdam"));
    for (const device of DEVICES) {
      const { page, errors } = await openScene(browser, site.origin, amsterdam, device);
      const at = device.name;
      try {
        // The design's boxes.
        for (const [selector, [x, y, w, h]] of Object.entries(device.boxes) as [string, Rect][]) {
          const box = await boxOf(page, selector);
          assert.ok(box, `${at}: ${selector} shows`);
          for (const [key, want, got] of [["x", x, box.x], ["y", y, box.y], ["w", w, box.w], ["h", h, box.h]] as const)
            assert.ok(Math.abs(got - want) <= TOLERANCE, `${at}: ${selector} ${key} ${got.toFixed(1)}, design ${want}`);
        }

        // No legacy chrome: rail, brand, Canvas, top-bar GitHub, Add and the resting world card stay out of the frame.
        const legacy = await page.evaluate(() => {
          const shown = (el: Element | null): boolean => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
          const named = (text: string): boolean => [...document.querySelectorAll("button, a")].some((el) => shown(el) && el.textContent?.trim() === text);
          return {
            rail: shown(document.querySelector(".rail")), brand: shown(document.querySelector(".topbar .brand")),
            canvas: named("Canvas"), github: [...document.querySelectorAll(".topbar button")].some((el) => shown(el) && /GitHub/.test(el.textContent ?? "")),
            add: shown(document.querySelector(".add-wrap")), hud: shown(document.querySelector(".world-hud")),
          };
        });
        assert.deepEqual(legacy, { rail: false, brand: false, canvas: false, github: false, add: false, hud: false }, `${at}: legacy chrome`);
        for (const name of ["World", "Team graph", "Split", "Export", "App settings"])
          await page.getByRole("button", { name, exact: true }).waitFor();
        await page.getByRole("link", { name: "My projects" }).waitFor();

        // Type, colour and the waveform: the trail, the clock, the header's surface and the day so far in bars.
        const look = await page.evaluate(() => {
          const style = (selector: string): CSSStyleDeclaration => getComputedStyle(document.querySelector(selector) as Element);
          const probe = document.body.appendChild(Object.assign(document.createElement("i"), { style: "background: var(--v33-header)" }));
          const header = getComputedStyle(probe).backgroundColor;
          probe.remove();
          const name = style(".project-nameplate"), back = style(".v33-back"), time = style(".live-time");
          return {
            name: [name.fontSize, name.fontWeight, name.paddingLeft], back: [back.fontSize, back.fontWeight], time: [time.fontSize, time.fontWeight],
            header: style(".topbar").backgroundColor === header, bars: document.querySelectorAll(".v33-wave-past .v33-wave-bars i").length,
            future: !!document.querySelector(".v33-wave-future")?.getClientRects().length,
            mini: [...document.querySelectorAll(".v33-wave-mini i")].filter((el) => el.getClientRects().length).length,
          };
        });
        assert.deepEqual(look.name, ["14px", "650", "0px"], `${at}: project name`);
        assert.deepEqual(look.back, ["13px", "600"], `${at}: My projects`);
        assert.deepEqual(look.time, [at === "phone" ? "16px" : "18px", "650"], `${at}: clock`);
        assert.ok(look.header, `${at}: the header uses the V33 surface`);
        if (at === "phone") assert.equal(look.mini, 14, "phone: the compact waveform draws 14 bars");
        else {
          assert.ok(look.future, `${at}: the day ahead shows dashed`);
          assert.ok(look.bars >= 2, `${at}: the waveform draws the day so far as bars`);
        }

        // Device behaviour: 44px targets on touch, no minimap and the credit under the bar on phones.
        const targets = await page.locator(".live-strip button:visible, .v33-tools-bar button:visible").evaluateAll((els) =>
          els.map((el) => [el.className, el.getBoundingClientRect().height] as const));
        for (const [name, height] of targets) assert.ok(height >= (device.touch ? 43.5 : 35.5), `${at}: ${name} is ${height}px tall`);
        const strip = await boxOf(page, ".live-strip"), credit = await boxOf(page, ".v33-osm-credit");
        assert.ok(strip && credit, `${at}: the bar and the map credit show`);
        if (at === "phone") {
          assert.equal(await page.locator(".city-minimap-stage").isVisible(), false, "phone: no minimap");
          assert.ok(credit.y >= strip.b - 1, "phone: the credit runs under the bar");
          await page.getByText("Setup", { exact: true }).waitFor();
        } else {
          assert.ok(credit.b <= strip.y || credit.r <= strip.x, `${at}: the credit sits over the minimap`);
          await page.getByText("Run setup", { exact: true }).waitFor();
        }
        assert.equal(await page.getByText(device.touch ? "Pinch to zoom" : "Scroll to zoom", { exact: true }).isVisible(), true, `${at}: gesture words`);

        // The project menu docks down from the header and Escape closes it.
        const topbar = await boxOf(page, ".topbar");
        await page.locator(".v33-project-trigger").click();
        const menu = page.locator(".v33-project-menu");
        await menu.waitFor({ state: "visible" });
        const menuBox = await boxOf(page, ".v33-project-menu");
        assert.ok(topbar && menuBox && menuBox.y >= topbar.b - 1 && menuBox.r <= device.width, `${at}: project menu docks down`);
        await page.keyboard.press("Escape");
        await menu.waitFor({ state: "detached" });

        // Find and Measure dock under the toolbar (the Build panel's own place is checked by v33-slice4); Find searches.
        const tools = await boxOf(page, ".v33-tools-bar");
        for (const tool of ["find", "build", "measure"] as const) {
          await page.locator(`[data-v33-tool="${tool}"]`).click();
          const dock = page.locator(`.v33-tool-dock-${tool}`);
          await dock.waitFor({ state: "visible" });
          const dockBox = await boxOf(page, `.v33-tool-dock-${tool}`);
          assert.ok(dockBox && dockBox.r <= device.width + 1, `${at}: ${tool} stays on screen`);
          const expectedTop = tools ? Math.max(tools.b, topbar?.b ?? 0) : 0;
          if (tool !== "build") assert.ok(tools && Math.abs(dockBox.y - expectedTop) <= 2, `${at}: ${tool} docks under the toolbar`);
          if (tool === "find") {
            const search = dock.getByLabel("Search people or places");
            await search.fill("Anneke");
            await dock.getByText("Anneke de Vries").waitFor();
            await search.fill("");
          }
          await page.keyboard.press("Escape");
          await dock.waitFor({ state: "detached" });
        }
        assert.equal(await page.locator(".v33-tools-host").evaluate((el) => getComputedStyle(el).pointerEvents), "none", `${at}: the toolbar host lets drags reach the map`);

        // Speed, Events, Run setup and the timeline open upward from the bar and close on Escape.
        await page.locator(".v33-speed-trigger").click();
        await page.locator(".v33-speed-menu").waitFor({ state: "visible" });
        const speed = await boxOf(page, ".v33-speed-menu");
        assert.ok(strip && speed && speed.b <= strip.y + 4, `${at}: speed opens upward`);
        await page.keyboard.press("Escape");
        await page.locator(".v33-speed-menu").waitFor({ state: "detached" });
        for (const [name, view] of [["Show events console", "events"], ["Edit live session", "settings"]] as const) {
          await page.getByRole("button", { name }).click();
          await page.locator(`.live-panel[data-view="${view}"]`).waitFor({ state: "visible" });
          const panel = await boxOf(page, ".live-panel");
          assert.ok(panel && panel.b <= strip.y + 2, `${at}: ${view} opens upward`);
          // Beside the panel the world stays sharp and takes the pointer.
          const beside = await page.evaluate(() => {
            const p = (document.querySelector(".live-panel") as Element).getBoundingClientRect();
            const bar = (document.querySelector(".live-strip") as Element).getBoundingClientRect(), x = p.left - 40;
            if (x < bar.left) return true;
            const hit = document.elementFromPoint(x, (p.top + bar.top) / 2);
            return !hit?.closest(".live-mount") && getComputedStyle(document.querySelector(".live-dock") as Element).backdropFilter === "none";
          });
          assert.ok(beside, `${at}: ${view} leaves the world beside it live`);
          await page.keyboard.press("Escape");
          await page.locator(".live-panel").waitFor({ state: "detached" });
        }
        await page.locator(".live-timeline-toggle").click();
        await page.locator(".timeline-drawer").waitFor({ state: "visible" });
        await page.keyboard.press("Escape");
        await page.locator(".timeline-drawer").waitFor({ state: "detached" });

        if (at === "phone") {
          await page.setViewportSize({ width: 360, height: device.height });
          await page.locator(".v33-speed-trigger").click();
          await page.locator(".v33-speed-menu").getByText("60×", { exact: true }).click();
          const graph = await boxOf(page, '.v33-topbar button[aria-label="Team graph"]');
          const graphLabel = await boxOf(page, '.v33-topbar button[aria-label="Team graph"] .view-name');
          assert.ok(graph && graphLabel && graphLabel.x - graph.x >= 3 && graph.r - graphLabel.r >= 3, "Team graph has room on both sides");
          for (const width of [360, 800]) {
            if (width !== 360) await page.setViewportSize({ width, height: device.height });
            const state = await boxOf(page, ".live-run-state");
            const rate = await boxOf(page, ".v33-speed-trigger span");
            assert.ok(state && rate && rate.x - state.r >= 3, `Running and the rate have room at ${width}px`);
          }
          await page.setViewportSize({ width: device.width, height: device.height });
        }

        // The views switch the deck and come back to the world.
        await page.getByRole("button", { name: "Team graph", exact: true }).click();
        await page.locator('.editor-deck[data-view="map"]').waitFor();
        await page.getByRole("button", { name: "World", exact: true }).click();
        await page.locator('.editor-deck[data-view="3d"]').waitFor();

        assert.deepEqual(await seriousViolations(page), [], `${at}: axe`);
        assert.deepEqual(errors, [], `${at}: console and page errors`);
      } finally {
        await page.close();
      }
    }
  });

  test("a building scene keeps every Builder feature reachable through the V33 frame", { timeout: 180_000 }, async () => {
    const almagro = validateSociety(registryDocument("society/scene-covid-couple"));
    const { page, errors } = await openScene(browser, site.origin, almagro, { width: 1440, height: 900, touch: false });
    try {
      for (const name of ["Export", "World", "Team graph", "Split", "App settings"])
        await page.getByRole("button", { name, exact: true }).waitFor();

      // The project menu holds what the rail and the top bar used to: outline, pages, folder, export and GitHub.
      await page.locator(".v33-project-trigger").click();
      const menu = page.locator(".v33-project-menu");
      for (const label of ["Project outline", "Project settings", "Agents", "Library", "Providers & models", "About", "Open folder", "Export project", "Send to GitHub", "My projects", "Saved projects"])
        await menu.getByText(label, { exact: true }).waitFor();
      await page.keyboard.press("Escape");

      // Normal interior open shows no dock below Find | Build | Measure; floor selection lives on the building,
      // interior exit in top-bar navigation, Chat in the Place inspector, and Edit world stays reachable through Build.
      assert.equal(await page.locator(".world-hud").isVisible(), false, "no world-hud dock on normal interior open");
      await page.locator(".floor-landing").first().waitFor({ state: "visible" });
      await page.locator(".v33-interior-exit").waitFor({ state: "visible" });
      await page.locator(".v33-interior-place").click();
      await page.locator('#inspector [data-v33-place-nav="chat"]').waitFor({ state: "visible" });
      await page.locator("#inspector").getByRole("button", { name: /Close/i }).first().click();
      await page.locator('[data-v33-tool="build"]').click();
      await page.locator('.v33-tool-dock-build [data-build-category="systems"]').click();
      await page.locator('[data-sys-card="transit"]').click();
      await page.locator(".world-builder-drawer").waitFor({ state: "visible" });
      await page.locator(".world-hud-place-grid").waitFor({ state: "visible" });
      await page.locator('[data-action="world-mode"][data-id="live"]').click();
      await page.locator(".world-builder-drawer").waitFor({ state: "detached" });

      // Measure reaches trends, the timeline, events and session activity.
      await page.locator('[data-v33-tool="measure"]').click();
      for (const label of ["Timeline tracks", "Events console", "Session activity"])
        await page.locator(".v33-tool-dock-measure").getByText(label, { exact: true }).waitFor();
      await page.keyboard.press("Escape");

      // The map dock's camera row and layers reveal over the minimap on hover and work.
      await page.locator(".map-dock").hover();
      for (const selector of ["[data-city-plan]", ".map-layers-trigger", '[data-orbit-tool="pan"]', '[data-orbit-tool="orbit"]', ".first-person", '[data-action="zoom-in"]', '[data-action="zoom-out"]'])
        await page.locator(".map-dock " + selector).waitFor({ state: "visible" });
      await page.locator('.map-dock [data-orbit-tool="orbit"]').click();
      await page.locator('.map-dock [data-orbit-tool="orbit"][aria-pressed="true"]').waitFor();

      // The playback bar.
      await page.locator(".live-play").waitFor({ state: "visible" });
      for (const name of ["Show session activity", "Show full timeline", "Show events console", "Edit live session"])
        await page.getByRole("button", { name, exact: true }).waitFor();

      // N opens the Add palette from the world without the Add button; Escape closes it.
      await page.locator(".orbit-space").focus();
      await page.keyboard.press("n");
      await page.locator(".component-palette").waitFor({ state: "visible" });
      await page.keyboard.press("Escape");
      await page.locator(".component-palette").waitFor({ state: "detached" });

      await page.getByRole("button", { name: "App settings", exact: true }).click();
      await page.locator("dialog[open]").getByRole("tab", { name: "Providers", exact: true }).waitFor();
      await page.keyboard.press("Escape");

      assert.deepEqual(errors, [], "console and page errors");
    } finally {
      await page.close();
    }
  });

  test("Session settings show every option, scroll and work from the dock and after reopening a saved project, on a narrow phone and desktop", { timeout: 240_000 }, async () => {
    const amsterdam = validateSociety(registryDocument("society/amsterdam"));
    for (const device of [{ width: 320, height: 568, touch: true }, { width: 1440, height: 900, touch: false }]) {
      const at = `${device.width}x${device.height}`;
      const { page, errors } = await openScene(browser, site.origin, amsterdam, device);
      try {
        await page.getByRole("button", { name: "Edit live session" }).click();
        await page.locator('.live-panel[data-view="settings"] form.live-settings').waitFor({ state: "visible" });
        const dock = await panelReach(page);
        assert.ok(dock.controls > 3, `${at}: the dock's Session settings has its fields`);
        assert.deepEqual(dock, { ...dock, clear: true, tall: true, missed: [] }, `${at}: dock route`);
        await page.keyboard.press("Escape");
        await page.locator(".live-panel").waitFor({ state: "detached" });
        // Home requires an explicit project choice before settings become available.
        await page.goto(site.origin);
        await page.locator(".our-picks").waitFor();
        assert.equal(await page.getByRole("link", { name: /World settings|Session settings/ }).count(), 0);
        if (device.touch) await page.getByRole("button", { name: "Open saved", exact: true }).click();
        await page.locator("#saved-project-list .recent-project", { hasText: amsterdam.name }).first().click();
        await page.getByRole("button", { name: "Edit live session" }).click();
        await page.locator('.live-panel[data-view="settings"] form.live-settings').waitFor({ state: "visible" });
        const home = await panelReach(page);
        assert.deepEqual(home, { ...home, clear: true, tall: true, missed: [] }, `${at}: Home route`);
        assert.equal(home.controls, dock.controls, `${at}: both routes show the same fields`);
        assert.deepEqual(errors, [], `${at}: no page errors`);
      } finally {
        await page.close();
      }
    }
  });
});
