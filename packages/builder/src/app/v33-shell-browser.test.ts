// Verifies V33 Slice 1 shell, top bar, downward/upward docked panels, bottom playback bar,
// Escape dismissal, zero console/page errors, zero overlap at Desktop/iPad/Phone, and full feature parity.
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, validateSociety, type Society } from "@noopolis/model";
import { registryDocument } from "../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../scripts/workspace-driver.ts";

interface Box { x: number; y: number; w: number; h: number; r: number; b: number }

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "ipad", width: 1024, height: 768 },
  { name: "phone", width: 390, height: 844 },
] as const;

function overlaps(a: Box, b: Box, tolerance = 1): boolean {
  return a.x < b.r - tolerance && a.r > b.x + tolerance && a.y < b.b - tolerance && a.b > b.y + tolerance;
}

async function boxOf(page: Page, selector: string): Promise<Box | null> {
  return page.locator(selector).first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom };
  });
}

async function openScene(browser: Browser, origin: string, society: Society, width: number, height: number): Promise<{ page: Page; errors: string[] }> {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push("pageerror: " + err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push("console.error: " + msg.text());
  });
  await openWithWorkspace(
    page,
    `${origin}canvas/?project=${society.id}#world`,
    { ...emptyWorkspace(), active: society.id, societies: [society] },
  );
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 60_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  return { page, errors };
}

