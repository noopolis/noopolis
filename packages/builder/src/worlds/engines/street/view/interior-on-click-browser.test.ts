import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import { amsterdamSociety } from "../../../../simulation/cities/index.ts";
import { summitNeighborhood } from "../../../../simulation/catalog/summit-neighborhood-test-support.ts";
import { driver, launchChrome as launch } from "../../../../../scripts/chrome-driver.ts";
import { choosePlace, openPlaceFinder } from "../../../../../scripts/place-finder-driver.ts";
import { painted, wheelUntil } from "../../../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";

const options = { skip: !driver, timeout: 60000 };

test("zooming to the closest level on a place keeps data-cutaway empty; click, Enter and panel open it; Escape, button and outside click close it",
  options, async (t) => {
    const browser = await launch();
    t.onTestFinished(() => browser.close());
    const project = summitNeighborhood();
    const page = await browser.newPage({ viewport: { width: 1360, height: 860 }, reducedMotion: "reduce", offline: true });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const url = new URL("../../../../../dist/offline.html?page=canvas&project=" + project.id + "#city", import.meta.url);
    await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });

    const pane = page.locator(".city-pane");
    await choosePlace(page, "lakeside");
    await page.locator('.city-pane[data-city-scope="lakeside"]').waitFor();
    const houseLabel = page.getByRole("button", { name: "Open Quill household", exact: true });
    const box = await houseLabel.boundingBox();
    assert.ok(box);
    const hitX = box.x + box.width / 2;
    const hitY = box.y + box.height * 0.85;
    await page.mouse.move(hitX, hitY);

    // Zoom all the way in to the maximum zoom cap.
    let previousZoom = -1;
    let plateau = 0;
    await wheelUntil(page, -240, async () => {
      const current = Number(await page.locator("[data-zoom]").getAttribute("data-zoom-level"));
      plateau = current === previousZoom ? plateau + 1 : 0;
      previousZoom = current;
      return plateau >= 2;
    }, 60);
    assert.ok(previousZoom >= 400, "reached close zoom (" + previousZoom + "%)");
    assert.equal(await pane.getAttribute("data-cutaway"), "", "closest zoom keeps data-cutaway empty");
    assert.equal(await pane.getAttribute("data-cut-depth"), "0");

    // Clicking the zoomed-in building opens its interior.
    await page.mouse.click(hitX, hitY);
    await page.locator('.city-pane[data-cutaway="quill-household"]').waitFor();
    assert.equal(await pane.getAttribute("data-cut-depth"), "1");
    const closeControl = pane.getByRole("button", { name: "Close interior", exact: true });
    await closeControl.waitFor({ state: "visible" });

    // Escape closes the interior and leaves the exterior view in place.
    await page.keyboard.press("Escape");
    await painted(page);
    assert.equal(await pane.getAttribute("data-cutaway"), "");
    assert.equal(await pane.getAttribute("data-cut-depth"), "0");
    assert.equal(await closeControl.isVisible(), false);

    // Inspector panel "Show interior" opens it again, and the close control closes it.
    await page.locator("#inspector").getByRole("button", { name: "Show interior", exact: true }).click();
    await page.locator('.city-pane[data-cutaway="quill-household"]').waitFor();
    assert.equal(await pane.getAttribute("data-cut-depth"), "1");
    // Escape closes only the top thing: an open dropdown in the panel closes, and the interior stays open.
    const leader = page.locator("#inspector").getByRole("combobox", { name: "Leader", exact: true });
    await leader.click();
    await page.waitForFunction(() => document.querySelector('#inspector select[aria-label="Leader"]')?.matches(":open"));
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector('#inspector select[aria-label="Leader"]')?.matches(":open"));
    await painted(page);
    assert.equal(await pane.getAttribute("data-cutaway"), "quill-household");
    assert.equal(await closeControl.isVisible(), true);
    await closeControl.click();
    // Closing flies out to frame the neighbourhood, the interior fading as it goes.
    await page.locator('.city-pane[data-cutaway=""]').waitFor();
    await page.locator(".orbit-pane:not([data-camera-transition])").waitFor();
    assert.equal(await pane.getAttribute("data-cut-depth"), "0");

    // Reframe Lakeside, press Enter on the building button to open, then click outside to close.
    await page.getByRole("button", { name: "Fit view", exact: true }).first().click();
    await choosePlace(page, "lakeside");
    await houseLabel.press("Enter");
    await page.locator('.city-pane[data-cutaway="quill-household"]').waitFor();
    const spaceBox = await pane.locator(".orbit-space").boundingBox();
    assert.ok(spaceBox);
    await page.mouse.click(spaceBox.x + 120, spaceBox.y + spaceBox.height - 120);
    await painted(page);
    assert.equal(await pane.getAttribute("data-cutaway"), "");
    assert.equal(await pane.getAttribute("data-cut-depth"), "0");
    assert.deepEqual(errors, []);
  });

