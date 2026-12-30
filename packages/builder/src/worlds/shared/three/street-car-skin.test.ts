// The render-side contract of a crash: longitudinal sheets, attached lamp and plate, separate glass and four wheels.
// Exercise a local bend on the decoded vertices of every body. The instanced source must stay usable for the next car.
import assert from "node:assert/strict";
import { test } from "vitest";
import type { BufferGeometry } from "three";
import { STREET_CAR_IDS, STREET_CAR_SPECS } from "./street-car-catalog.ts";
import * as close from "./street-car-close.ts";
import { loadCarModel } from "./street-car-models.ts";
import { streetCarPart } from "./street-car-paint.ts";

function range(mesh: BufferGeometry, name: string) {
  const part = mesh.getAttribute("carPart"), points = mesh.getAttribute("position"), row = streetCarPart(name, close);
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < part.count; i++) if (part.getX(i) === row) {
    const z = points.getZ(i);
    min = Math.min(min, z);
    max = Math.max(max, z);
  }
  assert.ok(Number.isFinite(max - min), name);
  return { min, max };
}

for (const id of STREET_CAR_IDS) test(id + " carries its front fittings through a bend without changing the source", async () => {
  const model = await loadCarModel(id, "close", true);
  const { body, glass } = model;
  assert.ok(glass);
  const { min, max } = range(body, "car_paint");
  const { lengthM } = STREET_CAR_SPECS[id];
  assert.ok(Math.abs(max - min - lengthM) < .20);
  // A slice at any station across the length meets the sheet on both sides of the centre line.
  const stations = new Uint8Array(96);
  const p = body.getAttribute("position"), part = body.getAttribute("carPart"), faces = body.getIndex()!;
  const paint = streetCarPart("car_paint"), trim = streetCarPart("car_trim");
  for (let f = 0; f < faces.count; f += 3) {
    const a = faces.getX(f), b = faces.getX(f + 1), c = faces.getX(f + 2);
    if (part.getX(a) !== paint && part.getX(a) !== trim) continue;
    const low = Math.min(p.getZ(a), p.getZ(b), p.getZ(c)), high = Math.max(p.getZ(a), p.getZ(b), p.getZ(c));
    const start = Math.max(0, Math.floor((low - min) * stations.length / (max - min)));
    const end = Math.min(stations.length, Math.ceil((high - min) * stations.length / (max - min)));
    const sides = Number(Math.min(p.getX(a), p.getX(b), p.getX(c)) < 0) + 2 * Number(Math.max(p.getX(a), p.getX(b), p.getX(c)) > 0);
    for (let j = start; j < end; j++) stations[j] = stations[j]! | sides;
  }
  assert.equal(stations.indexOf(0), -1);
  assert.ok(stations.every((mask) => mask === 3), "continuous left and right sheets");
  for (const [source, parts] of [[body, ["car_paint", "car_plate_yellow", "car_bulb"]], [glass, ["car_lens"]]] as const) {
    const bent = source.clone(), points = bent.getAttribute("position");
    const before = parts.map((name) => range(source, name));
    for (let i = 0; i < points.count; i++) {
      const t = Math.max(0, points.getZ(i) - (max - .75));
      points.setY(i, points.getY(i) + .09 * Math.sin(t * 7));
      points.setZ(i, points.getZ(i) - .36 * t ** 2);
    }
    assert.ok(points.array.every(Number.isFinite));
    for (const [i, name] of parts.entries()) {
      const moved = range(bent, name);
      assert.ok(moved.max < before[i]!.max - .025, name);
      assert.deepEqual(range(source, name), before[i]);
    }
    const back = source === body ? "car_taillight" : "car_window";
    assert.equal(range(bent, back).min, range(source, back).min);
    bent.dispose();
    source.dispose();
  }
});

