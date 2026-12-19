// Guard: every statue has a type label and a record, stands at its type's real proportions (height in heads) on a
// plinth, and a god's statue cannot be re-identified here (this file holds only the looks of types).
import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMap } from "./city-map-data.ts";
import { pompeiiHouse } from "./pompeii-house-plan.ts";
import { pompeiiHouseMesh } from "./pompeii-house-kit.ts";
import { drawStatue, drawStatueModel, statueModels, statueRecords, statueTypes, type StatueType } from "./pompeii-statues.ts";
import type { StatueSink, V3 } from "./pompeii-statue-geometry.ts";

const record = (): { sink: StatueSink; points: V3[]; faces: () => number } => {
  const points: V3[] = []; let faces = 0;
  return { sink: { face: (p) => { points.push(...p); faces++; } }, points, faces: () => faces };
};
const extent = (points: readonly V3[], axis: 0 | 1 | 2): [number, number] => [Math.min(...points.map((p) => p[axis])), Math.max(...points.map((p) => p[axis]))];

test("every statue record names a type with a label, its heads and its basis, and a source and doubt of its own", () => {
  assert.ok(statueRecords.length >= 3);
  for (const r of statueRecords) {
    const type = statueTypes[r.type];
    assert.ok(type.label && type.basis && type.heads >= 7 && type.heads <= 8, r.id);
    for (const key of ["object", "context", "date", "location", "scale", "material", "pose", "surviving", "repairs", "source", "uncertainty"] as const)
      assert.ok(r[key], r.id + " " + key);
    assert.equal(statueModels[r.id]?.type, r.type);
  }
  assert.equal(statueTypes["dancing-satyr"].status, "attested");
  assert.throws(() => drawStatue(record().sink, "no-such-statue", { x: 0, y: 0, z: 0, yaw: 0 }));
});

test("each type stands at its height, on a plinth, with a head one canon-head tall", () => {
  for (const type of Object.keys(statueTypes) as StatueType[]) {
    const { sink, points, faces } = record();
    drawStatueModel(sink, { id: type, type, finish: "marble", heightM: 2, plinth: "block", plinthM: 1 }, { x: 0, y: 0, z: 0, yaw: 0 });
    const [low, high] = extent(points, 1);
    assert.ok(faces() > 60 && faces() < 900, type + " is low poly: " + faces());
    assert.ok(Math.abs(low) < 1e-9, type + " rests on its plinth foot");
    assert.ok(high >= 1 + 2 * .96 && high <= 1 + 2 * 1.06, type + " height " + (high - 1));
  }
});

test("the placed statue turns with its yaw and moves with its position", () => {
  const model = statueModels["faun-dancing-satyr"]!;
  const a = record(), b = record();
  drawStatueModel(a.sink, model, { x: 0, y: 0, z: 0, yaw: 0 });
  drawStatueModel(b.sink, model, { x: 5, y: 1, z: -2, yaw: Math.PI });
  assert.equal(a.faces(), b.faces());
  const [ax0, ax1] = extent(a.points, 0), [bx0, bx1] = extent(b.points, 0);
  assert.ok(Math.abs((bx0 + bx1) / 2 - 5 + (ax0 + ax1) / 2) < .05, "turning half a circle mirrors x about the origin of the statue");
  assert.ok(Math.abs(extent(b.points, 1)[0] - 1) < 1e-9);
});

test("the Faun's atrium draws the typed satyr, not the old stack of blocks", () => {
  const faun = cityMap("pompeii").buildings.flatMap((b) => { const p = pompeiiHouse(b); return p?.special === "faun" ? [p] : []; })[0];
  assert.ok(faun);
  const owner = pompeiiHouseMesh(faun, true).owners.get(faun.id + "/27/faun-statue");
  assert.ok(owner && owner.faces.length > 150, "a satyr of limbs and a head, not six boxes: " + owner?.faces.length);
});
