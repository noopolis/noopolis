import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { test, type TestContext } from "vitest";
import type { Page } from "playwright-core";
import { emptyWorkspace, STORAGE, type Society } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

const options = { skip: !driver, timeout: 60000 };
async function open(t: TestContext, project: Society): Promise<Page> {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", offline: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.onTestFinished(() => assert.deepEqual(errors, []));
  const url = new URL("../../../dist/offline.html?page=canvas&project=" + project.id, import.meta.url);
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
  const page = await open(t, registryDocument("society/canal-metropolis"));
  const world = page.locator('.orbit-pane[data-skin="metropolis"][data-live-tick="0"]');
  await world.waitFor();
  await capture(page, "outline-before");
  await page.getByRole("button", { name: "Show project outline" }).click();
  const outline = page.getByRole("complementary", { name: "Project outline" });
  await outline.waitFor();
  assert.equal(await outline.getAttribute("data-skin"), "metropolis");
  assert.equal(await outline.getByLabel("Skin", { exact: true }).inputValue(), "metropolis");
  const section = (kind: string) => outline.locator('[data-section="' + kind + '"]');
  const count = (kind: string) => section(kind).locator(".outline-count").innerText();
  assert.deepEqual(await Promise.all(["organization", "household", "agent", "place", "transport"].map(count)), ["24", "50", "200", "5", "2"]);
  await outline.getByRole("img", { name: "Canal Metropolis in the Metropolis skin" }).waitFor();
  await capture(page, "outline-open");

  // Select: the organization opens in the inspector and its row is marked.
  const row = (name: string) => section("organization").getByRole("button", { name: new RegExp("^" + name), exact: false }).first();
  await row("The Canal Ledger").click();
  await page.locator("#inspector").getByText("The Canal Ledger").first().waitFor();
  assert.equal(await row("The Canal Ledger").getAttribute("aria-current"), "true");

  // Rename in place: trips that named it follow the new name.
  await outline.getByRole("button", { name: "Rename The Canal Ledger" }).click();
  const field = outline.getByLabel("New name for The Canal Ledger");
  await field.fill("Canal Ledger Press");
  await field.press("Enter");
  await row("Canal Ledger Press").waitFor();
  const renamed = await saved(page);
  assert.equal(renamed.teams.find((team) => team.id === "lockside-works")?.name, "Canal Ledger Press");

  // Switch skin and behavior inline.
  await outline.getByLabel("Skin", { exact: true }).selectOption("roman-empire");
  await page.locator('.orbit-pane[data-skin="roman-empire"][data-art-set="roman"]').waitFor();
  await outline.getByText("Roman Empire art over the Metropolis layout.").waitFor();
  await outline.getByLabel("Behavior", { exact: true }).selectOption("behavior/historical-rome");
  await page.locator('.project-outline[data-behavior="behavior/historical-rome"]').waitFor();
  await outline.locator(".outline-rules").getByText("Travel by walk, horse, cart and boat.").waitFor();
  const dressed = await saved(page);
  assert.equal(dressed.sceneRenderer, "roman-empire");
  assert.equal(dressed.worldLayout, "metropolis");
  assert.equal(dressed.behavior, "behavior/historical-rome");

  // Remove after an in-panel confirmation that says what happens to the people working there, then undo.
  const heading = page.locator('[data-pane="world"] .canvas-heading + p, [data-pane="world"] header p').first();
  await outline.getByRole("button", { name: "Remove Canal Ledger Press" }).click();
  const confirm = outline.getByRole("group", { name: "Remove Canal Ledger Press" });
  assert.match(await confirm.innerText(), /residents who work there keep their homes and lose this workplace/);
  await capture(page, "outline-remove-confirm");
  await confirm.getByRole("button", { name: "Remove organization" }).click();
  await outline.getByRole("status").getByText("Removed Canal Ledger Press.").waitFor();
  assert.equal(await row("Canal Ledger Press").count(), 0);
  assert.equal(await count("organization"), "23");
  const without = await saved(page);
  assert.equal(without.teams.some((team) => team.id === "lockside-works"), false);
  assert.equal(without.people.some((person) => person.teamIds.includes("lockside-works")), false);
  await page.locator('.orbit-pane[data-skin="roman-empire"][data-live-tick="0"]').waitFor();
  assert.match(await heading.innerText(), /38 buildings/, "the live world drops the building");
  await capture(page, "outline-removed");
  await outline.getByRole("button", { name: "Undo" }).click();
  await outline.getByText("Canal Ledger Press is back in the simulation.").waitFor();
  await row("Canal Ledger Press").waitFor();
  assert.equal(await count("organization"), "24");
  assert.deepEqual(await saved(page), dressed);
  assert.match(await heading.innerText(), /39 buildings/);
});
