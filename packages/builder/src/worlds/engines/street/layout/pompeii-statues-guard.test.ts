// Guard (runs on the base too): the Faun's atrium statue is a modelled figure of limbs and a head standing on its plinth,
// not a stack of blocks. It reads the faces of the house mesh's `<plot>/27/faun-statue` owner, which the base has, so on
// the base it fails because the statue is a handful of boxes, not because a module is missing.
import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMap } from "./city-map-data.ts";
import { mapBuildingId, mapVisits } from "./city-map-visit.ts";
import { pompeiiHouse } from "./pompeii-house-plan.ts";
import { pompeiiHouseMesh } from "./pompeii-house-kit.ts";

const map = cityMap("pompeii");
const faun = map.buildings.flatMap((b) => { const p = pompeiiHouse(b); return p?.special === "faun" ? [p] : []; })[0];
const capitolium = map.buildings.find((b) => !b.hidden && !b.outline && b.partOf === undefined && b.name === "Temple of Jupiter");

// The statue's spot in the atrium impluvium (P-LOD space 27), in the house's metres.
const [FX, FZ] = [-10.16, -8.91];

test("the Faun's dancing satyr is a modelled figure on its plinth, not a stack of boxes", () => {
  assert.ok(faun);
  const owner = pompeiiHouseMesh(faun, true).owners.get(faun.id + "/27/faun-statue");
  assert.ok(owner, "the statue has an owner");
  const here = owner.faces.filter((f) => f.points.every((p) => Math.hypot(p[0]! - FX, p[2]! - FZ) < .5 && p[1]! > .1));
  assert.ok(here.length > 120, "limbs and a head, not boxes: " + here.length + " faces on the plinth");
  const top = Math.max(...here.flatMap((f) => f.points.map((p) => p[1]!)));
  assert.ok(top > 1.3 && top < 1.9, "plinth and satyr stand to " + top.toFixed(2) + " m");
});

test("the Capitolium central Jupiter is an anatomically modelled sculpture, not a 6-box effigy", () => {
  assert.ok(capitolium, "Capitolium building found in Pompeii map");
  const opened = mapVisits(map, new Set()).open(mapBuildingId(capitolium.index));
  const fixtures = opened?.building.frame?.fixtures;
  assert.ok(fixtures, "Capitolium opens with cutaway fixtures");
  const faces = fixtures.flatMap((fl) => fl.faces);
  assert.ok(faces.length > 2000, "Capitolium cutaway includes sculpted Jupiter faces, got " + faces.length);
  const maxY = Math.max(...faces.flatMap((f) => f.points.map((p) => p[1]!)));
  assert.ok(maxY > 2.5, "colossal Jupiter crown rises cleanly above the raised podium and cult base");
});
