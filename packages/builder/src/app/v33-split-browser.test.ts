// The V33 Split (Design Board V33 split moves): the world frames the Team graph overview's places and shows their pins
// in the part of the world the graph leaves clear; a first press on a graph place marks its pin without opening a sheet;
// the playback bar runs under both panes; on desktop the minimap gives way to the map credit's box. On narrow phones
// the header keeps Export and Settings whole, 44px and working in every map view.
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser } from "playwright-core";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { registryDocument } from "../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../scripts/workspace-driver.ts";

const DEVICES = [
  // A phone's Split graph shows the household only.
  { name: "desktop", width: 1440, height: 900, touch: false, press: "Herengracht Guild Bank" },
  { name: "phone", width: 390, height: 844, touch: true, press: "De Vries household" },
] as const;
const PINS = ["De Vries household", "Herengracht Guild Bank", "Stadhuis op de Dam"];

describe.skipIf(!driver)("V33 Split", () => {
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

  test("the world frames the overview's pins beside the graph, follows its first press and runs the bar under both", { timeout: 240_000 }, async () => {
    const amsterdam = validateSociety(registryDocument("society/amsterdam"));
    for (const device of DEVICES) {
      const page = await browser.newPage({
        viewport: { width: device.width, height: device.height }, deviceScaleFactor: 1, reducedMotion: "reduce",
        hasTouch: device.touch, isMobile: device.touch,
      });
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(err.message));
      try {
        await openWithWorkspace(page, `${site.origin}canvas/?project=${amsterdam.id}#world`, { ...emptyWorkspace(), active: amsterdam.id, societies: [amsterdam] });
        await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 60_000 });
        await page.getByRole("group", { name: "Workspace view" }).getByRole("button", { name: "Split" }).click();
        await page.locator('.editor-deck[data-view="split"]').waitFor();
        await page.locator(".city-building.pinned").nth(PINS.length - 1).waitFor();
        // Each pin is drawn whole inside the world the graph leaves clear, its name on one line.
        const pins = await page.evaluate(() => {
          const world = document.querySelector('[data-pane="world"]')!.getBoundingClientRect();
          const graph = document.querySelector('[data-pane="canvas"]')!.getBoundingClientRect();
          const clear = graph.left < world.right - 1 ? graph.top : world.bottom;
          return [...document.querySelectorAll<HTMLElement>(".city-building.pinned")].map((pin) => {
            const r = pin.getBoundingClientRect(), name = pin.querySelector("span")!;
            return { name: pin.textContent, shown: getComputedStyle(pin).opacity === "1" && pin.checkVisibility(),
              inside: r.left >= world.left && r.right <= world.right && r.top >= world.top && r.bottom <= clear,
              whole: name.scrollWidth <= name.clientWidth };
          });
        });
        assert.deepEqual(pins.map((pin) => pin.name).sort(), [...PINS].sort(), `${device.name}: the overview's places are pinned`);
        for (const pin of pins) assert.deepEqual(pin, { ...pin, shown: true, inside: true, whole: true }, `${device.name}: ${pin.name}`);
        const layout = await page.evaluate(() => {
          const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();
          return { strip: box(".live-strip")!.right, deck: box(".editor-deck")!.right, graph: box('[data-pane="canvas"]')!.left,
            minimap: !!document.querySelector(".map-dock .city-minimap")?.checkVisibility(),
            credit: !!document.querySelector(".v33-osm-credit")?.checkVisibility() };
        });
        assert.ok(layout.credit, `${device.name}: the map credit shows`);
        if (device.name === "desktop") {
          assert.ok(layout.strip > layout.graph + 200 && layout.deck - layout.strip <= 17, `${device.name}: the bar runs under the graph`);
          assert.equal(layout.minimap, false, `${device.name}: no minimap in Split`);
        }
        // A first press on a graph place chooses it: its pin turns, and no sheet covers either pane.
        await page.locator("[data-graph-overview]").getByRole("button", { name: "Inspect " + device.press, exact: false }).first().click();
        await page.locator(".city-building.chosen", { hasText: device.press }).waitFor();
        assert.equal(await page.locator(".inspector").filter({ visible: true }).count(), 0, `${device.name}: no inspector opens`);
        assert.deepEqual(errors, [], `${device.name}: no page errors`);
      } finally {
        await page.close();
      }
    }
  });

  test("a narrow phone header keeps Export and Settings whole, 44px and working in World, Team graph and Split", { timeout: 240_000 }, async () => {
    const amsterdam = validateSociety(registryDocument("society/amsterdam"));
    for (const [width, height] of [[320, 568], [390, 844]] as const) {
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: "reduce", hasTouch: true, isMobile: true });
      try {
        await openWithWorkspace(page, `${site.origin}canvas/?project=${amsterdam.id}#world`, { ...emptyWorkspace(), active: amsterdam.id, societies: [amsterdam] });
        await page.locator('.orbit-pane[data-world-layer="meshes"]').waitFor({ timeout: 60_000 });
        for (const [view, deck] of [["World", "3d"], ["Team graph", "map"], ["Split", "split"]] as const) {
          await page.getByRole("group", { name: "Workspace view" }).getByRole("button", { name: view, exact: true }).click();
          await page.locator(`.editor-deck[data-view="${deck}"]`).waitFor();
          const at = `${width}px ${view}`;
          const boxes = await page.evaluate(() => [".v33-export-btn", ".v33-settings-btn"].map((selector) => {
            const el = document.querySelector(selector)!, r = el.getBoundingClientRect();
            return { selector, inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0, size: Math.min(r.width, r.height),
              hit: el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) };
          }));
          for (const box of boxes) assert.deepEqual(box, { ...box, inside: true, hit: true }, `${at}: ${box.selector}`);
          for (const box of boxes) assert.ok(box.size >= 44, `${at}: ${box.selector} is a 44px target`);
          await page.getByRole("button", { name: "Export", exact: true }).click();
          await page.getByRole("dialog", { name: /^Export / }).getByRole("button", { name: "Close export" }).click();
          await page.getByRole("button", { name: "App settings", exact: true }).click();
          const settings = page.locator("dialog[open]");
          await settings.getByRole("heading", { name: "Settings" }).waitFor();
          await settings.getByRole("button", { name: "Done" }).click();
          await settings.waitFor({ state: "detached" });
        }
      } finally {
        await page.close();
      }
    }
  });
});
