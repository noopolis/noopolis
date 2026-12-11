// The agent profile panel never scrolls sideways: every tab, with very long place names, at full and narrow widths.
import assert from "node:assert/strict";
import { emptyWorkspace, validateSociety, type Society } from "@noopolis/model";
import { test } from "vitest";
import { driver, launchChrome } from "./chrome-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const LONG = " Of The Extraordinarily Long And Winding Municipal Boulevard Number Seventeen";
const TABS = ["about", "live", "look", "relations", "memory", "memories", "routine", "talk"];

async function society(): Promise<Society> {
  const { registryDocument } = await import("../src/simulation/catalog/index.ts");
  const loaded = validateSociety(registryDocument("skin/metropolis"));
  for (const team of loaded.teams) team.name += LONG;
  for (const place of loaded.outdoorPlaces ?? []) place.name += LONG;
  return loaded;
}

test("the profile panel fits its width with long place names", { skip: !driver, timeout: 300000 }, async () => {
  const project = await society();
  const agent = project.people.find((p) => p.trips?.length);
  if (!agent) throw new Error("No agent with trips in the fixture.");
  const browser = await launchChrome();
  try {
    for (const width of [1280, 700]) {
      const page = await browser.newPage({ viewport: { width, height: 800 } });
      const url = new URL("../dist/offline.html?page=canvas&project=" + project.id + "#world", import.meta.url);
      await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
      await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 90000 });
      await page.getByRole("button", { name: "Find a place" }).click();
      await page.getByRole("combobox", { name: "Search places, agents and vehicles" }).fill(agent.name);
      await page.locator(".place-finder-result[data-type='agent'][data-place-id='" + agent.id + "']").click();
      await page.locator("#inspector[data-entity='" + agent.id + "']").waitFor();
      for (const tab of TABS) {
        // A tab that does not fit the panel sits under More, out of sight; its button still takes the press.
        await page.locator("#inspector button[data-action='tab'][data-id='" + tab + "']").dispatchEvent("click");
        if (tab === "memory") await page.locator(".mind-profile").waitFor();
        if (tab === "routine") await page.locator(".routine-live-card").waitFor();
        await page.locator("#inspector[data-tab='" + tab + "'] button.current[data-id='" + tab + "']").waitFor();
        const wide = await page.evaluate(() => [document.querySelector<HTMLElement>("#inspector")!, ...Array.from(document.querySelectorAll<HTMLElement>("#inspector *"))]
          .filter((el) => !["visible", "hidden", "clip"].includes(getComputedStyle(el).overflowX) && el.scrollWidth > el.clientWidth)
          .map((el) => `${el.className} ${el.scrollWidth}/${el.clientWidth}`));
        assert.deepEqual(wide, [], `${tab} tab at ${width}px scrolls sideways`);
        const untitled = await page.locator("#inspector .t-clip").evaluateAll((els) => els
          .filter((el) => el.scrollWidth > el.clientWidth + 1 && !el.closest("[title]")).map((el) => el.textContent));
        assert.deepEqual(untitled, [], `${tab} tab at ${width}px cuts a name with no tooltip`);
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
});
