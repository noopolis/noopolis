import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import type { Page } from "playwright-core";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { distFile } from "../../../scripts/dist-driver.ts";

// Text that runs past its own box or out of its surface, and the floating controls that meet each other.
async function crowding(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    const hit = (a: DOMRect, b: DOMRect): boolean => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    for (const root of document.querySelectorAll(".component-palette, .world-hud, .live-strip")) {
      const box = root.getBoundingClientRect();
      for (const el of root.querySelectorAll<HTMLElement>("strong, small, b, dt, h1, p, .live-sky, .skin-preview-link")) {
        const r = el.getBoundingClientRect(), style = getComputedStyle(el);
        if (!r.width || el.closest(".palette-results") && (r.bottom < box.top || r.top > box.bottom)) continue;
        if (style.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1) found.push("cut: " + el.textContent);
        if (r.right > box.right + 1 || r.left < box.left - 1) found.push("escapes: " + el.textContent);
      }
    }
    for (const card of document.querySelectorAll(".palette-skin-entry")) {
      const art = card.querySelector(".dock-card-art"), link = card.querySelector(".skin-preview-link");
      // The preview eye sits inside the picture's corner.
      const a = art?.getBoundingClientRect(), l = link?.getBoundingClientRect();
      if (a && l && (l.left < a.left || l.right > a.right || l.top < a.top || l.bottom > a.bottom)) found.push("eye outside art: " + card.textContent);
    }
    const floating = [...document.querySelectorAll(".world-hud, .map-dock, .gesture-hint, .live-strip")];
    for (const [i, a] of floating.entries()) for (const b of floating.slice(i + 1))
      if (hit(a.getBoundingClientRect(), b.getBoundingClientRect())) found.push("meets: " + a.className + " / " + b.className);
    return found;
  });
}

test("the Add dock and world HUD fit long names at laptop sizes and show rendered models", { skip: !driver, timeout: 60000 }, async (t) => {
  const society = validateSociety(registryDocument("skin/city"));
  society.name = "A Society Name That Runs To Forty Chars.";
  for (const person of society.people.slice(0, 4)) person.name += " Alexandrovna-Montgomery";
  for (const team of society.teams.slice(0, 4)) team.name += " Department of Longer Names";
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  for (const viewport of [{ width: 1280, height: 800 }, { width: 1024, height: 700 }]) {
    const page = await browser.newPage({ viewport, reducedMotion: "reduce", offline: true });
    const url = distFile("offline.html");
    url.searchParams.set("page", "canvas");
    url.searchParams.set("project", society.id);
    url.hash = "world";
    await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: society.id, societies: [society] });
    await page.locator('.orbit-pane[data-live-tick="0"]').waitFor();
    await page.locator(".live-strip .live-time").waitFor();
    assert.deepEqual(await crowding(page), [], viewport.width + " world");
    await page.locator(".v33-tools-bar").getByRole("button", { name: "Find", exact: true }).click();
    await page.getByRole("button", { name: "Add to world", exact: true }).click();
    const agent = page.locator('.palette-entry[data-action="new-person"] .model-portrait img');
    await agent.waitFor();
    assert.match(await agent.getAttribute("src") ?? "", /^data:image\/png/);
    await page.getByRole("tab", { name: "World systems" }).click();
    await page.locator('.palette-entry[data-id="weather"] .dock-card-art svg').waitFor();
    await page.locator('.palette-entry[data-id="bus-service"] .model-portrait img').waitFor();
    assert.deepEqual(await crowding(page), [], viewport.width + " simulation");
    await page.getByRole("tab", { name: "Worlds" }).click();
    assert.deepEqual(await crowding(page), [], viewport.width + " skins");
    // Applying a world says so in a message that clears the docks along the bottom of the world.
    await page.locator('.palette-entry[data-skin-item="rome"]').click();
    await page.locator("#toast.show").waitFor();
    assert.deepEqual(await page.evaluate(() => {
      const toast = document.querySelector("#toast")?.getBoundingClientRect();
      return [...document.querySelectorAll(".map-dock, .gesture-hint, .live-strip")]
        .map((e) => [e.className, e.getBoundingClientRect()] as const)
        .filter(([, r]) => toast && r.width && toast.left < r.right && r.left < toast.right && toast.top < r.bottom && r.top < toast.bottom)
        .map(([name]) => name);
    }), [], viewport.width + " toast");
    // The outline's selects show their whole choice.
    await page.locator(".v33-project-trigger").click();
    await page.getByRole("menuitem", { name: /^Project outline/ }).click();
    const outline = page.getByRole("complementary", { name: "Project outline" });
    // A world preset keeps layout, looks and behavior in the closed Customize disclosure.
    await outline.locator(".outline-customize > summary").click();
    for (const name of ["World", "Looks", "Behavior"]) {
      const cut = await outline.getByLabel(name, { exact: true }).evaluate((select: HTMLSelectElement) => {
        const ctx = document.createElement("canvas").getContext("2d");
        if (!ctx) return true;
        ctx.font = getComputedStyle(select).font;
        // The text box is the select less its padding and the arrow.
        return ctx.measureText(select.selectedOptions[0]?.text ?? "").width > select.clientWidth - 40;
      });
      assert.equal(cut, false, viewport.width + " " + name + " select");
    }
    await page.close();
  }
});
