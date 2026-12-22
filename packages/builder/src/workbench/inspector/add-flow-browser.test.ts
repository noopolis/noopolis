// From an empty society to a city with people in it through the sidebar's add steps: the first group is one click
// away, starts with its people named for it, and each new agent opens a short prefilled step before it is kept.
import assert from "node:assert/strict";
import { test } from "vitest";
import { STORAGE, emptyWorkspace, type Society, type Workspace } from "@noopolis/model";
import { blankProject } from "../../simulation/catalog/index.ts";
import { createAgent, createGroup, draftPanel } from "../../../scripts/add-flow-driver.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { painted } from "../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

const saved = async (page: import("playwright-core").Page, id: string): Promise<Society | undefined> =>
  page.evaluate(([key, project]) => (JSON.parse(localStorage.getItem(key) ?? "{}") as Workspace).societies.find((s) => s.id === project),
    [STORAGE, id] as const);

test("an empty society gets its first household and people from the add steps", { skip: !driver, timeout: 90000 }, async (t) => {
  const society = blankProject("Blank town");
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce", offline: true });
  const url = new URL("../../../dist/offline.html", import.meta.url);
  url.searchParams.set("page", "canvas");
  url.searchParams.set("project", society.id);
  url.hash = "world";
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: society.id, societies: [society] });

  const openAdd = async () => {
    const find = page.locator(".v33-tools-bar").getByRole("button", { name: "Find", exact: true });
    if ((await find.getAttribute("aria-expanded")) !== "true") await find.click();
    await page.getByRole("button", { name: "Add to world", exact: true }).click();
  };
  await openAdd();
  await page.locator('.component-palette .palette-entry[data-action="new-team"]').first().click();
  const form = draftPanel(page);
  // Nothing covers the world while the group is set up.
  assert.equal(await page.locator("#dialog[open]").count(), 0);
  // A society starts with a household, named and described for it, and nothing about worlds or skins.
  assert.equal(await form.getByRole("radio", { name: /^Household/ }).getAttribute("aria-checked"), "true");
  assert.match(await form.getByRole("textbox", { name: "Name", exact: true }).inputValue(), / family$/);
  assert.match(await form.getByRole("textbox", { name: "Purpose" }).inputValue(), /live/);
  assert.equal(await form.getByLabel("Layout").count(), 0);
  assert.equal(await form.getByLabel("Parent group").count(), 0);
  // Escape never loses the draft: not from a field, not from the page.
  const named = form.getByRole("textbox", { name: "Name", exact: true });
  const draftName = await named.inputValue();
  await named.press("Escape");
  await page.keyboard.press("Escape");
  await painted(page);
  assert.equal(await page.locator("#inspector[data-draft=group]").count(), 1);
  assert.equal(await named.inputValue(), draftName);
  // Switching type renames an untouched name and purpose.
  await form.getByRole("radio", { name: /^Organization/ }).click();
  assert.doesNotMatch(await form.getByRole("textbox", { name: "Name", exact: true }).inputValue(), / family$/);
  const household = await createGroup(page, { type: "Household", people: 2 });

  const afterGroup = await saved(page, society.id);
  const home = afterGroup?.teams.find((team) => team.name === household);
  assert.equal(home?.groupType, "Household");
  const family = household.replace(/ family$/, "");
  assert.deepEqual(afterGroup?.people.map((p) => [p.teamIds, p.name.endsWith(family)]), [[[home?.id], true], [[home?.id], true]]);

  // A new agent opens its V33 resident flow first, prefilled for the household it joins.
  await openAdd();
  await page.locator('.component-palette .palette-entry[data-action="new-person"]').click();
  await form.getByRole("button", { name: "Choose kind", exact: true }).click();
  await form.getByRole("button", { name: /^Configure / }).click();
  assert.ok(await form.getByRole("textbox", { name: "Name", exact: true }).inputValue());
  const agent = await createAgent(page, { role: "Student" });
  const afterAgent = await saved(page, society.id);
  assert.equal(afterAgent?.people.find((p) => p.name === agent)?.role, "Student");
});
