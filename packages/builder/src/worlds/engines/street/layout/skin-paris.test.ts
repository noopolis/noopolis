import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids } from "../../../shared/layout/city-solids.ts";
import { shellPaint } from "../three/city-backdrop-buildings.ts";
import { backdropPalette } from "../three/city-backdrop-palette.ts";
import { hashOf, rgb, type Rgb } from "../three/city-backdrop-sink.ts";
import {
  ASPHALT, BALLAST, BUSWAY, CLINKER, COPING, COVER, CYCLE, DECK, FOOTWAY, GROOVE,
  KERB, LAND, PAINT, PARK_PATH, PEDESTRIAN, PIT, QUAY_SHADOW, SERVICE, SIDEWALK,
  STEEL, STEPS, TRAM_BED, WATER,
} from "../three/city-ground-layers.ts";
import type { MapBuilding } from "./city-map-data.ts";
import type { BuildingUse, RoofShape } from "./city-map-format.ts";
import { amsterdamElmColor } from "./skin-amsterdam.ts";
import {
  PARIS_IDFM_BLUE, PARIS_LIMESTONE, PARIS_RATP_GREEN, PARIS_ROAD,
  PARIS_VERT_WAGON, PARIS_WALK, PARIS_WATER, PARIS_WATER_DEEP,
  isParisArt, parisHouse, parisLantern, parisLimestone, parisMorrisColumn,
  parisPlaneTreeColor, parisWallaceFountain, parisWorkplace,
} from "./skin-paris.ts";
import { parisInteriorFinishes } from "./skin-paris-interiors.ts";
import {
  CONCIERGERIE_LOOK, GARE_DE_LYON_LOOK, HOTEL_DE_VILLE_LOOK, LOUVRE_LOOK,
  NOTRE_DAME_LOOK, POMPIDOU_LOOK, SAINTE_CHAPELLE_LOOK, SAINT_EUSTACHE_LOOK,
} from "./skin-paris-landmarks.ts";
import type { StreetDressing } from "./street-dressing.ts";
import type { StreetLamp } from "./street-path-types.ts";
import type { StreetBuilding } from "./street-scene.ts";

