import { choosePlace } from "../../../../../scripts/place-finder-driver.ts";
import assert from "node:assert/strict";
import { test } from "vitest";
import { summitWorld } from "../../../../simulation/summit/index.ts";
import { registryTemplate, projectFromTemplate } from "../../../../simulation/catalog/index.ts";
import { summitNeighborhood } from "../../../../simulation/catalog/summit-neighborhood-test-support.ts";
import { emptyWorkspace, type Society } from "@noopolis/model";
import type { Browser } from "playwright-core";
import { buildingLayout } from "../../../shared/layout/index.ts";
import { driver, launchChrome as launch } from "../../../../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";
import { distFile } from "../../../../../scripts/dist-driver.ts";
import { installPacedClock } from "../../../../../scripts/time-driver.ts";
interface Open { software?: boolean; width?: number; place?: string; clock?: boolean }
async function openProject(browser: Browser, s: Society, { software = false, width = 1440, place, clock = false }: Open = {}) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  // A test that needs a frame in the middle of an animation drives time itself, paced to software drawing.
  if (clock) await installPacedClock(page);
  const failures: string[] = [];
  page.on("pageerror", (e) => failures.push(e.message));
  await page.addInitScript(
    ({ software }) => {
      // No WebGL at all: three.js asks for webgl2, the shared street painter for webgl.
      if (software) {
        const get: (this: HTMLCanvasElement, type: string, options?: unknown) => RenderingContext | null =
          HTMLCanvasElement.prototype.getContext;
        Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
          value(this: HTMLCanvasElement, type: string, options?: unknown) {
            return type === "webgl" || type === "webgl2" ? null : get.call(this, type, options);
          },
        });
      }
    },
    { software },
  );
  const url = distFile("offline.html");
  url.searchParams.set("page", "canvas");
  url.searchParams.set("project", s.id);
  if (place) {
    url.searchParams.set("place", place);
    url.hash = "city";
  }
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: s.id, societies: [s] });
  await page.locator(place ? ".city-pane" : ".building-pane").waitFor();
  return { page, failures };
}

test(
  "summit rooms contain their own delegates and the hall stays in place through orbit, pan and zoom",
  { skip: !driver, timeout: 45000 },
  async (t) => {
    const browser = await launch();
    t.onTestFinished(() => browser.close());
    const s = summitWorld("G7"),
      { page, failures } = await openProject(browser, s);
    assert.equal(await page.locator(".building-room").count(), 8);
    assert.equal(await page.locator(".building-plenary").innerText(), "Plenary");
    assert.equal(await page.locator(".orbit-space").getAttribute("data-mode"), "pan");
    await page.getByRole("button", { name: "Orbit", exact: true }).click();
    const center = async (id: string) =>
      page.locator('[data-orbit-id="' + id + '"]').evaluate((el) => {
        const b = el.getBoundingClientRect();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      });
    const separation = async () => {
      const a = await center("japan/1"),
        b = await center("italy/1");
      return { x: a.x - b.x, y: a.y - b.y };
    };
    const initial = await separation(),
      near = await center("japan/1");
    const area = await page.locator(".orbit-space").boundingBox();
    assert.ok(area);
    const x = area.x + area.width - 40,
      y = area.y + area.height * 0.55;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 18, y, { steps: 3 });
    await page.mouse.up();
    const horizontal = await separation();
    assert.ok(
      horizontal.x > initial.x + 8,
      "the nearer wing moves right relative to the far wing when dragged right",
    );
    await page.getByRole("button", { name: "Fit view", exact: true }).first().click();
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 14, { steps: 3 });
    await page.mouse.up();
    assert.ok((await separation()).y > initial.y + 3, "dragging down tips the nearer wing downward");
    await page.getByRole("button", { name: "Fit view", exact: true }).first().click();
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.keyboard.down("Meta");
    await page.mouse.move(x + 22, y + 15, { steps: 3 });
    await page.keyboard.up("Meta");
    await page.mouse.up();
    const pan = await center("japan/1");
    assert.ok(Math.abs(pan.x - near.x - 22) < 1 && Math.abs(pan.y - near.y - 15) < 1);
    assert.equal(
      await page.getByRole("button", { name: "Orbit", exact: true }).getAttribute("aria-pressed"),
      "true",
    );
    await page.getByLabel("Find a room").selectOption("european-union/1");
    assert.match(await page.locator(".map-title").innerText(), /2 representatives/);
    for (const p of s.people.filter((p) => p.teamIds.includes("european-union"))) {
      await page.getByRole("button", { name: "Inspect " + p.name, exact: true }).click();
      assert.equal(await page.locator("#inspector").getAttribute("data-entity"), p.id);
    }
    await page.getByRole("button", { name: "Floor plan", exact: true }).click();
    assert.equal(await page.locator(".orbit-space").getAttribute("data-mode"), "pan");
    await page.reload();
    assert.equal(await page.getByLabel("Find a room").inputValue(), "european-union/1");
    assert.equal(
      await page.getByRole("button", { name: "Floor plan", exact: true }).getAttribute("aria-pressed"),
      "true",
    );
    await page.getByRole("button", { name: "Team graph", exact: true }).click();
    await page.locator(".viewport").waitFor();
    await page.getByRole("button", { name: "World", exact: true }).click();
    assert.equal(await page.locator(".building-pane").getAttribute("data-scene"), "summit");
    assert.deepEqual(failures, []);
  },
);

