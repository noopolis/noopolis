import assert from "node:assert/strict";
import { test } from "vitest";
import { STORAGE, isCivicPlaceKind, type Society } from "@noopolis/model";
import { skins } from "../contract/skins.ts";
import { openPlaceFinder } from "../../../scripts/place-finder-driver.ts";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { options, open } from "./skin-browser-test-support.ts";
import type { Locator } from "playwright-core";

// The vehicle models and furniture a Roman costume may draw; anything else on the pane is a modern leftover.
const romanModels = new Set(["cart", "horse", "carriage", "ox-wagon", "sailboat"]);
const romanDressing = ["crossing:stepping-stones", "foot:packed-earth", "lamp:torch", "road:stone-paving"];
const romanTransit = ["rail:cart-ruts", "station:portico", "stop:milestone"];
// Each civic place the scene drew, as kind:model, must be in the Roman skin's own model for that kind.
const romanPlaces = new Set(Object.entries(skins.get("rome")?.places ?? {}).map(([kind, dressed]) => kind + ":" + dressed.model));
const allRoman = (places: string[]): void => {
  assert.ok(places.length > 0, "the scene draws civic places");
  for (const place of places) assert.ok(romanPlaces.has(place), place + " is a Roman model");
};

// The pane's own inventory: what the scene was dressed in, and each drawn vehicle as mode:model.
async function inventory(pane: Locator): Promise<{ dressing: string[]; places: string[]; vehicles: [string, string][] }> {
  const all = String(await pane.getAttribute("data-dressing")).split(" ");
  const civic = (style: string): boolean => isCivicPlaceKind(style.split(":")[0]);
  const dressing = all.filter((style) => !civic(style)), places = all.filter(civic);
  const vehicles = String(await pane.getAttribute("data-live-vehicle-models")).split(" ").filter(Boolean)
    .map((pair): [string, string] => { const [mode = "", model = ""] = pair.split(":"); return [mode, model]; });
  return { dressing, places, vehicles };
}

test("Imperial Rome looks chosen for a Metropolis city re-dresses the same layout in Roman art and words", options, async (t) => {
  const project = registryDocument("skin/metropolis");
  // Give one resident a car trip so parked cars are on the streets from the first observed frame.
  for (const trip of project.people[0]?.trips ?? []) {
    if (trip.id === "out" || trip.id === "back") trip.mode = "Car";
  }
  const page = await open(t, project);
  const modern = page.locator('.orbit-pane[data-skin="metropolis"]');
  await modern.waitFor();
  assert.equal(await modern.getAttribute("data-art-set"), "modern");
  // Buses, rail and parked cars are on the streets from the first observed frame.
  await page.locator('.orbit-pane[data-skin="metropolis"][data-live-vehicle-models*="bus:bus"][data-live-vehicle-models*="drive:car"]').waitFor();
  const before = await inventory(modern);
  assert.ok(before.dressing.includes("rail:ballast") && before.dressing.includes("station:shelter"), before.dressing.join(" "));
  assert.ok(before.vehicles.every(([, model]) => !romanModels.has(model)), JSON.stringify(before.vehicles));
  // The outline's Looks choice changes the skin alone; a world preset would also change the layout.
  await page.getByRole("button", { name: "Show project outline" }).click();
  const outline = page.getByRole("complementary", { name: "Project outline" });
  await outline.getByText("Customize", { exact: true }).click();
  await outline.getByRole("combobox", { name: "Looks", exact: true }).selectOption("rome");
  const roman = page.locator('.orbit-pane[data-skin="rome"][data-art-set="roman"][data-world-layout="metropolis"]');
  await roman.waitFor();
  await page.getByText(`Imperial Rome (AD 320) skin applied to ${project.name}.`).waitFor();
  await roman.getByLabel(new RegExp(`${project.name} city map\\. Choose a regio to explore`)).waitFor();

  // Every vehicle on the same paths is now a Roman model, and every network and piece of furniture is Roman stone.
  await page.locator('.orbit-pane[data-skin="rome"][data-live-vehicle-models*="bus:carriage"]').waitFor();
  const after = await inventory(roman);
  for (const style of [...romanDressing, ...romanTransit]) assert.ok(after.dressing.includes(style), style + " in " + after.dressing.join(" "));
  assert.equal(after.dressing.length, romanDressing.length + romanTransit.length, after.dressing.join(" "));
  allRoman(after.places);
  assert.ok(after.vehicles.length >= 3, JSON.stringify(after.vehicles));
  for (const [mode, model] of after.vehicles) assert.ok(romanModels.has(model), mode + " is drawn as " + model);
  assert.deepEqual(new Set(after.vehicles.map(([mode]) => mode)), new Set(before.vehicles.map(([mode]) => mode)),
    "the same kinds run; only their models change");
  assert.ok(after.vehicles.some(([mode, model]) => mode === "drive" && model === "cart"));

  const finder = await openPlaceFinder(roman);
  const north = finder.getByRole("option", { name: "North", exact: true });
  assert.match(String(await north.getAttribute("aria-description")), /^Regio/);

  const saved = await page.evaluate((key: string): Society => JSON.parse(localStorage.getItem(key) ?? "null").societies[0], STORAGE);
  assert.equal(saved.sceneRenderer, "rome");
  assert.equal(saved.worldLayout, "metropolis", "the skin dresses the Metropolis layout; nothing the simulation reads moves");
});

test("the Imperial Rome society draws its own roads, lamps and vehicles in the same Roman dressing", options, async (t) => {
  const page = await open(t, registryDocument("society/rome"));
  const pane = page.locator('.orbit-pane[data-skin="rome"][data-world-layout="rome"][data-live-vehicle-models*=":"]');
  await pane.waitFor();
  const { dressing, places, vehicles } = await inventory(pane);
  allRoman(places);
  assert.ok(["city-hall:curia", "plaza:forum", "temple:pediment-temple", "stadium:amphitheatrum", "baths:thermae"].every((p) => places.includes(p)), places.join(" "));
  for (const style of romanDressing) assert.ok(dressing.includes(style), style + " in " + dressing.join(" "));
  assert.ok(dressing.every((style) => [...romanDressing, ...romanTransit].includes(style)), dressing.join(" "));
  assert.ok(vehicles.length > 0);
  for (const [mode, model] of vehicles) assert.ok(romanModels.has(model), mode + " is drawn as " + model);
});
