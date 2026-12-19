import { openPlaceFinder } from "../../../scripts/place-finder-driver.ts";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { test, type TestContext } from "vitest";
import type { Page } from "playwright-core";
import { emptyWorkspace, STORAGE, type Society } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { distFile } from "../../../scripts/dist-driver.ts";

const options = { skip: !driver, timeout: 60000 };
async function open(t: TestContext, project: Society): Promise<Page> {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", offline: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.onTestFinished(() => assert.deepEqual(errors, []));
  const url = new URL("?page=canvas&project=" + project.id, distFile("offline.html"));
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
  return page;
}

const saved = (page: Page): Promise<Society> =>
  page.evaluate((key: string): Society => JSON.parse(localStorage.getItem(key) ?? "null").societies[0], STORAGE);
// Screenshots for review when NOOPOLIS_OUTLINE_ARTIFACTS names a folder.
async function capture(page: Page, name: string): Promise<void> {
  const dir = process.env["NOOPOLIS_OUTLINE_ARTIFACTS"];
  if (!dir) return;
  await mkdir(dir, { recursive: true });
  await page.screenshot({ path: dir + "/" + name + ".png" });
}

test("the outline shows the skin, behavior and contents, and selects, renames, switches and removes with undo", options, async (t) => {
  const project = registryDocument("skin/metropolis");
  const page = await open(t, project);
  const world = page.locator('.orbit-pane[data-skin="metropolis"][data-live-tick="0"]');
  await world.waitFor();
  await capture(page, "outline-before");
  await page.locator(".v33-project-trigger").click();
  await page.getByRole("menuitem", { name: /^Project outline/ }).click();
  const outline = page.getByRole("complementary", { name: "Project outline" });
  await outline.waitFor();
  assert.equal(await outline.getAttribute("data-skin"), "metropolis");
  // Layout, looks and behavior sit in a Customize disclosure, closed while the looks match the layout.
  await outline.locator(".outline-customize > summary").click();
  assert.equal(await outline.getByLabel("Looks", { exact: true }).inputValue(), "metropolis");
  const section = (kind: string) => outline.locator('[data-section="' + kind + '"]');
  const count = (kind: string) => section(kind).locator(".outline-count").innerText();
  const orgCount = project.teams.filter((team) => team.groupType === "Organization").length;
  assert.deepEqual(await Promise.all(["organization", "household", "agent", "place"].map(count)), [
    String(orgCount), "20", String(project.people.length), String(project.outdoorPlaces?.length ?? 0),
  ]);
  await outline.getByRole("img", { name: project.name + " in the Metropolis skin" }).waitFor();
  await capture(page, "outline-open");

  // Select: the organization opens in the inspector and its row is marked.
  const row = (name: string) => section("organization").getByRole("button", { name: new RegExp("^" + name), exact: false }).first();
  await row("North School").click();
  await page.locator("#inspector").getByText("North School").first().waitFor();
  assert.equal(await row("North School").getAttribute("aria-current"), "true");

  // Rename in place: trips that named it follow the new name.
  await outline.getByRole("button", { name: "Rename North School" }).click();
  const field = outline.getByLabel("New name for North School");
  await field.fill("North Academy");
  await field.press("Enter");
  await row("North Academy").waitFor();
  const renamed = await saved(page);
  assert.equal(renamed.teams.find((team) => team.id === "north-school")?.name, "North Academy");

  // Switch looks and behavior inline; the looks change keeps the layout.
  await outline.getByLabel("Looks", { exact: true }).selectOption("rome");
  await page.locator('.orbit-pane[data-skin="rome"][data-art-set="roman"]').waitFor();
  await page.locator('.project-outline[data-skin="rome"][data-layout="metropolis"]').waitFor();
  await outline.getByLabel("Behavior", { exact: true }).selectOption("behavior/historical-rome");
  await page.locator('.project-outline[data-behavior="behavior/historical-rome"]').waitFor();
  await outline.locator(".outline-rules").getByText("Travel by walk, horse, cart and boat.").waitFor();
  const dressed = await saved(page);
  assert.equal(dressed.sceneRenderer, "rome");
  assert.equal(dressed.worldLayout, "metropolis");
  assert.equal(dressed.behavior, "behavior/historical-rome");

  // Remove after an in-panel confirmation that says what happens to the people working there, then undo.
  const academyInWorld = async (): Promise<number> => {
    const finder = await openPlaceFinder(page);
    const count = await finder.locator('[role="option"][data-place-id="north-school"]').count();
    await finder.getByRole("button", { name: "Close finder" }).click();
    return count;
  };
  assert.equal(await academyInWorld(), 1);
  await outline.getByRole("button", { name: "Remove North Academy" }).click();
  const confirm = outline.getByRole("group", { name: "Remove North Academy" });
  assert.match(await confirm.innerText(), /residents who work there keep their homes and lose this workplace/);
  await capture(page, "outline-remove-confirm");
  await confirm.getByRole("button", { name: "Remove organization" }).click();
  await outline.getByRole("status").getByText("Removed North Academy.").waitFor();
  assert.equal(await row("North Academy").count(), 0);
  assert.equal(await count("organization"), String(orgCount - 1));
  const without = await saved(page);
  assert.equal(without.teams.some((team) => team.id === "north-school"), false);
  assert.equal(without.people.some((person) => person.teamIds.includes("north-school")), false);
  await page.locator('.orbit-pane[data-skin="rome"][data-live-tick="0"]').waitFor();
  assert.equal(await academyInWorld(), 0, "the live world drops the building");
  await capture(page, "outline-removed");
  await outline.getByRole("button", { name: "Undo" }).click();
  await outline.getByText("North Academy is back in the simulation.").waitFor();
  await row("North Academy").waitFor();
  assert.equal(await count("organization"), String(orgCount));
  assert.deepEqual(await saved(page), dressed);
  assert.equal(await academyInWorld(), 1, "undo returns the building to the live world");
});