const hexToCss = (hex: string): string => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${n >> 16},${(n >> 8) & 255},${n & 255})`;
};

const rgbToHex = (color: Rgb): string =>
  "#" + color.map((c) => Math.round(c * 255).toString(16).padStart(2, "0")).join("");

const parisDressing: StreetDressing = {
  roofName: () => {},
  parkName: () => {},
  boardName: () => {},
  architecture: "paris",
};

function makeBuilding(overrides: Partial<StreetBuilding> = {}): StreetBuilding {
  return {
    id: "paris-lot-1",
    name: "Immeuble Haussmann",
    kind: "house",
    use: "house",
    members: [],
    plan: { floors: [[], [], []] },
    district: "marais",
    x: 0,
    z: 0,
    side: -1,
    shell: { width: 3.4, depth: 3.2, base: 0.51, height: 3.1, first: 0, end: 0 },
    entrance: [0.68, 0.51, 1.618],
    anchor: [0, 0, 0],
    unitSites: [],
    ...overrides,
  };
}

function makeMapBuilding(index: number, use: BuildingUse, year: number, roof: RoofShape = "unknown"): MapBuilding {
  return {
    index,
    rings: [[[0, 0], [4, 0], [4, 3], [0, 3]]],
    use,
    roof,
    top: 6,
    base: 0,
    year,
    centre: [2, 1.5],
    box: [0, 4, 0, 3],
  };
}

test("paris colour helpers and dressing predicate match measured swatches", () => {
  assert.equal(PARIS_WATER, "#4a605d");
  assert.equal(PARIS_WATER_DEEP, "#3d4e47");
  assert.equal(PARIS_ROAD, "#63676b");
  assert.equal(PARIS_WALK, "#8f8d88");
  assert.equal(PARIS_IDFM_BLUE, "#6ec4e8");
  assert.equal(PARIS_RATP_GREEN, "#00aa91");
  assert.equal(PARIS_VERT_WAGON, "#233b34");
  assert.equal(PARIS_LIMESTONE, "#d4c5ab");
  assert.equal(isParisArt(parisDressing), true);
  assert.equal(isParisArt({ roofName() {}, parkName() {}, boardName() {}, architecture: "amsterdam" }), false);
  assert.equal(isParisArt(undefined), false);
  assert.ok(parisLimestone(0).startsWith("#"));
  assert.ok(parisLimestone(-1).startsWith("#"));
  assert.ok(parisPlaneTreeColor(2).startsWith("#"));
  assert.ok(parisPlaneTreeColor(-3).startsWith("#"));
});

test("parisHouse draws Haussmann limestone, wrought-iron balconies, zinc mansard, and mitrons", () => {
  const solids = citySolids();
  const house = makeBuilding({ id: "haussmann-14" });
  parisHouse(solids, house, parisDressing);

  assert.equal(house.shell.first, 0);
  assert.ok(house.shell.end > house.shell.first);
  assert.ok(solids.faces.length > 40);
  assert.ok(solids.owners.has("haussmann-14"));

  const colors = new Set(solids.faces.map((f) => f.paint.css));
  assert.ok(colors.has(hexToCss("#292c30")), "charcoal wrought-iron balcony present");
  assert.ok(colors.has(hexToCss("#7d8794")), "standing-seam zinc mansard present");
  assert.ok(colors.has(hexToCss("#a45d3c")), "terracotta mitrons chimney pots present");
  assert.ok(colors.has(hexToCss(PARIS_WALK)), "Paris mastic sidewalk apron present");
  assert.ok(house.anchor[1] > house.shell.base + house.shell.height);
});

test("parisWorkplace draws limestone civic/brasserie facade with balconies and mansard roof", () => {
  const solids = citySolids();
  const brasserie = makeBuilding({
    id: "brasserie-rivoli",
    kind: "workplace",
    use: "cafe",
    plan: { floors: [[], [], []] },
    shell: { width: 5.3, depth: 3.92, base: 0.52, height: 4.64, first: 0, end: 0 },
    entrance: [0, 0.53, 2.023],
  });
  parisWorkplace(solids, brasserie, parisDressing);

  assert.ok(brasserie.shell.end > brasserie.shell.first);
  const colors = new Set(solids.faces.map((f) => f.paint.css));
  assert.ok(colors.has(hexToCss("#292c30")), "iron balcony present");
  assert.ok(colors.has(hexToCss("#7d8794")), "zinc mansard present");
  assert.ok(colors.has(hexToCss(PARIS_VERT_WAGON)), "vert wagon porte-cochere door present");

  const schoolSolids = citySolids();
  const lycee = makeBuilding({
    id: "lycee-henri",
    kind: "school",
    use: "school",
    plan: { floors: [[], []] },
    shell: { width: 6.15, depth: 3.59, base: 0.52, height: 3.21, first: 0, end: 0 },
    entrance: [0, 0.53, 1.858],
  });
  parisWorkplace(schoolSolids, lycee, parisDressing);
  const schoolColors = new Set(schoolSolids.faces.map((f) => f.paint.css));
  assert.ok(schoolColors.has(hexToCss("#4c5259")), "Angers slate roof on civic/school building");
  assert.ok(schoolColors.has(hexToCss("#f6ecd0")), "civic clock dial present");
});

test("parisLantern, parisWallaceFountain, and parisMorrisColumn emit vert wagon street furniture", () => {
  const lampSolids = citySolids();
  const lamp: StreetLamp = { id: "lamp-1", base: [0, 0.33, 0], center: [0, 1.8, 0], emission: [0, 1.8, 0], radius: 3 };
  parisLantern(lampSolids, lamp, 0.56, 1, 0);
  assert.ok(lampSolids.faces.length > 0);
  assert.ok(lampSolids.faces.some((f) => f.paint.emissive && f.paint.css === hexToCss("#f8dfa0")));
  assert.ok(lampSolids.faces.some((f) => f.paint.css === hexToCss(PARIS_VERT_WAGON)));

  const fountainSolids = citySolids();
  parisWallaceFountain(fountainSolids, 2, 0.33, -1);
  assert.ok(fountainSolids.faces.length > 30);
  assert.ok(fountainSolids.faces.some((f) => f.paint.css === hexToCss(PARIS_VERT_WAGON)));
  const maxY = Math.max(...fountainSolids.faces.flatMap((f) => f.points.map((p) => p[1] ?? 0)));
  assert.ok(Math.abs(maxY - (0.33 + 1.13)) < 0.05, "Wallace fountain stands ~2.71 m (1.13 units) tall");

  const morrisSolids = citySolids();
  parisMorrisColumn(morrisSolids, -2, 0.33, 1);
  assert.ok(morrisSolids.faces.length > 40);
  assert.ok(morrisSolids.faces.some((f) => f.paint.css === hexToCss(PARIS_VERT_WAGON)));
  assert.ok(morrisSolids.faces.some((f) => f.paint.css === hexToCss("#c83c2b")));
});

test("parisInteriorFinishes defines all four Parisian residential typologies", () => {
  assert.deepEqual(Object.keys(parisInteriorFinishes).sort(), [
    "faubourg",
    "haussmann",
    "hotel-particulier",
    "post-haussmann",
  ]);
  assert.equal(parisInteriorFinishes["haussmann"]?.floors?.["living"], "#b28352");
  assert.deepEqual(parisInteriorFinishes["haussmann"]?.hall, ["#e9e4d7", "#2c2c2b"]);
  assert.equal(parisInteriorFinishes["haussmann"]?.tiles, "#f2eee4");

  assert.equal(parisInteriorFinishes["faubourg"]?.floors?.["living"], "#8e6540");
  assert.equal(parisInteriorFinishes["faubourg"]?.floors?.["kitchen"], "#9c563b");
  assert.equal(parisInteriorFinishes["faubourg"]?.beams, "#4f3827");
  assert.equal(parisInteriorFinishes["faubourg"]?.tiles, "#ece6d8");

  assert.equal(parisInteriorFinishes["hotel-particulier"]?.floors?.["living"], "#9c6e42");
  assert.deepEqual(parisInteriorFinishes["hotel-particulier"]?.hall, ["#e4ded0", "#55595c"]);
  assert.equal(parisInteriorFinishes["hotel-particulier"]?.tiles, "#e8e2d3");

  assert.equal(parisInteriorFinishes["post-haussmann"]?.floors?.["living"], "#a87c4f");
  assert.deepEqual(parisInteriorFinishes["post-haussmann"]?.hall, ["#e4ded3", "#62686e"]);
  assert.equal(parisInteriorFinishes["post-haussmann"]?.tiles, "#eeeae0");
});

test("paris landmarks export measured palettes from colours.md", () => {
  assert.equal(NOTRE_DAME_LOOK.stone, "#d4c5ab");
  assert.equal(NOTRE_DAME_LOOK.lead, "#6e747c");
  assert.equal(SAINTE_CHAPELLE_LOOK.glass, "#4a4fd4");
  assert.equal(SAINTE_CHAPELLE_LOOK.vault, "#1d2b53");
  assert.equal(LOUVRE_LOOK.stone, "#dac8b4");
  assert.equal(LOUVRE_LOOK.slate, "#4c5259");
  assert.equal(HOTEL_DE_VILLE_LOOK.stone, "#cfc3a5");
  assert.equal(HOTEL_DE_VILLE_LOOK.slate, "#4b5159");
  assert.equal(POMPIDOU_LOOK.stone, "#eceef0");
  assert.ok(POMPIDOU_LOOK.paint.includes("#1d64a8"));
  assert.equal(CONCIERGERIE_LOOK.stone, "#a69684");
  assert.equal(CONCIERGERIE_LOOK.slate, "#4b5159");
  assert.equal(SAINT_EUSTACHE_LOOK.stone, "#dac8b4");
  assert.equal(SAINT_EUSTACHE_LOOK.copper, "#4f7d73");
  assert.equal(GARE_DE_LYON_LOOK.stone, "#d4c5ab");
  assert.equal(GARE_DE_LYON_LOOK.lead, "#5d6878");
  assert.equal(GARE_DE_LYON_LOOK.dial, "#f7ecc8");
  assert.equal(GARE_DE_LYON_LOOK.trim, "#8da0b0");
});

test("backdropPalette('amsterdam') is byte-identical to existing Amsterdam constants", () => {
  const ams = backdropPalette("amsterdam");
  assert.equal(ams.buildings.gableHouses, true);

  const uses: readonly BuildingUse[] = ["house", "shop", "church", "civic", "works", "houseboat", "station", "ruin"];
  const years = [0, 1650, 1860, 1920, 1970];
  for (const [ui, use] of uses.entries()) {
    for (const [yi, year] of years.entries()) {
      const b = makeMapBuilding(ui * 13 + yi + 1, use, year, use === "church" ? "gabled" : "unknown");
      const [expectedWall, expectedRoof] = shellPaint(b);
      const seed = hashOf(b.index);
      const gable = use === "house" && b.roof === "unknown";
      assert.equal(rgbToHex(ams.buildings.wallColor(b, seed)), expectedWall, `wall ${use} ${year}`);
      assert.equal(rgbToHex(ams.buildings.roofColor(b, gable, false, seed)), expectedRoof, `roof ${use} ${year}`);
    }
  }

  assert.deepEqual(ams.ground, {
    land: LAND,
    water: WATER,
    quayShadow: QUAY_SHADOW,
    coping: COPING,
    cover: COVER,
    sidewalk: SIDEWALK,
    kerb: KERB,
    footway: FOOTWAY,
    parkPath: PARK_PATH,
    steps: STEPS,
    cycle: CYCLE,
    clinker: CLINKER,
    service: SERVICE,
    pedestrian: PEDESTRIAN,
    asphalt: ASPHALT,
    busway: BUSWAY,
    deck: DECK,
    tramBed: TRAM_BED,
    ballast: BALLAST,
    pit: PIT,
    paint: PAINT,
    steel: STEEL,
    groove: GROOVE,
  });

  assert.deepEqual(ams.detail.bollard, rgb("#5e211b"));
  assert.deepEqual(ams.detail.bollardCap, rgb("#6f2a22"));
  assert.deepEqual(ams.detail.wood, rgb("#8c6a48"));
  assert.deepEqual(ams.detail.iron, rgb("#2b2f2d"));
  assert.deepEqual(ams.detail.bin, rgb("#34493c"));
  assert.deepEqual(ams.detail.binLid, rgb("#25302a"));
  assert.deepEqual(ams.detail.hoop, rgb("#a3a7a6"));
  assert.deepEqual(ams.detail.fence, rgb("#2b302d"));
  assert.deepEqual(ams.detail.railing, rgb("#3e4542"));
  assert.deepEqual(ams.detail.wall, rgb("#7c4c3b"));
  assert.deepEqual(ams.detail.wallCap, rgb("#9e988e"));
  assert.deepEqual(ams.detail.kerb, rgb("#a7a39a"));
  assert.deepEqual(ams.detail.coping, rgb("#8f8a81"));
  assert.deepEqual(ams.detail.quayWall, rgb("#4b3930"));
  assert.deepEqual(ams.detail.parapet, rgb("#3a3230"));
  for (let i = 0; i < 10; i++) {
    const treeSeed = hashOf(i + 7919);
    assert.deepEqual(ams.detail.treeColor(treeSeed), rgb(amsterdamElmColor(treeSeed >>> 4)));
  }

  assert.deepEqual(ams.nightSignature.light, [1.0, 0.07, 0.16]);
  assert.deepEqual(ams.nightSignature.windowGlow, [1.0, 0.08, 0.2]);
});

test("backdropPalette('paris') uses measured Seine, limestone, zinc, setts, and golden-amber night signature", () => {
  const paris = backdropPalette("paris");
  assert.equal(paris.buildings.gableHouses, false);
  assert.deepEqual(paris.ground.water.color, rgb(PARIS_WATER));
  assert.deepEqual(paris.ground.quayShadow.color, rgb(PARIS_WATER_DEEP));
  assert.deepEqual(paris.ground.asphalt.color, rgb(PARIS_ROAD));
  assert.deepEqual(paris.ground.sidewalk.color, rgb(PARIS_WALK));
  assert.deepEqual(paris.ground.coping.color, rgb("#a69b8a"));
  assert.deepEqual(paris.ground.parkPath.color, rgb("#c5b699"));
  assert.deepEqual(paris.ground.cover.grass.color, rgb("#4e6934"));
  assert.deepEqual(paris.ground.cycle.color, rgb("#5d6d68"));

  assert.deepEqual(paris.detail.bollard, rgb("#2e3236"));
  assert.deepEqual(paris.detail.bin, rgb(PARIS_VERT_WAGON));
  assert.deepEqual(paris.detail.quayWall, rgb("#847a69"));
  assert.deepEqual(paris.detail.parapet, rgb("#8f877b"));

  assert.deepEqual(paris.nightSignature.light, [0.95, 0.68, 0.30]);
  assert.deepEqual(paris.nightSignature.windowGlow, [0.98, 0.78, 0.42]);

  const haussmann = makeMapBuilding(7, "house", 1875, "mansard");
  const hWall = rgbToHex(paris.buildings.wallColor(haussmann, hashOf(haussmann.index)));
  const hRoof = rgbToHex(paris.buildings.roofColor(haussmann, false, false, hashOf(haussmann.index)));
  assert.ok(["#d4c5ab", "#dac8b4", "#cfc3a5", "#c8beaa", "#a69684"].includes(hWall));
  assert.ok(["#7d8794", "#5d6878", "#6e747c", "#4c5259"].includes(hRoof));
});