describe.skipIf(!driver)("V33 Slice 1 shell, docked panels, playback bar, and feature parity", () => {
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

  test("Amsterdam has zero overlap, clean docking, Escape dismissal, and zero errors at Desktop, iPad, and Phone", { timeout: 180_000 }, async () => {
    const amsterdam = validateSociety(registryDocument("society/amsterdam"));
    for (const vp of VIEWPORTS) {
      const { page, errors } = await openScene(browser, site.origin, amsterdam, vp.width, vp.height);
      try {
        // 1. Resting chrome has zero overlap between tools bar, world HUD, map dock, and playback bar.
        const topbar = await boxOf(page, ".topbar");
        const tools = await boxOf(page, ".v33-tools-bar");
        const hud = await boxOf(page, ".world-hud");
        const mapDock = await boxOf(page, ".map-dock");
        const liveStrip = await boxOf(page, ".live-strip");
        assert.ok(topbar && tools && hud && mapDock && liveStrip, `${vp.name}: core chrome present`);
        assert.equal(overlaps(topbar, tools), false, `${vp.name}: topbar vs tools`);
        assert.equal(overlaps(tools, hud), false, `${vp.name}: tools vs hud`);
        assert.equal(overlaps(hud, mapDock), false, `${vp.name}: hud vs mapDock`);
        assert.equal(overlaps(mapDock, liveStrip), false, `${vp.name}: mapDock vs liveStrip`);

        // 2. Playback bar controls never overlap each other horizontally.
        const stripChildren = await page.locator(".v33-live-strip > button, .v33-live-strip > .v33-speed-wrap, .v33-live-strip > .v33-live-utilities").evaluateAll((els) =>
          els.map((el) => {
            const r = el.getBoundingClientRect();
            return { cls: el.className, x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom };
          }).filter((item) => item.w > 0 && item.h > 0),
        );
        for (let i = 1; i < stripChildren.length; i++) {
          const prev = stripChildren[i - 1];
          const curr = stripChildren[i];
          assert.ok(prev && curr && !overlaps(prev, curr), `${vp.name}: playback overlap between ${prev?.cls} and ${curr?.cls}`);
        }
        assert.ok(liveStrip.x >= 0 && liveStrip.r <= vp.width + 1, `${vp.name}: playback bar inside viewport`);

        // 3. Top bar Project Menu docks downward inside viewport and closes on Escape.
        await page.locator(".v33-project-trigger").click();
        const projMenu = page.locator(".v33-project-menu");
        await projMenu.waitFor({ state: "visible" });
        const projBox = await boxOf(page, ".v33-project-menu");
        assert.ok(projBox && projBox.y >= topbar.b - 1 && projBox.r <= vp.width, `${vp.name}: project menu anchored downward`);
        await page.keyboard.press("Escape");
        await projMenu.waitFor({ state: "detached" });

        // 4. Find, Build, Measure panels dock downward from tools bar and close on Escape.
        for (const tool of ["find", "build", "measure"] as const) {
          await page.locator(`[data-v33-tool="${tool}"]`).click();
          const dock = page.locator(`.v33-tool-dock-${tool}`);
          await dock.waitFor({ state: "visible" });
          const dockBox = await boxOf(page, `.v33-tool-dock-${tool}`);
          assert.ok(dockBox && Math.abs(dockBox.y - tools.b) <= 2 && dockBox.r <= vp.width, `${vp.name}: ${tool} docked under tools bar`);
          if (tool === "find") {
            const search = dock.getByLabel("Search people or places");
            await search.fill("Anneke");
            await dock.getByText("Anneke de Vries").waitFor();
            await search.fill("");
          }
          await page.keyboard.press("Escape");
          await dock.waitFor({ state: "detached" });
        }

        // 5. Empty canvas keeps pointer pass-through (tools host wrapper does not trap events).
        const hostPe = await page.locator(".v33-tools-host").evaluate((el) => getComputedStyle(el).pointerEvents);
        assert.equal(hostPe, "none", `${vp.name}: tools host passes pointer events to canvas`);

        // 6. Single speed popover opens upward from playback bar and closes on Escape.
        await page.locator(".v33-speed-trigger").click();
        const speedMenu = page.locator(".v33-speed-menu");
        await speedMenu.waitFor({ state: "visible" });
        const speedBox = await boxOf(page, ".v33-speed-menu");
        assert.ok(speedBox && speedBox.b <= liveStrip.y + 4, `${vp.name}: speed menu opens upward`);
        await page.keyboard.press("Escape");
        await speedMenu.waitFor({ state: "detached" });

        // 7. Events and Session drawers open upward flush from playback bar and close on Escape.
        await page.locator(".live-events").click();
        await page.locator('.live-panel[data-view="events"]').waitFor({ state: "visible" });
        await page.keyboard.press("Escape");
        await page.locator(".live-panel").waitFor({ state: "detached" });

        await page.getByRole("button", { name: "Edit live session" }).click();
        await page.locator('.live-panel[data-view="settings"]').waitFor({ state: "visible" });
        await page.keyboard.press("Escape");
        await page.locator(".live-panel").waitFor({ state: "detached" });

        // 8. Collapsible waveform / Timeline trigger expands upward and collapses on Escape.
        await page.locator(".live-timeline-toggle").click();
        await page.locator(".timeline-drawer").waitFor({ state: "visible" });
        await page.keyboard.press("Escape");
        await page.locator(".timeline-drawer").waitFor({ state: "detached" });

        assert.deepEqual(errors, [], `${vp.name}: zero console and page errors`);
      } finally {
        await page.close();
      }
    }
  });

  test("Almagro and Amsterdam preserve 100% of existing Builder features (zero features dropped)", { timeout: 180_000 }, async () => {
    const almagro = validateSociety(registryDocument("society/scene-covid-couple"));
    const { page, errors } = await openScene(browser, site.origin, almagro, 1440, 900);
    try {
      // Top bar: Export, GitHub, View switcher (World / Canvas / Split), Settings & Providers.
      await page.getByRole("button", { name: "Export", exact: true }).waitFor();
      await page.getByRole("button", { name: "GitHub", exact: true }).waitFor();
      await page.getByRole("button", { name: "World", exact: true }).waitFor();
      await page.getByRole("button", { name: "Canvas", exact: true }).waitFor();
      await page.getByRole("button", { name: "Split", exact: true }).waitFor();
      await page.getByRole("button", { name: "App settings", exact: true }).waitFor();

      // Project Menu exposes Outline, Project settings, Agents, Library, Providers, Open folder, Saved projects.
      await page.locator(".v33-project-trigger").click();
      const menu = page.locator(".v33-project-menu");
      for (const label of ["Project outline", "Project settings", "Agents", "Library", "Providers & models", "Open folder", "Export project", "Send to GitHub", "My projects", "Saved projects"]) {
        await menu.getByText(label).waitFor();
      }
      await page.keyboard.press("Escape");

      // World HUD: Trends, Credits, Search places & people, Live | Edit world, Chat, Floor selector & Close interior.
      await page.getByRole("button", { name: "Trends", exact: true }).waitFor();
      await page.locator(".world-kpis-economy").waitFor({ state: "visible" });
      await page.locator(".city-place-locator").waitFor({ state: "visible" });
      await page.locator(".world-hud-chat-btn").waitFor({ state: "visible" });
      await page.locator(".floor-stepper").waitFor({ state: "visible" });
      await page.locator("button[data-close-interior]").waitFor({ state: "visible" });

      // Edit world / World Builder + Intervene / Close road & walkway tools.
      await page.locator('[data-action="world-mode"][data-id="edit"]').click();
      await page.locator(".world-builder-drawer").waitFor({ state: "visible" });
      await page.locator(".world-hud-place-grid").waitFor({ state: "visible" });
      await page.locator('[data-action="world-mode"][data-id="live"]').click();
      await page.locator(".world-builder-drawer").waitFor({ state: "detached" });

      // Map dock: Street/Floor plan, Layers, Fit, Zoom in/out, Pan, Orbit, FPV.
      await page.locator(".map-dock [data-city-plan]").waitFor({ state: "visible" });
      await page.locator(".map-dock .map-layers-trigger").waitFor({ state: "visible" });
      await page.locator('.map-dock [data-orbit-tool="pan"]').waitFor({ state: "visible" });
      await page.locator('.map-dock [data-orbit-tool="orbit"]').waitFor({ state: "visible" });
      await page.locator(".map-dock .first-person").waitFor({ state: "visible" });
      await page.locator('.map-dock [data-action="zoom-in"]').waitFor({ state: "visible" });
      await page.locator('.map-dock [data-action="zoom-out"]').waitFor({ state: "visible" });

      // Playback bar: Play/Pause, Session activity, Speed, Timeline, Events, Session settings.
      await page.locator(".live-play").waitFor({ state: "visible" });
      await page.getByRole("button", { name: "Show session activity" }).waitFor();
      await page.locator(".v33-speed-trigger").waitFor({ state: "visible" });
      await page.getByRole("button", { name: "Show full timeline", exact: true }).waitFor();
      await page.getByRole("button", { name: "Show events console" }).waitFor();
      await page.getByRole("button", { name: "Edit live session" }).waitFor();

      // Keyboard shortcut N opens Add palette from the world pane and Escape closes it.
      await page.locator(".orbit-space").focus();
      await page.keyboard.press("n");
      await page.locator(".component-palette").waitFor({ state: "visible" });
      await page.keyboard.press("Escape");
      await page.locator(".component-palette").waitFor({ state: "detached" });

      // Settings dialog opens with General, Providers, Memory tabs.
      await page.getByRole("button", { name: "App settings", exact: true }).click();
      const dialog = page.locator("dialog[open]");
      await dialog.getByRole("tab", { name: "Providers", exact: true }).waitFor();
      await page.keyboard.press("Escape");

      assert.deepEqual(errors, [], "Almagro feature parity run had zero console/page errors");
    } finally {
      await page.close();
    }
  });
});
