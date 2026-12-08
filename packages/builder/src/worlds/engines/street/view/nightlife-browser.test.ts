import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import { amsterdamSociety } from "../../../../simulation/catalog/index.ts";
import type { Page } from "playwright-core";
import { launchChrome } from "../../../../../scripts/chrome-driver.ts";
import { painted, wheelUntil } from "../../../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const shots = "/tmp/nightlife";

async function followPerson(page: Page, name: string): Promise<void> {
  const activity = page.getByRole("button", { name: "Show session activity" });
  if (await activity.count()) await activity.click();
  const people = page.getByRole("tab", { name: /People/ });
  if (await people.count()) await people.click();
  await page.getByRole("button", { name: "Inspect " + name, exact: true }).click();
  await page.locator('.orbit-pane[data-following]').waitFor();
  await painted(page);
  const orbit = page.locator("#orbit");
  const box = await orbit.boundingBox();
  if (!box) return;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const badge = page.locator('[data-pane="world"] [data-zoom]');
  await wheelUntil(page, 480, async () => {
    const zoom = parseInt((await badge.textContent()) ?? "0", 10);
    return zoom > 0 && zoom < 28000;
  }, 160);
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
  const guests = project.people.filter((p) => p.householdRole === "adult" && !p.teamIds.some((id) => id.startsWith("raam-") || id === "cafe-t-mandje")).slice(0, 4);
  for (const person of guests) {
    person.trips = [{ id: "home", from: "cafe-t-mandje", to: person.teamIds[0] ?? "cafe-t-mandje", departure: "23:30", minutes: 12, mode: "Walk", channels: [] }];
  }
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  await mkdir(shots, { recursive: true });
  for (const look of ["current", "pixel"] as const) {
    const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width: 1280, height: 850 } });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const url = new URL("../../../../../dist/offline.html", import.meta.url);
    url.searchParams.set("page", "canvas");
    url.searchParams.set("project", project.id);
    url.searchParams.set("quality", "high");
    url.searchParams.set("look", look);
    url.hash = "world";
    await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
    const pane = page.locator('[data-pane="world"] .orbit-pane[data-world-layer="meshes"]');
    await pane.waitFor();
    await page.locator(".load-progress").waitFor({ state: "detached" });
    await followPerson(page, "Pieter de Vries");
    await page.screenshot({ path: path.join(shots, `windows-${look}.png`) });
    await followPerson(page, guests[0]?.name ?? "Anneke de Vries");
    await page.screenshot({ path: path.join(shots, `terrace-${look}.png`) });
    assert.equal(errors.length, 0, errors.join("; "));
    await page.close();
  }
});
