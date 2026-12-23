import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import { amsterdamSociety } from "../../../../simulation/cities/index.ts";
import { launchChrome } from "../../../../../scripts/chrome-driver.ts";
import { painted } from "../../../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const quiet = ".topbar,.rail,.workspace-sidebar,.outline-panel,.inspector,.world-hud,.map-dock,.gesture-hint,.add-wrap,.orbit-nodes,.city-minimap,.map-credit,.live-mount{display:none!important}.shell,.map-panel,.map-stage,.orbit-pane{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important}";

async function waitFrames(page: import("playwright-core").Page, frames: number): Promise<void> {
  await page.evaluate((n) => new Promise<void>((done) => {
    let left = n;
    const step = () => { if (--left <= 0) done(); else requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }), frames);
}

async function jumpTo(page: import("playwright-core").Page, target: string): Promise<void> {
  await page.getByRole("button", { name: "Show session activity" }).click();
  await page.locator(".activity-time-chip").click();
  await page.locator(".activity-time-input").fill(target);
  await page.locator(".activity-jump-btn").click();
  await page.waitForFunction(() => /22:/.test(document.querySelector(".live-time")?.textContent ?? "") && document.querySelector(".live-dock")?.getAttribute("aria-busy") === "false");
  await page.getByRole("button", { name: "Show session activity" }).click();
}

const windows = { cityAnchor: [195.3, 1.4, -79.4], yaw: 0.6, tilt: 0.32, zoom: 130 };
const terrace = { cityAnchor: [205.6, 0.55, -0.2], yaw: 1.02, tilt: 0.4, zoom: 135 };
const closeWindows = { cityAnchor: [181, 1.15, -86], yaw: 0.6, tilt: 0.34, zoom: 240 };
const sideWindows = { cityAnchor: [183.2, 1.15, -87.2], yaw: 1.75, tilt: 0.38, zoom: 380 };

async function lookAt(page: import("playwright-core").Page, pose: typeof windows): Promise<void> {
  await page.evaluate((detail) => {
    window.dispatchEvent(new Event("resize"));
    window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail }));
  }, pose);
  await waitFrames(page, 8);
  await painted(page);
}

test("De Wallen shows window staff and a terrace at 22:00", { skip: !driver, timeout: 300000 }, async (t) => {
  const project = amsterdamSociety();
  project.liveSession = { ...project.liveSession, startMinute: 22 * 60, weather: false };
  for (const person of project.people) {
    const place = person.teamIds.find((id) => id.startsWith("raam-"));
    if (!place) continue;
    person.trips = [{ id: "close", from: place, to: person.teamIds[0] ?? place, departure: "02:30", minutes: 10, mode: "Walk", channels: [] }];
  }
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const shots = await mkdtemp(path.join(tmpdir(), "nightlife-"));
  t.onTestFinished(() => rm(shots, { recursive: true, force: true }));
  const looks = ["current", "pixel"] as const;
  for (const look of looks) {
    const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width: 1280, height: 850 } });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const url = new URL("../../../../../dist/offline.html", import.meta.url);
    url.searchParams.set("page", "canvas");
    url.searchParams.set("project", project.id);
    if (!process.env.NOOPOLIS_SWIFTSHADER) url.searchParams.set("quality", "high");
    url.searchParams.set("look", look);
    url.hash = "world";
    await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
    const pane = page.locator('[data-pane="world"] .orbit-pane[data-world-layer="meshes"]');
    await pane.waitFor({ timeout: 120000 });
    await page.locator('.live-dock[aria-busy="false"]').waitFor({ timeout: 120000 });
    await page.locator(".load-progress").waitFor({ state: "detached" });
    const clock = await page.locator(".live-time").textContent();
    if (!/22:/.test(clock ?? "")) await jumpTo(page, "22:00");
    await page.addStyleTag({ content: quiet });
    await lookAt(page, windows);
    await page.screenshot({ path: path.join(shots, `windows-${look}.png`) });
    if (look === "current") {
      await lookAt(page, closeWindows);
      await page.screenshot({ path: path.join(shots, "windows-inside.png") });
      await lookAt(page, sideWindows);
      await page.screenshot({ path: path.join(shots, "windows-depth.png") });
    }
    if (look === "current") {
      await lookAt(page, terrace);
      await page.screenshot({ path: path.join(shots, "terrace-current.png") });
    }
    assert.equal(errors.length, 0, errors.join("; "));
    await page.close();
  }
});
