import assert from "node:assert/strict";
import { test } from "vitest";
import { STORAGE, type Society } from "@noopolis/model";
import { openPlaceFinder } from "../../../scripts/place-finder-driver.ts";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { options, open } from "./skin-browser-test-support.ts";

test("Roman Empire dropped on Canal Metropolis re-dresses the same layout in Roman art and words", options, async (t) => {
  const project = registryDocument("society/canal-metropolis");
  const page = await open(t, project);
  const modern = page.locator('.orbit-pane[data-skin="metropolis"]');
  await modern.waitFor();
  assert.equal(await modern.getAttribute("data-art-set"), "modern");
  await page.getByRole("button", { name: "Add node", exact: true }).click();
  await page.getByRole("tab", { name: "Skins" }).click();
  await page.locator('[data-skin-item="roman-empire"]').click();
  const roman = page.locator('.orbit-pane[data-skin="roman-empire"][data-art-set="roman"][data-world-layout="metropolis"]');
  await roman.waitFor();
  await page.getByText("Roman Empire applied to Canal Metropolis.").waitFor();
  await roman.getByLabel(/Canal Metropolis city map\. Choose a province to explore/).waitFor();

  const finder = await openPlaceFinder(roman);
  const lockside = finder.getByRole("option", { name: "Lockside", exact: true });
  assert.match(String(await lockside.getAttribute("aria-description")), /^Province/);

  const saved = await page.evaluate((key: string): Society => JSON.parse(localStorage.getItem(key) ?? "null").societies[0], STORAGE);
  assert.equal(saved.sceneRenderer, "roman-empire");
  assert.equal(saved.worldLayout, "metropolis", "the skin dresses the Metropolis layout; nothing the simulation reads moves");
});