// Compare the decoded sheets, including their split normals. An edge belongs to a hole only if a second face
// does not meet it. A painted lip on the bottom of a lamp may previously have belonged to the light.
function edges(mesh: BufferGeometry, stock: boolean) {
  const pos = mesh.getAttribute("position"), rows = mesh.getAttribute("carPart"), faces = mesh.getIndex()!;
  const paint = streetCarPart("car_paint"), lamp = streetCarPart("car_taillight");
  const uses = new Map<string, number>();
  const points = new Map<string, number[]>();
  const key = (i: number) => [pos.getX(i), pos.getY(i), pos.getZ(i)].map(x => Math.round(x * 10000)).join(",");
  for (let k = 0; k < faces.count; k += 3) {
    const row = rows.getX(faces.getX(k));
    if (row !== paint && (!stock || row !== lamp)) continue;
    for (let i = 0; i < 3; i++) {
      const a = faces.getX(k + i), b = faces.getX(k + (i + 1) % 3);
      const id = [key(a), key(b)].sort().join("/");
      uses.set(id, 1 + (uses.get(id) ?? 0));
      points.set(id, [pos.getX(a) + pos.getX(b), pos.getY(a) + pos.getY(b), pos.getZ(a) + pos.getZ(b),
        Math.hypot(pos.getX(a) - pos.getX(b), pos.getY(a) - pos.getY(b), pos.getZ(a) - pos.getZ(b))]);
    }
  }
  return [...points].filter(([key, p]) => stock || (p[3]! > .001 && uses.get(key) === 1)).map(([, p]) => p);
}

for (const id of STREET_CAR_IDS) test(id + " keeps its skin, door shuts and reflector behind the lenses", async () => {
  const { body: base } = await loadCarModel(id, "near", false);
  const { body } = await loadCarModel(id, "close", false);
  try {
    checkLining(body);
    assert.ok(edges(body, false).length <= edges(base, false).length, "no additional open edges");
    const stock = edges(base, true);
    for (const point of edges(body, false)) {
      assert.ok(stock.some(p => point.every((x, i) => Math.abs(x - p[i]!) < .001)), "new cut in the sheet at " + point.join(","));
    }
    const p = body.getAttribute("position"), row = body.getAttribute("carPart"), shade = body.getAttribute("carLight");
    const gap = streetCarPart("car_gap", close);
    const paint = streetCarPart("car_paint"), lamp = streetCarPart("car_taillight");
    const model = STREET_CAR_IDS.indexOf(id);
    const heights = [new Set<number>(), new Set<number>()];
    const sill = new Set<number>();
    const tail = range(body, "car_paint").min;
    let across = 0;
    for (let i = 0; i < row.count; i++) {
      if (row.getX(i) === gap) {
        if (p.getZ(i) < tail + .64) sill.add(Math.round(p.getX(i) * 40));
        if (Math.abs(p.getX(i)) > .58 && Math.abs(p.getZ(i)) < .72) {
          heights[Number(p.getX(i) > 0)]!.add(Math.floor(p.getY(i) * 50));
          // The two edges carry opposite directions across the shut, even when it projects to less than one pixel.
          assert.ok(Math.abs(shade.getZ(i) - .5) > .43, "missing direction across a door");
          across |= shade.getZ(i) > .5 ? 2 : 1;
        }
      }
      if (row.getX(i) === paint) {
        assert.equal(Math.round(shade.getX(i) * 255), model, "one door profile across every triangle of the paint");
      }
      if (row.getX(i) === paint || row.getX(i) === lamp) {
        assert.ok(shade.getW(i) ** 2 > .73, "a corner blackens the door or a rear reflector");
      }
    }
    const widths: number[] = [], faces = body.getIndex()!;
    for (let k = 0; k < faces.count; k += 3) {
      const a = faces.getX(k), b = faces.getX(k + 1), c = faces.getX(k + 2);
      if (row.getX(a) !== gap || Math.abs(p.getZ(a)) > .72) continue;
      const edge = (i: number, j: number) => Math.hypot(p.getX(i) - p.getX(j), p.getY(i) - p.getY(j), p.getZ(i) - p.getZ(j));
      widths.push(Math.min(edge(a, b), edge(b, c), edge(c, a)));
    }
    const median = widths.sort((a, b) => a - b)[Math.floor(widths.length / 2)]!;
    assert.ok(Math.abs(median - .004) < .0003, `door gap is ${median * 1000} mm`);
    assert.equal(across, 3);
    for (const side of heights) {
      let run = 0, longest = 0;
      for (let h = 0; h < 90; h++) {
        run = side.has(h) ? run + 1 : 0;
        longest = Math.max(longest, run);
      }
      assert.ok(longest >= 12, "continuous door seams on both sides");
    }
    assert.ok(sill.size >= 25, "missing reveal under rear opening");
  } finally { base.dispose(); body.dispose(); }
});