test("Amsterdam Oude Kerk stays outside at closest zoom, opens on click and closes on Escape",
  options, async (t) => {
    const browser = await launch();
    t.onTestFinished(() => browser.close());
    const project = amsterdamSociety();
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce", offline: true });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const url = new URL("../../../../../dist/offline.html?page=canvas&project=" + project.id + "#world", import.meta.url);
    await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });

    const pane = page.locator(".orbit-pane");
    await page.locator(".orbit-pane[data-live-tick]").waitFor();
    const church = page.getByRole("button", { name: "Open Oude Kerk", exact: true });
    await church.waitFor();
    const box = await church.boundingBox();
    assert.ok(box);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height + 6);

    let previousZoom = -1;
    let plateau = 0;
    await wheelUntil(page, -240, async () => {
      const current = Number(await page.locator("[data-zoom]").getAttribute("data-zoom-level"));
      plateau = current === previousZoom ? plateau + 1 : 0;
      previousZoom = current;
      return plateau >= 2;
    }, 60);
    assert.ok(previousZoom >= 300, "zoomed close onto Oude Kerk (" + previousZoom + "%)");
    assert.equal(await pane.getAttribute("data-cutaway"), "");
    assert.equal(await pane.getAttribute("data-cut-depth"), "0");

    const zoomedBox = await church.boundingBox();
    assert.ok(zoomedBox);
    await page.mouse.click(zoomedBox.x + zoomedBox.width / 2, zoomedBox.y + zoomedBox.height + 60);
    await page.locator('.orbit-pane[data-cutaway="oude-kerk"]').waitFor();
    assert.equal(await pane.getAttribute("data-cut-depth"), "1");

    await page.keyboard.press("Escape");
    await painted(page);
    assert.equal(await pane.getAttribute("data-cutaway"), "");
    assert.equal(await pane.getAttribute("data-cut-depth"), "0");
    assert.deepEqual(errors, []);
  });

test("following an agent indoors opens their building cutaway automatically and restores cleanly",
  options, async (t) => {
    const browser = await launch();
    t.onTestFinished(() => browser.close());
    const project = summitNeighborhood();
    const page = await browser.newPage({ viewport: { width: 1360, height: 860 }, reducedMotion: "reduce", offline: true });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const url = new URL("../../../../../dist/offline.html?page=canvas&project=" + project.id + "#city", import.meta.url);
    await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });

    const pane = page.locator(".city-pane");
    await page.locator(".city-pane[data-live-tick]").waitFor();
    const person = project.people.find((p) => p.id === "pip-8");
    assert.ok(person);
    const finder = await openPlaceFinder(pane);
    await finder.getByRole("combobox").fill(person.name);
    await finder.getByRole("button", { name: "Follow " + person.name, exact: true }).click();
    await page.locator('.city-pane[data-following="pip-8"]').waitFor();
    await painted(page);

    assert.ok(await pane.getAttribute("data-cutaway"), "following indoors opens the cutaway automatically");
    assert.equal(await pane.getAttribute("data-cut-depth"), "1");
    const hint = pane.getByRole("button", { name: person.name + " is inside: show interior", exact: true });
    assert.equal(await hint.isVisible(), false);

    // First Escape closes the interior while keeping follow active and showing the reopen hint.
    await page.keyboard.press("Escape");
    await painted(page);
    assert.equal(await pane.getAttribute("data-cutaway"), "");
    assert.equal(await pane.getAttribute("data-following"), "pip-8");
    await hint.waitFor({ state: "visible" });

    // Clicking the hint reopens the interior.
    await hint.click();
    await painted(page);
    assert.ok(await pane.getAttribute("data-cutaway"), "clicking the hint reopens the interior");
    assert.equal(await pane.getAttribute("data-cut-depth"), "1");

    // Stopping follow restores the building exterior cleanly.
    await pane.getByRole("button", { name: "Stop following " + person.name, exact: true }).click();
    await painted(page);
    assert.equal(await pane.getAttribute("data-following"), null);
    assert.equal(await pane.getAttribute("data-cutaway"), "");
    assert.equal(await pane.getAttribute("data-cut-depth"), "0");
    assert.deepEqual(errors, []);
  });
