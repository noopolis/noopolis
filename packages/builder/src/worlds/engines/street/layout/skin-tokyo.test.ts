import assert from "node:assert/strict";
import { test } from "vitest";
import { rendererRegistry } from "@noopolis/model";
import { registryWorld } from "../../../../simulation/catalog/index.ts";
import { citySolids } from "../../../shared/layout/city-solids.ts";
import { skins } from "../../../contract/index.ts";
import type { StreetDressing } from "./street-dressing.ts";
import { neighborhoodScene } from "./street-models.ts";
import { furnishPlacedStop } from "./street-transit-furniture.ts";
import { TOKYO_CROSSING, TOKYO_ROAD, TOKYO_TENJI, TOKYO_YAMANOTE_GREEN } from "./skin-tokyo.ts";

const baseDressing: StreetDressing = { roofName() {}, parkName() {}, boardName() {} };
const tokyoDressing: StreetDressing = { ...baseDressing, architecture: "tokyo" };
const hexCss = (hex: string): string => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${n >> 16},${(n >> 8) & 255},${n & 255})`;
};

test("tokyo skin resolves cleanly in model and registry catalog with Japanese vocabulary", () => {
  const rule = rendererRegistry.get("tokyo");
  assert.ok(rule, "tokyo skin rule is registered");
  assert.equal(rule.engine, "street");

  const skin = skins.get("tokyo");
  assert.ok(skin, "tokyo skin is in the registry catalog");
  assert.equal(skin.name, "Tokyo");
  assert.equal(skin.artSet, "tokyo");
  assert.equal(skin.vocabulary["district"], "ward");
  assert.equal(skin.places["police-station"]?.name, "Koban");
  assert.equal(skin.transport["train"]?.name, "JR & Shinkansen");
  assert.equal(skin.transport["subway"]?.name, "Metro");
  assert.equal(skin.transport["subway"]?.color, "#009bbf");
});

test("subway entrance label and accent colour come from skin transport dressing, not architecture checks", () => {
  const boards: string[] = [];
  const dressed = citySolids();
  furnishPlacedStop(dressed, [0, 0], [0, 1], [0, 0, 0], [0, 0, 1], "subway", "shelter", 1, "sub-dressed", {
    ...baseDressing,
    boardName(_sink, name) { boards.push(name); },
    lineName: (mode) => (mode === "subway" ? "Metro" : mode),
    lineColor: (mode) => (mode === "subway" ? "#009bbf" : undefined),
  });
  assert.ok(boards.includes("METRO"), "subway shelter reads METRO from dressing.lineName");
  assert.ok(dressed.faces.some((f) => f.paint.css === hexCss("#009bbf")), "subway shelter reads accent colour from dressing.lineColor");

  const archOnlyBoards: string[] = [];
  const archOnly = citySolids();
  furnishPlacedStop(archOnly, [0, 0], [0, 1], [0, 0, 0], [0, 0, 1], "subway", "shelter", 1, "sub-arch", {
    ...tokyoDressing,
    boardName(_sink, name) { archOnlyBoards.push(name); },
  });
  assert.ok(archOnlyBoards.includes("SUBWAY"), "without lineName, subway shelter falls back to SUBWAY even for tokyo architecture");
  assert.ok(!archOnly.faces.some((f) => f.paint.css === hexCss("#009bbf")), "without lineColor, subway shelter does not hardcode Tokyo teal");
});

test("tokyo skin paints distinct Japanese facades, kanban signs, chochin lanterns and street palette without shifting layout", () => {
  const project = registryWorld("society/canal-ward");
  assert.ok(project, "canal-ward fixture loads");

  const city = neighborhoodScene(project, true, false, baseDressing);
  const tokyo = neighborhoodScene(project, true, false, tokyoDressing);

  // Simulation bounds and building footprints/entrances remain identical.
  assert.deepEqual(tokyo.bounds, city.bounds);
  assert.equal(tokyo.buildings.size, city.buildings.size);
  for (const [id, cityB] of city.buildings) {
    const tokyoB = tokyo.buildings.get(id);
    assert.ok(tokyoB, `tokyo scene includes building ${id}`);
    assert.equal(tokyoB.x, cityB.x);
    assert.equal(tokyoB.z, cityB.z);
    assert.deepEqual(tokyoB.entrance, cityB.entrance);
    assert.equal(tokyoB.shell.width, cityB.shell.width);
    assert.equal(tokyoB.shell.depth, cityB.shell.depth);
    assert.equal(tokyoB.shell.height, cityB.shell.height);
  }

  const cityColors = new Set(city.mesh.faces.map((f) => f.paint.css));
  const tokyoColors = new Set(tokyo.mesh.faces.map((f) => f.paint.css));

  // Tokyo charcoal asphalt, bright-white crosswalks, yellow tenji tactile paving, sakura foliage and Yamanote green accents are present.
  assert.ok(tokyoColors.has(hexCss(TOKYO_ROAD)), "tokyo road uses deep charcoal asphalt");
  assert.ok(tokyoColors.has(hexCss(TOKYO_CROSSING)), "tokyo crosswalks use crisp bright white");
  assert.ok(tokyoColors.has(hexCss(TOKYO_TENJI)), "tokyo sidewalks include yellow tenji tactile strips");
  const hasSakura = tokyo.mesh.faces.some((f) => {
    const [r, g, b] = f.paint.rgb;
    return r > 0.72 && b > 0.62 && r > g + 0.08;
  });
  assert.ok(hasSakura, "tokyo trees include sakura pink blossoms");
  assert.ok(tokyoColors.has(hexCss(TOKYO_YAMANOTE_GREEN)), "tokyo streetscape includes Yamanote green accents");
  const hasLedPole = tokyo.mesh.faces.some((f) => f.paint.css === hexCss("#eef6ff") && f.paint.emissive);
  assert.ok(hasLedPole, "tokyo streets include cool-white LED street lamp poles");

  // Illuminated red chochin lanterns and kanban sign colors appear on Tokyo buildings.
  const hasRedLantern = tokyo.mesh.faces.some((f) => f.paint.css === hexCss("#df362b") && f.paint.emissive);
  assert.ok(hasRedLantern, "tokyo facades include glowing red chochin paper lanterns");
  const hasKanbanFace = tokyo.mesh.faces.some((f) => f.paint.css === hexCss("#f8fafc") && f.paint.emissive);
  assert.ok(hasKanbanFace, "tokyo commercial facades include illuminated vertical kanban signs");

  // Default city skin stays untouched (no Tokyo charcoal road or glowing chochin).
  assert.ok(!cityColors.has(hexCss(TOKYO_ROAD)), "default city skin does not use Tokyo charcoal road");
  assert.ok(!city.mesh.faces.some((f) => f.paint.css === hexCss("#df362b") && f.paint.emissive), "default city skin has no chochin");
});