// A panel can be unbroken and still show a black triangle if cabin trim pokes through the metal.
// Index the upper lining in 5 cm squares, then project its corners onto every outward side triangle.
function checkLining(body: BufferGeometry) {
  const pos = body.getAttribute("position"), rows = body.getAttribute("carPart"), faces = body.getIndex()!;
  const paint = streetCarPart("car_paint"), dash = streetCarPart("car_dash", close), panel = streetCarPart("car_plastic", close);
  const corners = new Map<number, number[]>(), cell = (value: number) => Math.floor(value * 20);
  for (let i = 0; i < pos.count; i++) {
    const row = rows.getX(i);
    if ((row !== dash && row !== panel) || pos.getY(i) < .82 || Math.abs(pos.getX(i)) < .53) continue;
    const k = cell(pos.getY(i)) * 200 + cell(pos.getZ(i)), list = corners.get(k) ?? [];
    list.push(i);
    corners.set(k, list);
  }
  for (let k = 0; k < faces.count; k += 3) {
    const i = faces.getX(k), j = faces.getX(k + 1), l = faces.getX(k + 2);
    if (rows.getX(i) !== paint) continue;
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), side = Math.sign(x);
    if (Math.min(Math.abs(x), Math.abs(pos.getX(j)), Math.abs(pos.getX(l))) < .49) continue;
    const by = pos.getY(j), bz = pos.getZ(j), cy = pos.getY(l), cz = pos.getZ(l);
    const det = (by - y) * (cz - z) - (cy - y) * (bz - z);
    if (side * det < 1e-8) continue;
    for (let a = cell(Math.min(y, by, cy)); a <= cell(Math.max(y, by, cy)); a++) {
      for (let b = cell(Math.min(z, bz, cz)); b <= cell(Math.max(z, bz, cz)); b++) {
        for (const q of corners.get(a * 200 + b) ?? []) {
          const dy = pos.getY(q) - y, dz = pos.getZ(q) - z;
          const u = (dy * (cz - z) - dz * (cy - y)) / det, v = (dz * (by - y) - dy * (bz - z)) / det;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const skin = x + (pos.getX(j) - x) * u + (pos.getX(l) - x) * v;
          assert.ok(side * (pos.getX(q) - skin) <= .0002, "cabin comes through a painted panel");
        }
      }
    }
  }
}

// The five pressed bodies have round trim on the distant models. A painted
// opening must not have a second, seven millimetre black line beside it.
for (const [id, centre] of [
  ["saloon-mid", -.245], ["box-city", -.241], ["hatch-classic", -.375], ["suv-large", -.157], ["pickup-crew", .106],
] as const) test(id + " has no tube along the centre door edge", async () => {
  const { body } = await loadCarModel(id, "close", false);
  try {
    const p = body.getAttribute("position"), rows = body.getAttribute("carPart"), tri = body.getIndex()!;
    const trim = streetCarPart("car_trim");
    for (let k = 0; k < tri.count; k += 3) {
      const i = tri.getX(k);
      if (rows.getX(i) !== trim || Math.abs(p.getX(i)) < .61) continue;
      const points = [i, tri.getX(k + 1), tri.getX(k + 2)];
      if (points.every(v => p.getY(v) < .48) || points.every(v => p.getY(v) > .84)) continue;
      assert.ok(points.some(v => Math.abs(p.getZ(v) - centre) > .004), "duplicate trim");
    }
  } finally { body.dispose(); }
});
