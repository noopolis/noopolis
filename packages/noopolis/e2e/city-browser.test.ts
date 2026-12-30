import { choosePlace } from "@noopolis/builder/drivers/place-finder";
import assert from "node:assert/strict";
import { test } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { Page } from "playwright-core";
import { startNoopolis } from "../server/server.ts";
import type { Society, Team } from "@noopolis/model";
import { closed, driver, launch } from "./browser.ts";
import { openWithWorkspace } from "@noopolis/builder/drivers/workspace";
import { gridSociety } from "@noopolis/builder/cities";
import { FORMAT, STORAGE, emptyWorkspace } from "@noopolis/model";
import { cityLayout } from "@noopolis/builder/worlds";
import { cityCamera, placeAt, streetMesh } from "@noopolis/builder/worlds/manifest";

// The builder's JavaScript signatures, narrowed to what this test passes.
interface Point { x: number; y: number }
interface Camera { project(at: number[]): Point }
interface Resident { id: string; teamIds: string[]; householdRole?: string }
interface Place { id: string; anchor: number[]; members: Resident[]; plan: { floors: { people: Resident[] }[][] } }
interface City { bounds: unknown; places: Map<string, Place> }
const layout = cityLayout as (society: Parameters<typeof cityLayout>[0]) => ReturnType<typeof cityLayout> & City;
const camera = cityCamera as (bounds: unknown, height: number, view: object, width: number, depth: number) => Camera;
const pick = placeAt as (mesh: unknown, view: Camera, x: number, y: number) => string | null;
type Marked = Window & { firstCityCanvas?: Element | null };
const settle = (p: Page) =>
  p.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
function placed(city: City, id: string): Place {
  const place = city.places.get(id);
  assert.ok(place, id + " is in the city");
  return place;
}

