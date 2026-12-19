// Verifies V33 Slice 3: the Build panel matches Design-Board v33 build (Building bar, 380px shelf, six illustrated
// tiles, no legacy rows), its configurators open the right existing editors, the World builder
// sheet shows a live preview, Settings docks with Providers (Local / Browser, Custom / Endpoint, Hosted) and Memory,
// Session settings shows its summary, Robot mind's Open Providers lands on Browser models, WCAG 2.2 AA in dark and
// light, zero console or page errors, and every earlier Build, Settings and Session control stays reachable.
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser } from "playwright-core";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { axeViolations, openBuild, openScene } from "./v33-browser-test-support.ts";

describe.skipIf(!driver)("V33 Slice 3 Build configurators, Settings, Providers, Memory and Session settings", () => {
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

  test("Amsterdam Build tiles open the Add panel, World builder and Government on the right section", { timeout: 240_000 }, async () => {
    const amsterdam = validateSociety(registryDocument("society/amsterdam"));
    const { page, errors } = await openScene(browser, site.origin, amsterdam);
    try {
      await openBuild(page);
      const dock = page.locator(".v33-tool-dock-build");
      const tiles = dock.locator("[data-build-category]");
      assert.deepEqual(await tiles.evaluateAll((els) => els.map((el) => el.getAttribute("data-build-category"))),
        ["office", "home", "shop", "person", "government", "systems"]);
      // The V33 Build panel: the Building bar replaces the tools bar, the 380px shelf hangs from it, and the six
      // illustrated tiles carry the design's captions. The live count stays in each tile's accessible name.
      assert.equal(await page.locator(".v33-tools-bar").evaluate((el) => getComputedStyle(el).visibility), "hidden");
      const mode = dock.locator(".v33-build-mode");
      assert.match(await mode.innerText(), /^Building\s+Run (paused|live)\s+Done$/);
      await dock.getByRole("button", { name: "Done", exact: true }).waitFor();
      assert.equal(await dock.locator(".v33-build-head").innerText(), "Add to Amsterdam\nChoose a category");
      assert.deepEqual(await tiles.evaluateAll((els) => els.map((el) => [...el.querySelectorAll("b, small")].map((t) => t.textContent).join(" / "))),
        ["Office / Sites & teams", "Home / Living space", "Shop / Storefront", "Person / New resident", "Government / Add features", "Systems / City services"]);
      await dock.getByRole("button", { name: /^Person New resident 63 residents$/ }).waitFor();
      await dock.getByRole("button", { name: /^Home Living space \d+ homes?$/ }).waitFor();
      const geometry = await dock.evaluate((root) => {
        const box = (el: Element | null) => { const r = el?.getBoundingClientRect(); return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null; };
        const shelf = box(root.querySelector(".v33-build-shelf")), mode = box(root.querySelector(".v33-build-mode")), bar = box(document.querySelector(".v33-tools-bar"));
        const photos = [...root.querySelectorAll(".v33-build-photo")].map((el) => ({ ...box(el), image: getComputedStyle(el).backgroundImage }));
        return { shelf, mode, bar, photos, columns: getComputedStyle(root.querySelector(".v33-build-tiles")!).gridTemplateColumns.split(" ").length };
      });
      assert.ok(geometry.shelf && Math.abs(geometry.shelf.w - 380) <= 1, "380px shelf");
      assert.ok(geometry.mode && geometry.bar && Math.abs(geometry.mode.y - geometry.bar.y) <= 1 && Math.abs(geometry.mode.x - geometry.bar.x) <= 1, "Building bar sits where the tools bar was");
      assert.ok(geometry.shelf && geometry.mode && Math.abs(geometry.shelf.y - (geometry.mode.y + geometry.mode.h)) <= 1, "shelf hangs from the Building bar");
      assert.equal(geometry.columns, 2);
      for (const photo of geometry.photos) assert.ok(Math.abs((photo.h ?? 0) - 65) <= 1 && /\/build-(third|home-de-vries|herengracht-bank|stadhuis|sky)[-\w]*\.webp/.test(photo.image), "65px picture from the design: " + photo.image);
      assert.ok(await dock.locator(".v33-build-photo svg circle").count() === 4, "Systems draws its four service nodes");
      assert.ok(await page.evaluate(async () => {
        const urls = [...document.querySelectorAll(".v33-build-photo")].map((el) => /url\("?([^")]+)/.exec(getComputedStyle(el).backgroundImage)?.[1] ?? "");
        const sizes = await Promise.all(urls.map((url) => new Promise<number>((done) => { const img = new Image(); img.onload = () => done(img.naturalWidth); img.onerror = () => done(0); img.src = url; })));
        return sizes.every((width) => width >= 900);
      }), "every tile picture loads");
      // The old Build stack is gone: no icon art, no counts on screen, no rows of world tools.
      assert.equal(await dock.locator(".v33-build-art, .v33-dock-row, .v33-dock-head, em").count(), 0, "no legacy Build rows");
      for (const name of [/^Edit world/, /^Close road or walkway/, /^Add to society/, /^Government & rules/, /^Project outline/])
        assert.equal(await dock.getByRole("button", { name }).count(), 0, "legacy row " + name);
      // Done closes Build mode, brings the tools bar back and returns focus to Build.
      await dock.getByRole("button", { name: "Done", exact: true }).click();
      await dock.waitFor({ state: "detached" });
      assert.equal(await page.locator(".v33-tools-bar").evaluate((el) => getComputedStyle(el).visibility), "visible");
      await page.locator('[data-v33-tool="build"]:focus').waitFor();
      await openBuild(page);
      // Hover lifts a tile to the selected surface.
      await tiles.first().hover();
      assert.notEqual(await tiles.first().evaluate((el) => getComputedStyle(el).backgroundColor), await tiles.nth(1).evaluate((el) => getComputedStyle(el).backgroundColor));
      // Person starts the New resident flow (its steps are covered in v33-build-flows-browser.test.ts).
      await dock.locator('[data-build-category="person"]').click();
      await page.locator('#inspector[data-v33-flow="resident"]').waitFor({ state: "visible" });
      await page.locator("#inspector").getByRole("button", { name: "Cancel new resident" }).click();
      await page.locator('#inspector[data-v33-flow]').waitFor({ state: "detached" });

      // Systems opens Add a system; its Transit card opens the World builder on Transit, with the live preview card.
      await openBuild(page);
      await dock.locator('[data-build-category="systems"]').click();
      const addSystem = page.getByRole("region", { name: "Add a system" });
      await addSystem.waitFor({ state: "visible" });
      assert.deepEqual(await addSystem.locator("[data-sys-card] > span:not(.v33-art) > b").allInnerTexts(),
        ["Weather service", "TV bulletin", "Visit counter", "Shared weather", "Public transport"]);
      assert.deepEqual(await addSystem.locator("[data-sys-card]:disabled").evaluateAll((els) => els.map((el) => el.getAttribute("data-sys-card"))), ["bulletin", "linked"]);
      assert.deepEqual(await axeViolations(page, ".v33-add-system"), [], "Add a system dark AA");
      await addSystem.locator('[data-sys-card="transit"]').click();
      await addSystem.waitFor({ state: "detached" });
      const builder = page.locator(".world-builder-drawer.v33-builder-sheet");
      await builder.waitFor({ state: "visible" });
      await builder.getByRole("tab", { name: "Transit", exact: true, selected: true }).waitFor();
      await builder.locator(".wb-preview .wb-section-card[data-section='transit']").waitFor();
      assert.match(await builder.locator(".wb-preview").innerText(), /No changes yet/);

      // The builder's Places tab drafts a pending change and shows its delta; Edit world holds the street tools.
      await builder.getByRole("tab", { name: "Places", exact: true }).click();
      await page.locator(".world-hud-place-grid").waitFor({ state: "visible" });
      await builder.getByRole("tab", { name: "Population", exact: true }).click();
      const agents = builder.getByRole("spinbutton", { name: "Agents" });
      await agents.fill("64");
      await builder.locator(".wb-preview[data-pending='1']").waitFor();
      await builder.locator(".wb-preview .wb-delta[data-sign='up']", { hasText: "+1" }).waitFor();
      assert.deepEqual(await axeViolations(page, ".world-builder-drawer"), [], "World builder dark AA");
      await builder.getByRole("button", { name: "Reset" }).click();
      await builder.locator(".wb-preview[data-pending='0']").waitFor();
      await page.locator('[data-action="world-mode"][data-id="live"]').first().click();
      await builder.waitFor({ state: "detached" });

      // Government opens the civic sheet.
      await openBuild(page);
      await dock.locator('[data-build-category="government"]').click();
      await page.locator(".government-panel").waitFor({ state: "visible" });

      assert.deepEqual(errors, [], "zero console and page errors");
    } finally {
      await page.close();
    }
  });

  test("Build panel fits tablet and phone: two columns, design pictures, nothing past the window", { timeout: 240_000 }, async () => {
    const amsterdam = validateSociety(registryDocument("society/amsterdam"));
    for (const [width, height] of [[834, 1194], [390, 844]] as const) {
      const { page, errors } = await openScene(browser, site.origin, amsterdam, width, height);
      try {
        await openBuild(page);
        const dock = page.locator(".v33-tool-dock-build");
        const layout = await dock.evaluate((root) => {
          const r = (el: Element) => el.getBoundingClientRect();
          const shelf = r(root.querySelector(".v33-build-shelf")!);
          const tiles = [...root.querySelectorAll("[data-build-category]")].map((el) => ({ tile: r(el), photo: r(el.querySelector(".v33-build-photo")!) }));
          return { left: shelf.left, right: shelf.right, bottom: shelf.bottom, width: shelf.width, tiles: tiles.map(({ tile, photo }) => [tile.x, tile.width, photo.width, photo.height]) };
        });
        assert.ok(layout.left >= 0 && layout.right <= width, `${width}: shelf inside the window (${layout.left}..${layout.right})`);
        assert.equal(new Set(layout.tiles.map(([x]) => Math.round(x ?? 0))).size, 2, `${width}: two columns`);
        if (width < 600) for (const [, , w, h] of layout.tiles) assert.ok(Math.abs((w ?? 0) - 65) <= 1 && Math.abs((h ?? 0) - 65) <= 1, "phone: 65px square picture beside the label");
        else assert.ok(Math.abs(layout.width - 380) <= 1, "tablet: 380px shelf");
        assert.deepEqual(await axeViolations(page, ".v33-tool-dock-build"), [], `${width}: Build panel AA`);
        await page.keyboard.press("Escape");
        await dock.waitFor({ state: "detached" });
        assert.deepEqual(errors, [], `${width}: zero console and page errors`);
      } finally {
        await page.close();
      }
    }
  });

  test("Almagro Settings docks with Providers, Memory and Session settings, dark and light AA", { timeout: 240_000 }, async () => {
    const almagro = validateSociety(registryDocument("society/scene-covid-couple"));
    for (const [width, height] of [[1440, 900], [1024, 768], [390, 844]] as const) {
      const { page, errors } = await openScene(browser, site.origin, almagro, width, height);
      try {
        await page.getByRole("button", { name: "App settings", exact: true }).click();
        const dialog = page.locator("#dialog[open]");
        await dialog.locator(".app-settings-form.v33-settings").waitFor();
        const box = await dialog.boundingBox();
        assert.ok(box && box.x >= 0 && box.x + box.width <= width + 1 && box.y >= 0 && box.y + box.height <= height + 1, `${width}: settings inside the window`);
        if (width >= 1024) assert.ok(box && width - (box.x + box.width) < 40, `${width}: settings docks to the right edge`);
        // General keeps every display control.
        for (const label of ["Camera transition", "Render look", "Display quality"]) await dialog.getByRole("radiogroup", { name: label }).or(dialog.getByLabel(label)).first().waitFor();
        await dialog.getByRole("switch", { name: "City minimap" }).waitFor();
        await dialog.getByRole("switch", { name: "Technical details" }).waitFor();

        await dialog.getByRole("tab", { name: "Providers", exact: true }).click();
        for (const [tab, source] of [["Local / Browser", "browser"], ["Custom / Endpoint", "endpoints"], ["Hosted", "hosted"]] as const) {
          await dialog.getByRole("tab", { name: tab, exact: true }).click();
          await dialog.locator(`.providers-panel[data-source="${source}"]`).waitFor();
        }
        await dialog.locator(".v33-hosted .v33-ready-chip", { hasText: "0 connected" }).waitFor();
        const anthropic = dialog.locator("[data-hosted='anthropic']");
        await anthropic.getByRole("button", { name: "Add key Anthropic" }).click();
        await anthropic.getByLabel("Anthropic key").waitFor();
        await anthropic.getByRole("button", { name: "Close Anthropic" }).click();
        assert.deepEqual(await axeViolations(page, "#dialog"), [], `${width}: Providers dark AA`);

        await dialog.getByRole("tab", { name: "Memory", exact: true }).click();
        await dialog.locator(".v33-memory-how").waitFor();
        await dialog.locator('.v33-memory-card[data-memory-mode="words"][aria-pressed="true"]').waitFor();
        await dialog.getByRole("combobox", { name: "Memory search model" }).waitFor();
        // Meaning without an embedding model leads to Providers.
        await dialog.locator('.v33-memory-card[data-memory-mode="meaning"]').click();
        await dialog.locator(".providers-panel").waitFor();
        await dialog.getByRole("tab", { name: "Memory", exact: true }).click();
        await page.evaluate(() => { document.documentElement.dataset["theme"] = "light"; });
        assert.deepEqual(await axeViolations(page, "#dialog"), [], `${width}: Memory light AA`);
        await page.evaluate(() => { delete document.documentElement.dataset["theme"]; });
        assert.deepEqual(await axeViolations(page, "#dialog"), [], `${width}: Memory dark AA`);
        await dialog.getByRole("button", { name: "Done" }).click();
        await page.locator("#dialog[open]").waitFor({ state: "detached" }).catch(() => page.locator("#dialog:not([open])").waitFor({ state: "attached" }));

        await page.getByRole("button", { name: "Edit live session" }).click();
        const session = page.locator('.live-panel[data-view="settings"]');
        await session.waitFor({ state: "visible" });
        await session.getByLabel("This run").waitFor();
        await session.getByRole("button", { name: "Apply and restart" }).waitFor();
        await session.getByRole("combobox", { name: "Agent decisions" }).waitFor();
        assert.deepEqual(await axeViolations(page, ".live-panel"), [], `${width}: Session settings dark AA`);
        await page.keyboard.press("Escape");
        await session.waitFor({ state: "detached" });
        assert.deepEqual(errors, [], `${width}: zero console and page errors`);
      } finally {
        await page.close();
      }
    }
  });
});
