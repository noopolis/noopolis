// Unit tests of the statue kit: every statue record has a type label, a source and a doubt, each type stands at its real
// proportions on a plinth, and placing turns and moves it. The guard that fails on the base is pompeii-statues-guard.test.ts.
import assert from "node:assert/strict";
import { test } from "vitest";
import { drawStatue, drawStatueModel, facingToYaw, statueModels, statueRecords, statueTypes, type StatueType } from "./pompeii-statues.ts";
import type { StatueSink, V3 } from "./pompeii-statue-geometry.ts";

const record = (): { sink: StatueSink; points: V3[]; faces: () => number; triangles: () => number } => {
  const points: V3[] = []; let faces = 0, tris = 0;
  return {
    sink: { face: (p) => { points.push(...p); faces++; tris += Math.max(1, p.length - 2); } },
    points, faces: () => faces, triangles: () => tris,
  };
};
const extent = (points: readonly V3[], axis: 0 | 1 | 2): [number, number] => [Math.min(...points.map((p) => p[axis])), Math.max(...points.map((p) => p[axis]))];

test("every statue record names a type with a label, its heads and its basis, and a source and doubt of its own", () => {
  assert.ok(statueRecords.length >= 4);
  for (const r of statueRecords) {
    const type = statueTypes[r.type];
    assert.ok(type.label && type.basis && type.heads >= 7 && type.heads <= 8, r.id);
    for (const key of ["object", "context", "date", "location", "scale", "material", "pose", "surviving", "repairs", "source", "uncertainty"] as const)
      assert.ok(r[key], r.id + " " + key);
    assert.equal(statueModels[r.id]?.type, r.type);
  }
  assert.equal(statueTypes["dancing-satyr"].status, "attested");
  assert.equal(statueModels["capitolium-triad-jupiter"]?.type, "seated-god");
  assert.equal(statueModels["capitolium-triad-jupiter"]?.heightM, 3.0);
  assert.throws(() => drawStatue(record().sink, "no-such-statue", { x: 0, y: 0, z: 0, yaw: 0 }));
});

test("each type stands at its height, on a plinth, within its detail budget", () => {
  for (const type of Object.keys(statueTypes) as StatueType[]) {
    const { sink, points, faces } = record();
    drawStatueModel(sink, { id: type, type, finish: "marble", heightM: 2, plinth: "block", plinthM: 1 }, { x: 0, y: 0, z: 0, yaw: 0 });
    const [low, high] = extent(points, 1);
    const maxFaces = type === "seated-god" ? 2600 : type === "isis-cult" || type === "isis-portico" ? 1900 : 900;
    assert.ok(faces() > 60 && faces() < maxFaces, type + " face count: " + faces());
    assert.ok(Math.abs(low) < 1e-9, type + " rests on its plinth foot");
    assert.ok(high >= 1 + 2 * .96 && high <= 1 + 2 * 1.06, type + " height " + (high - 1));
  }
});

test("Isis cella best-guess cult statue and attested NW portico MANN 976 keep distinct scales, statuses and LODs", () => {
  const cultClose = record(), cultFar = record(), portClose = record();
  drawStatue(cultClose.sink, "isis-cella-isis-reconstructed", { x: 0, y: 0, z: 0, yaw: facingToYaw("+u") }, { detail: "close" });
  drawStatue(cultFar.sink, "isis-cella-isis-reconstructed", { x: 0, y: 0, z: 0, yaw: facingToYaw("+u") }, { detail: "far" });
  drawStatue(portClose.sink, "isis-portico-isis-mann976", { x: 0, y: 0, z: 0, yaw: facingToYaw("+u") }, { detail: "close" });
  const [cLo, cHi] = extent(cultClose.points, 1), [fLo, fHi] = extent(cultFar.points, 1), [pLo, pHi] = extent(portClose.points, 1);
  assert.ok(Math.abs(cLo) < 1e-9 && Math.abs(fLo) < 1e-9 && Math.abs(pLo) < 1e-9, "Isis statues rest cleanly on y=0");
  assert.ok(cHi >= 1.22 && cHi <= 1.34, "Isis cella cult statue height " + cHi.toFixed(2));
  assert.ok(fHi >= 1.18 && fHi <= 1.34, "Isis cella far LOD height " + fHi.toFixed(2));
  assert.ok(pHi >= 0.80 && pHi <= 0.90, "MANN 976 portico Isis height " + pHi.toFixed(2));
  assert.ok(cultClose.triangles() >= 1400 && cultClose.triangles() <= 3800, "Isis close triangles: " + cultClose.triangles());
  assert.ok(cultFar.triangles() < cultClose.triangles() * .35, "Isis far LOD cuts triangles: " + cultFar.triangles());
  assert.equal(statueRecords.find((r) => r.id === "isis-cella-isis-reconstructed")?.status, "reconstructed");
  assert.equal(statueRecords.find((r) => r.id === "isis-portico-isis-mann976")?.status, "attested");
});

test("Capitolium Jupiter close and far LODs keep coherent scale, silhouette, and sacred-lane facing", () => {
  const close = record(), far = record(), noSceptre = record();
  drawStatue(close.sink, "capitolium-triad-jupiter", { x: 0, y: 0, z: 0, yaw: facingToYaw("+u") }, { detail: "close" });
  drawStatue(far.sink, "capitolium-triad-jupiter", { x: 0, y: 0, z: 0, yaw: facingToYaw("+u") }, { detail: "far" });
  drawStatue(noSceptre.sink, "capitolium-triad-jupiter", { x: 0, y: 0, z: 0, yaw: facingToYaw("+u") }, { detail: "close", sceptre: false });
  const [cLo, cHi] = extent(close.points, 1), [fLo, fHi] = extent(far.points, 1);
  assert.ok(Math.abs(cLo) < 1e-9 && Math.abs(fLo) < 1e-9, "throne rests cleanly on base");
  assert.ok(cHi >= 2.95 && cHi <= 3.12, "close Jupiter height " + cHi.toFixed(2));
  assert.ok(fHi >= 2.90 && fHi <= 3.12, "far Jupiter height " + fHi.toFixed(2));
  assert.ok(close.triangles() >= 1800 && close.triangles() <= 5500, "close Jupiter triangles: " + close.triangles());
  assert.ok(far.triangles() <= 900 && far.triangles() < close.triangles() * .35, "far LOD cuts triangles: " + far.triangles());
  assert.ok(noSceptre.faces() < close.faces(), "sceptre attribute can be toggled by sacred records");
  assert.equal(facingToYaw("+u"), 0);
  assert.equal(facingToYaw("-u"), Math.PI);
  assert.equal(facingToYaw("+v"), Math.PI / 2);
  assert.equal(facingToYaw("-v"), -Math.PI / 2);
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