test(
  "the city opens from a saved design, and a resident can be followed through a real door to the right floor",
  { skip: !driver, timeout: 100000 },
  async (t) => {
    const dir = await mkdtemp(path.join(tmpdir(), "noopolis-city-"));
    t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
    const s = gridSociety(3) as Society;
    await writeFile(path.join(dir, "noopolis.json"), JSON.stringify({ format: FORMAT, society: s }));
    const { server, url } = await startNoopolis({ folder: dir });
    const browser = await launch();
    t.onTestFinished(async () => {
      await browser.close();
      await closed(server);
    });
    // Reduced motion opens the live session paused at its first tick, so residents stay where the
    // saved design seats them however long a slow runner takes to reach each step.
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" }),
      errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(new URL("canvas?project=" + s.id, url).href);
    await page.locator(".city-pane").waitFor();
    const text = () => page.locator(".map-title p").first().innerText();
    const expectedSummary = await text();
    // A grid of three households has no park (gridSociety places parks from four households up).
    assert.match(expectedSummary, /^3 homes · 1 school · \d+ workplaces · 10 residents$/);
    await choosePlace(page, "north");
    await page.locator('[data-city-scope="north"] .city-building:visible').first().waitFor();
    assert.equal(await text(), expectedSummary);
    const space = page.locator(".orbit-space");
    await space.focus();
    await page.keyboard.press("Backspace");
    await page.locator('[data-city-scope="' + s.id + '"]').waitFor();
    const rect = await space.boundingBox();
    assert.ok(rect);
    const city = layout(s),
      mesh = streetMesh(city);
    const view = camera(
      city.bounds,
      5.1,
      { yaw: -0.65, tilt: 0.64, zoom: 1, orbitPan: { x: 0, y: 0 } },
      rect.width,
      rect.height,
    );
    const home = placed(city, "home-1"),
      at = view.project(home.anchor);
    const separation = () =>
      page.evaluate(() => {
        const x = (id: string) => {
          const r = document.querySelector('[data-orbit-id="' + id + '"]')?.getBoundingClientRect();
          return r ? r.x + r.width / 2 : NaN;
        };
        return x("north-school") - x("north-press");
      });
    const before = await separation();
    assert.equal(await space.getAttribute("data-mode"), "pan");
    await page.getByRole("button", { name: "Orbit", exact: true }).click();
    const edge = rect.x + rect.width - 60, mid = rect.y + rect.height * 0.55;
    await page.mouse.move(edge, mid);
    await page.mouse.down();
    await page.mouse.move(edge + 18, mid, { steps: 3 });
    await page.mouse.up();
    assert.ok(
      Math.abs((await separation()) - before) > 4,
      "dragging right rotates the buildings in perspective",
    );
    await page.getByRole("button", { name: "Fit view", exact: true }).first().click();
    const originalUrl = page.url();
    await page.evaluate(() => ((window as Marked).firstCityCanvas = document.querySelector("#orbit")));
    await page.mouse.move(rect.x + at.x, rect.y + at.y + 6);
    const wheelAtHome = async (delta: number, steps: number) => {
      // Start with a real wheel event. Send the remaining notches in one burst so software
      // rendering need not paint an intermediate view for every notch.
      await page.mouse.wheel(0, delta);
      await page.evaluate(({ x, y, delta, steps }) => {
        for (let i = 1; i < steps; i++) {
          const target = document.elementFromPoint(x, y);
          if (!target || target.dispatchEvent(new WheelEvent("wheel", {
            clientX: x, clientY: y, deltaY: delta, bubbles: true, cancelable: true,
          }))) throw Error("City did not handle wheel input");
        }
      }, { x: rect.x + at.x, y: rect.y + at.y + 6, delta, steps });
      await settle(page);
    };
    await wheelAtHome(-125, 30);
    assert.ok(
      await page.evaluate(() => document.querySelector("#orbit") === (window as Marked).firstCityCanvas),
      "wheel keeps the same city canvas",
    );
    assert.equal(page.url(), originalUrl);
    assert.ok(Number(await page.locator("[data-zoom]").getAttribute("data-zoom-level")) > 100);
    assert.equal(await page.locator(".city-pane").getAttribute("data-cutaway"), "");
    assert.equal(await page.locator(".city-pane").getAttribute("data-cut-depth"), "0");
    assert.equal(await text(), expectedSummary);
    assert.equal(await page.locator(".city-resident").count(), 0);
    await wheelAtHome(125, 30);
    assert.equal(await page.locator(".city-pane").getAttribute("data-cut-depth"), "0");
    await page.getByRole("button", { name: "Fit view", exact: true }).first().click();
    let picked = false;
    for (const dx of [0, -6, 6, -12, 12])
      for (const dy of [5, 9, 12, 16]) {
        if (picked || pick(mesh, view, at.x + dx, at.y + dy) !== home.id) continue;
        const x = rect.x + at.x + dx,
          y = rect.y + at.y + dy;
        if (await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest("button"), [x, y] as const))
          continue;
        await page.mouse.click(x, y);
        picked = true;
      }
    assert.ok(picked, "picked real roof geometry independently of a label");
    await page.locator('[data-city-scope="home-1"]').waitFor();
    await page.locator(`.city-pane[data-cutaway="${home.id}"]`).waitFor();
    assert.equal(await page.locator(".city-pane").getAttribute("data-cutaway"), home.id);
    assert.ok(Number(await page.locator(".city-pane").getAttribute("data-cut-depth")) > 0.95);
    assert.equal(await page.locator(".city-resident").count(), 3);
    assert.equal(await text(), "3 residents · 2 bedrooms · 1 floor");
    await page.locator(".city-room").first().waitFor({ state: "attached" });
    assert.equal(
      await page
        .locator(".city-room")
        .evaluateAll((els: Element[]) => els.filter((e) => e.textContent === "Child’s room").length),
      1,
    );
    const child = home.members.find((p) => p.householdRole === "child");
    assert.ok(child);
    const person = page.locator('.city-resident[data-orbit-id="' + child.id + '"]');
    await person.click();
    assert.equal(await page.locator("#inspector").getAttribute("data-entity"), child.id);
    await page.locator('#inspector [data-action="select"][data-id="north-school"]').click();
    assert.equal(await page.locator(".city-pane").getAttribute("data-city-scope"), "north-school");
    await page.locator('[data-cutaway="north-school"] .city-resident.chosen').waitFor({ state: "attached" });
    assert.equal(await page.locator(".city-resident.chosen").getAttribute("data-orbit-id"), child.id);
    await page.getByRole("button", { name: "Floor plan", exact: true }).click();
    assert.equal(await space.getAttribute("data-mode"), "pan");
    await page.locator('#inspector [data-action="select"][data-id="home-1"]').click();
    await page.locator('[data-cutaway="home-1"] .city-resident.chosen').waitFor({ state: "attached" });
    assert.equal(await page.locator(".city-resident.chosen").getAttribute("data-orbit-id"), child.id);
    assert.equal(await space.getAttribute("data-mode"), "orbit");
    await page.locator(".v33-interior-exit").click();
    await page.getByRole("button", { name: "Fit view", exact: true }).first().click();
    // V33 adds to the world from Find's Add to world.
    await page.locator(".v33-tools-bar").getByRole("button", { name: "Find", exact: true }).click();
    await page.getByRole("button", { name: "Add to world", exact: true }).click();
    await page.locator('[data-pane="world"] [data-zoom-level="100"]').waitFor();
    await page.getByRole("tab", { name: "Families", exact: true }).click();
    const family = page.getByRole("button", { name: /Lumen household/ });
    const targetArea = await space.boundingBox();
    assert.ok(targetArea);
    const streetCamera = camera(
      city.bounds,
      5.1,
      { yaw: -0.65, tilt: 0.64, zoom: 1, orbitPan: { x: 0, y: 0 } },
      targetArea.width,
      targetArea.height,
    );
    const street = streetCamera.project([0, 0.3, -2]);
    assert.equal(pick(mesh, streetCamera, street.x, street.y), "north");
    await family.dragTo(space, { targetPosition: { x: street.x, y: street.y } });
    const insertedParent = await page.evaluate(
      (key: string) =>
        (JSON.parse(localStorage.getItem(key) ?? "null") as { societies: { teams: Team[] }[] })
          .societies[0]?.teams.find((t) => t.name === "Lumen household")?.parentId,
      STORAGE as string,
    );
    assert.equal(insertedParent, "north");
    assert.equal(await page.locator(".canvas-heading").innerText(), "Lumen household");
    assert.equal(await text(), "4 residents · 3 bedrooms · 1 floor");
    // The camera lands on the new household and opens its floor; its sheet lists the residents, who move about inside.
    await page.locator('.orbit-pane[data-cutaway^="lumen-household"]').waitFor({ state: "attached" });
    await page.locator("#inspector").getByRole("button", { name: /^Residents/ }).click();
    await page.locator('#inspector [data-action="select"]').filter({ hasText: "Household member" }).first().click();
    // The V33 person sheet keeps the age group with the identity the agent is configured with.
    await page.locator("#inspector").getByRole("button", { name: /^Configure / }).click();
    await page.locator("#inspector").getByRole("button", { name: /^Identity/ }).click();
    await page.getByLabel("Age group").selectOption("child");
    assert.equal(await text(), "4 residents · 4 bedrooms · 2 floors");
    await page.reload();
    await page.locator(".city-pane").waitFor();
    assert.equal(await text(), "4 residents · 4 bedrooms · 2 floors");
    await page.getByRole("button", { name: "Team graph", exact: true }).click();
    await page.locator(".viewport").waitFor();
    await page.getByRole("button", { name: "World", exact: true }).click();
    await page.getByRole("button", { name: "Fit view", exact: true }).first().click();
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 740 });
      await choosePlace(page, "north-press");
      await settle(page);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      // V33 keeps the world's tools in the toolbar under the header (Find, Build and Measure, or the Building bar).
      const toolbar = await page.locator(".v33-tools-host").boundingBox();
      assert.ok(toolbar && toolbar.x >= 0 && toolbar.x + toolbar.width <= width);
    }

    await page.close();
    const offline = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
    const requests: string[] = [];
    offline.on("request", (r) => {
      if (/^https?:/.test(r.url())) requests.push(r.url());
    });
    offline.on("pageerror", (e) => errors.push(e.message));
    const full = gridSociety() as Society;
    // Ensure a multi-floor workplace (24 staff, 16 to a floor -> 2 floors) to test floor-switching from the inspector.
    for (const person of full.people.slice(0, 24)) {
      if (!person.teamIds.includes("north-school")) person.teamIds = [person.teamIds[0]!, "north-school"];
    }
    const work = placed(layout(full), "north-school"),
      worker = work.plan.floors[1]?.[0]?.people[0];
    assert.ok(worker);
    await offline.addInitScript(
      () => {
        // The same scene must be selectable on a device without WebGL.
        const context = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, type: string, ...args: unknown[]) => RenderingContext | null;
        HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...args: unknown[]) {
          return /^webgl/.test(type) ? null : context.call(this, type, ...args);
        } as typeof HTMLCanvasElement.prototype.getContext;
      },
    );
    const file = pathToFileURL(createRequire(import.meta.url).resolve("@noopolis/builder/dist/offline.html"));
    file.searchParams.set("page", "canvas");
    file.searchParams.set("place", worker.teamIds[0] ?? "");
    file.hash = "city";
    await openWithWorkspace(offline, file.href, { ...emptyWorkspace(), active: full.id, societies: [full] });
    await offline.locator('.city-resident[data-orbit-id="' + worker.id + '"]').click();
    await offline.locator('#inspector [data-action="select"][data-id="north-school"]').click();
    await offline.locator('[data-cutaway="north-school"] .city-resident.chosen').waitFor({ state: "attached" });
    assert.equal(await offline.locator(".floor-landing").getByLabel("Building floor").inputValue(), "1");
    assert.equal(await offline.locator(".city-resident.chosen").getAttribute("data-orbit-id"), worker.id);
    assert.equal(await offline.locator(".city-resident").count(), work.plan.floors[1]!.flatMap((r) => r.people).length);
    const occupancy = await offline.locator("#orbit").evaluate((c: HTMLCanvasElement) => {
      const pixels = c.getContext("2d")?.getImageData(0, 0, c.width, c.height).data ?? [];
      let n = 0;
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) n++;
      return n / (pixels.length / 4);
    });
    assert.ok(occupancy > 0.04 && occupancy < 0.95);
    await offline.evaluate(
      ({ key, id }: { key: string; id: string }) => {
        const sessionKey = "noopolis.view.v2." + key;
        const old = {
          view: "3d",
          focus: id,
          selected: id,
          cityFloor: 1,
          cityVersion: 1,
          zoom: 2.8,
          orbitPan: { x: 300, y: 450 },
        };
        window.addEventListener("pagehide", () => sessionStorage.setItem(sessionKey, JSON.stringify(old)), {
          once: true,
        });
        history.replaceState(null, "", location.pathname + "?page=canvas&project=" + key + "#city");
      },
      { key: full.id, id: work.id },
    );
    await offline.reload();
    assert.equal(await offline.locator(".city-pane").getAttribute("data-city-scope"), work.id);
    assert.equal(await offline.locator(".floor-landing").getByLabel("Building floor").inputValue(), "1");
    assert.ok(Number(await offline.locator("[data-zoom]").getAttribute("data-zoom-level")) > 100);
    // A V33 phone shows no camera row; the map itself fits the view on Home, as on every screen.
    await offline.locator(".orbit-space").first().focus();
    await offline.keyboard.press("Home");
    await offline.locator('[data-zoom-level="100"]').waitFor({ state: "attached" });
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
  },
);
