import { choosePlace, openPlaceFinder } from "../../../../scripts/place-finder-driver.ts";
import assert from "node:assert/strict";
import { test } from "vitest";
import { gridSociety } from "../../../simulation/cities/index.ts";
import { emptyWorkspace } from "@noopolis/model";
import { launchChrome } from "../../../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../../../scripts/workspace-driver.ts";

declare global { interface Window { originalCityCanvas?: Element } }

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
test("district and house clicks ease on the same split-view canvas and hand back control mid-flight",
  { skip: !driver, timeout: 30000 }, async t => {
    const browser = await launchChrome();
    t.onTestFinished(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1500, height: 940 } });
    const s = gridSociety(12), errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    const url = new URL("../../../../dist/offline.html", import.meta.url);
    url.search = new URLSearchParams({ page: "canvas", project: s.id }).toString();
    url.hash = "split";
    await page.context().setOffline(true);
    await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: s.id, societies: [s] },
      { ["noopolis.view.v2." + s.id]: JSON.stringify({ cityVersion: 2, cityTourSeen: true }) });
    const world = page.locator('[data-pane="world"]');
    await world.locator('.orbit-pane[data-world-layer="meshes"]').waitFor();
    const zoom = async () => Number(await world.locator("[data-zoom]").getAttribute("data-zoom-level"));
    const clock = new Date("2026-03-01T12:00:00Z");
    await page.clock.install({ time: clock });
    await page.clock.pauseAt(new Date(clock.getTime() + 1000));
    const city = world.locator("#orbit");
    await city.evaluate(c => { window.originalCityCanvas = c; });
    await world.locator(".orbit-space").press("Home");
    await page.clock.fastForward(1000);
    const clickNode = (id: string) => world.locator('[data-orbit-id="' + id + '"]').evaluate(button => { if (button instanceof HTMLElement) button.click(); });
    const overview = await zoom();
    await clickNode("north");
    const start = await zoom();
    await page.clock.fastForward(256);
    const middle = await zoom();
    assert.equal(start, overview);
    assert.ok(middle > start, JSON.stringify([start, middle]));
    await clickNode("home-1");
    const redirected = await zoom();
    await page.clock.fastForward(192);
    assert.ok(await zoom() > redirected);
    await world.locator(".orbit-space").press("ArrowRight");
    const interrupted = await zoom();
    await page.clock.fastForward(1000);
    assert.equal(await zoom(), interrupted);
    await choosePlace(world, "east");
    await page.clock.fastForward(80);
    const finder = await openPlaceFinder(world);
    const held = await zoom();
    await page.clock.fastForward(1300);
    await finder.getByRole("combobox").press("Escape");
    assert.equal(await zoom(), held);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await choosePlace(world, "home-2");
    assert.ok(await zoom() > middle);
    // The camera snaps in reduced motion. The furnished floor still prepares over animation frames.
    const interior = world.locator('.city-pane[data-cutaway="home-2"]');
    for (let frame = 0; frame < 120 && !await interior.count(); frame++) await page.clock.fastForward(16);
    assert.equal(await interior.count(), 1);
    assert.equal(new URL(page.url()).searchParams.get("place"), "home-2");
    assert.ok(await city.evaluate(c => c === window.originalCityCanvas));
    assert.deepEqual(errors, []);
  });