const fiveFloorAssembly = (): Society => {
  const s = { ...projectFromTemplate(registryTemplate("organization/amsterdam-assembly")), sceneRenderer: "building", worldLayout: "building" };
  const panels = s.teams.slice(1, 6), teams = [s.teams[0]!], people: Society["people"] = [];
  for (const panel of panels) {
    const members = s.people.filter((p) => p.teamIds.includes(panel.id));
    for (let k = 1; k <= 5; k++) {
      const id = `${panel.id}-${k}`;
      teams.push({ ...panel, id, name: `${panel.name} ${k}` });
      for (const [m, base] of members.slice(0, 4).entries()) {
        const person = { ...base, id: `${id}-m${m + 1}`, name: `${base.name} ${k}`, teamIds: [id] };
        delete person.trips;
        people.push(person);
      }
    }
  }
  return { ...s, teams, people, relations: [] };
};

test(
  "assembly stairs, floor controls and keyboard can reverse an ongoing cut on one canvas",
  { skip: !driver, timeout: 30000 },
  async (t) => {
    const browser = await launch();
    t.onTestFinished(() => browser.close());
    const s = fiveFloorAssembly();
    const { page, failures } = await openProject(browser, s, { clock: true });
    const pane = page.locator(".building-pane"),
      stairs = page.getByRole("button", { name: "Take stairs down" });
    const canvas = await page.locator("#orbit").elementHandle();
    // With motion on, the world plays its live session, and every tick blends through frames that each draw the
    // whole building again in software GL. The cut needs no live frames, so hold the session still first.
    await page.getByRole("button", { name: "Pause live simulation" }).click();
    await page.locator('.live-dock[aria-busy="false"]').waitFor();
    // Reverse the cut part way down the stairs at a fixed moment, however slowly frames arrive.
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    await pane.locator('.floor-landing [data-step="-1"]').evaluate((el: HTMLElement) => el.click());
    // Sample the 200 ms frame directly. Running every intervening paint stalls software rendering.
    await page.clock.fastForward(200);
    const midway = () =>
      pane.evaluate((el) => ({
        at: Number(el.dataset.floorPosition),
        weights: [...el.querySelectorAll<SVGGElement>(".city-wall-contours g")].map((g) => Number(g.style.opacity)),
      }));
    const seen = await midway();
    assert.ok(seen.at > 3 && seen.at < 4 && seen.weights.length === 2, JSON.stringify(seen));
    await pane.locator('.floor-stepper [data-step="1"]').evaluate((el: HTMLElement) => el.click());
    // Step straight to the end of the 425 ms return cut instead of queueing software GL frames every 16 ms.
    await page.clock.fastForward(500);
    await page.waitForFunction(() =>
      Number.isInteger(Number(document.querySelector<HTMLElement>(".building-pane")?.dataset["floorPosition"])));
    const back = await midway();
    assert.ok(back.at === 4 && back.weights.length === 1, JSON.stringify(back));
    assert.ok(
      seen.weights.every((a) => a > 0 && a < 1) && Math.abs((seen.weights[0] ?? 0) + (seen.weights[1] ?? 0) - 1) < 0.001,
    );
    assert.ok(await stairs.isVisible());
    await pane.locator(".orbit-space").focus();
    await page.keyboard.press("PageDown");
    await page.clock.fastForward(500);
    await page.locator('[data-floor-position="3"] .city-wall-contours g:only-child').waitFor();
    await page.clock.resume();
    assert.equal(await canvas.evaluate((el) => el === document.querySelector("#orbit")), true);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await stairs.click();
    assert.equal(await pane.getAttribute("data-floor-position"), "2");
    assert.equal(await pane.locator(".city-wall-contours g").count(), 1);
    assert.match((await pane.locator(".perimeter").getAttribute("d")) ?? "", /^M.*Z$/);
    const room = buildingLayout(s).floors[0]?.[0];
    assert.ok(room);
    await page.getByLabel("Find a room").selectOption(room.key);
    assert.equal(await pane.getAttribute("data-floor-position"), "0");
    assert.equal(await page.locator("#inspector").getAttribute("data-entity"), room.groupId);
    await page.getByRole("button", { name: "Take stairs up" }).click();
    assert.equal(await page.locator("#inspector").getAttribute("data-entity"), s.rootGroupId);
    assert.equal(await canvas.evaluate((el) => el === document.querySelector("#orbit")), true);
    assert.deepEqual(failures, []);
  },
);

test(
  "street stairs and the building locator keep the same summit floor on the same canvas",
  { skip: !driver, timeout: 45000 },
  async (t) => {
    const browser = await launch();
    t.onTestFinished(() => browser.close());
    const project = summitNeighborhood();
    const team = project.teams.find((g) => g.parentId === "summit-venue");
    assert.ok(team);
    project.teams.push({
      ...team,
      id: "observers",
      name: "Observer delegation",
      mode: "swarm",
      leadId: null,
      shortLabel: "OBS",
    });
    const { page, failures } = await openProject(browser, project, { place: "lakeside", width: 320 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const venue = page.locator('[data-orbit-id="summit-venue"]');
    const roof = await venue.boundingBox();
    assert.ok(roof);
    await page.mouse.click(roof.x + roof.width / 2, roof.y + roof.height * .82);
    const closeInspector = page.getByRole("button", { name: "Close inspector" });
    if (await closeInspector.isVisible()) await closeInspector.click();
    const stairsUp = page.getByRole("button", { name: "Take stairs up" });
    await stairsUp.waitFor({ state: "visible" });
    await page.locator(".floor-landing:visible").waitFor();
    const clipped = await page.locator(".city-toolbar > :visible, .floor-landing:visible").evaluateAll(els =>
      els.filter(el => {
        const r = el.getBoundingClientRect();
        return r.left < 0 || r.right > innerWidth;
      }).map(el => el.textContent));
    assert.deepEqual(clipped, []);
    const canvas = await page.locator("#orbit").elementHandle();
    await stairsUp.click();
    assert.equal(await canvas.evaluate((el) => el === document.querySelector("#orbit")), true);
    await page.getByRole("button", { name: "Open Observer delegation", exact: true }).waitFor({ state: "visible" });
    await choosePlace(page, "summit-venue");
    if (await closeInspector.isVisible()) await closeInspector.click();
    const pane = page.locator('.city-pane[data-city-scope="summit-venue"]');
    assert.equal(await pane.locator(".floor-landing").getByLabel("Building floor").inputValue(), "1");
    await pane.getByRole("button", { name: "Open Observer delegation", exact: true }).waitFor({ state: "visible" });
    assert.ok(await canvas.evaluate(el => el === document.querySelector("#orbit")));
    await pane.getByRole("button", { name: "Take stairs down" }).click();
    assert.equal(await pane.locator(".floor-landing").getByLabel("Building floor").inputValue(), "0");
    // The control selects the floor before its cutaway finishes building. Its room labels arrive with the mesh.
    await pane.locator(".city-room").filter({ hasText: /^Plenary$/ }).waitFor({ state: "attached" });
    assert.ok(await canvas.evaluate(el => el === document.querySelector("#orbit")));
    assert.deepEqual(failures, []);
  },
);

test(
  "all assembly seats are accessible on the office floors, including offline mobile",
  { skip: !driver, timeout: 60000 },
  async (t) => {
    const browser = await launch();
    t.onTestFinished(() => browser.close());
    const s = fiveFloorAssembly();
    const { page, failures } = await openProject(browser, s, { width: 390, software: true }),
      b = buildingLayout(s);
    const chooser = page.locator(".floor-landing").getByLabel("Building floor"),
      all = new Set<string | undefined>();
    assert.equal(await chooser.inputValue(), "4");
    for (const [i, floor] of b.floors.entries()) {
      await chooser.selectOption(String(i));
      assert.equal(await page.locator(".building-pane").getAttribute("data-floor"), String(i + 1));
      await page.locator('[data-floor-position="' + i + '"]').waitFor();
      const ids = await page.locator(".city-resident").evaluateAll((els) => els.map((el) => el.dataset.orbitId));
      assert.deepEqual(new Set(ids), new Set(floor.flatMap((r) => r.people.map((p) => p.id))));
      ids.forEach((id) => all.add(id));
    }
    assert.equal(all.size, s.people.length);
    const room = b.floors[0]?.at(-1), member = room?.people[0];
    assert.ok(room && member);
    const expandHud = page.locator(".v33-hud-expand");
    if (await expandHud.isVisible() && (await expandHud.getAttribute("aria-expanded")) !== "true") await expandHud.click();
    await page.getByLabel("Find a room").selectOption(room.key);
    assert.equal(await page.locator(".building-pane").getAttribute("data-floor"), "1");
    const closeInspector = page.getByRole("button", { name: "Close inspector" }).first();
    if (await closeInspector.isVisible()) await closeInspector.click();
    await page.getByRole("button", { name: "Inspect " + member.name, exact: true }).click();
    assert.equal(await page.locator("#inspector").getAttribute("data-entity"), member.id);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.ok(
      await page.locator("#orbit").evaluate((c: HTMLCanvasElement) =>
        (c.getContext("2d")?.getImageData(c.width / 2, c.height / 2, 1, 1).data[3] ?? 0) > 0),
    );
    assert.deepEqual(failures, []);
  },
);
