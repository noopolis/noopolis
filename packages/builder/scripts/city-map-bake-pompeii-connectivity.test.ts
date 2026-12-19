// Regression guards for Pompeii walk-graph connectivity (no severed streets, islands or dead-end blowup),
// synthetic infill street clearance, and surveyed city-gate footprints, masonry clearance and 0-snap passages.
import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { StreetGraph, inFootprint, type Point2 } from "../src/worlds/shared/layout/index.ts";
import { cityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { nearestOnRing } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import { wayHalfWidth } from "../src/worlds/engines/street/layout/city-map-way-width.ts";
import { POMPEII_GATE_SPECS, gateLocalFrame } from "./city-map-bake-pompeii-gates.ts";

const WALK_KINDS = new Set(["main", "street", "pedestrian", "footway", "steps"]);
const CART_KINDS = new Set(["main", "street"]);
const qKey = ([x, z]: readonly [number, number]): string => `${Math.round(x * 10)},${Math.round(z * 10)}`;

const distSegPt = (p: Point2, a: Point2, b: Point2): { d: number; proj: Point2 } => {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
  const t = l2 > 1e-12 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)) : 0;
  const proj: Point2 = [a[0] + dx * t, a[1] + dz * t];
  return { d: Math.hypot(p[0] - proj[0], p[1] - proj[1]), proj };
};

// Solid pier, bastion and curtain-tie masonry boxes [u0, u1, v0, v1] (metres) in each gate's surveyed frame.
const GATE_MASONRY_BOXES: Readonly<Record<string, readonly (readonly [number, number, number, number])[]>> = {
  "Porta di Ercolano": [
    [2.225, 3.18, -9.15, -4.15], [2.225, 3.18, -1.15, 1.15], [2.225, 3.18, 4.15, 9.15],
    [-3.18, -2.225, -9.15, -4.15], [-3.18, -2.225, -1.15, 1.15], [-3.18, -2.225, 4.15, 9.15],
    [4.55, 6.3, -9.15, 9.15], [-6.3, -4.55, -1.0, 9.15], [-15.6, -6.3, 1.5, 5.3], [6.34, 9.3, 9.17, 12.17],
  ],
  "Porta Vesuvio": [
    [2.325, 4.925, 1.3, 5.1], [-4.925, -2.325, 1.3, 5.1],
    [4.935, 8.745, -2.2, 3.9], [-7.575, -4.935, -3.8, 3.9],
    [2.345, 4.905, -5.1, 1.28], [-4.905, -2.345, -5.1, 1.28],
    [8.765, 13.0, -1.7, 1.7], [-16.5, -7.595, -4.2, -0.6],
  ],
  "Porta Nola": [
    [1.75, 4.85, -2.7, 2.7], [-4.85, -1.75, -2.7, 2.7],
    [1.75, 5.05, 2.72, 17.6], [-5.05, -1.75, 2.72, 35.6],
    [4.85, 7.4, 15.0, 19.6], [-6.4, -5.07, 34.4, 38.6],
    [1.77, 4.75, -6.4, -2.72], [-4.75, -1.77, -6.4, -2.72],
  ],
  "Porta Sarno": [
    [1.8, 5.2, -2.9, 2.9], [-5.2, -1.8, -2.9, 2.9],
    [1.8, 5.4, 2.92, 20.2], [-5.4, -1.8, 2.92, 22.2],
    [-11.4, -5.42, 18.6, 22.4],
    [1.82, 4.8, -7.0, -2.92], [-4.8, -1.82, -7.0, -2.92],
  ],
  "Porta Nocera": [
    [1.85, 5.15, -2.95, 2.95], [-5.15, -1.85, -2.95, 2.95],
    [1.85, 5.3, 2.97, 15.0], [-5.3, -1.85, 2.97, 15.2],
    [5.32, 7.2, 11.0, 15.0], [-9.8, -5.32, 11.6, 15.2],
    [1.87, 4.6, -6.0, -2.97], [-4.6, -1.87, -6.0, -2.97],
  ],
  "Porta di Stabia": [
    [1.85, 3.8, -3.0, -2.05], [1.85, 5.25, -2.04, 3.0], [-5.25, -1.85, -3.0, 3.0],
    [1.85, 5.4, 3.02, 21.6], [-5.4, -1.85, 3.02, 13.2],
    [5.42, 7.7, 16.4, 21.6], [-8.8, -5.42, 7.8, 13.2],
  ],
};

function buildStrictGraph(ways: ReturnType<typeof cityMap>["ways"], kinds: ReadonlySet<string>): { g: StreetGraph; nodes: Point2[] } {
  const g = new StreetGraph();
  const nodes: Point2[] = [];
  const seen = new Map<string, Point2>();
  const add = (p: Point2): Point2 => {
    const k = qKey(p);
    let hit = seen.get(k);
    if (!hit) { hit = p; seen.set(k, p); nodes.push(p); }
    return hit;
  };
  for (const w of ways) {
    if (!kinds.has(w.kind) || w.points.length < 2) continue;
    for (let i = 1; i < w.points.length; i++) {
      const a = add(w.points[i - 1]!), b = add(w.points[i]!);
      if (a !== b) g.link([a[0], 0, a[1]], [b[0], 0, b[1]], w.kind);
    }
  }
  return { g, nodes };
}

test("Pompeii walk graph preserves ancient streets, avoids new islands or dead ends, and keeps 50-door routing >= base", () => {
  const map = cityMap("pompeii");
  const adj = new Map<string, Set<string>>();
  const ptOf = new Map<string, Point2>();
  for (const w of map.ways) {
    if (!WALK_KINDS.has(w.kind)) continue;
    for (let i = 1; i < w.points.length; i++) {
      const a = w.points[i - 1]!, b = w.points[i]!, ka = qKey(a), kb = qKey(b);
      if (ka === kb) continue;
      ptOf.set(ka, a); ptOf.set(kb, b);
      let sa = adj.get(ka); if (!sa) adj.set(ka, (sa = new Set())); sa.add(kb);
      let sb = adj.get(kb); if (!sb) adj.set(kb, (sb = new Set())); sb.add(ka);
    }
  }
  const visited = new Set<string>();
  const compSizes: number[] = [];
  const compOf = new Map<string, number>();
  for (const k of adj.keys()) {
    if (visited.has(k)) continue;
    const q = [k]; visited.add(k); let sz = 0; const cid = compSizes.length;
    while (q.length) {
      const u = q.pop()!; sz++; compOf.set(u, cid);
      for (const nb of adj.get(u) ?? []) if (!visited.has(nb)) { visited.add(nb); q.push(nb); }
    }
    compSizes.push(sz);
  }
  const mainComp = compSizes.indexOf(Math.max(...compSizes));
  let deadEnds = 0;
  for (const nbs of adj.values()) if (nbs.size === 1) deadEnds++;

  // Base had 19 components and 133 dead ends; clipping must add zero new islands or dead ends.
  assert.ok(compSizes.length <= 19, `walk graph has ${compSizes.length} components (base limit <= 19)`);
  assert.ok(deadEnds <= 133, `walk graph has ${deadEnds} dead ends (base limit <= 133)`);

  // Vicolo di Championnet stays connected to Via Marina and the main walk component.
  const champ = map.ways.find((w) => w.name === "Vicolo di Championnet");
  const marina = map.ways.find((w) => w.name === "Via Marina");
  assert.ok(champ && marina, "Vicolo di Championnet and Via Marina present");
  assert.equal(compOf.get(qKey(champ.points[0]!)), mainComp, "Vicolo di Championnet connected to main walk component");
  assert.equal(compOf.get(qKey(marina.points[0]!)), mainComp, "Via Marina connected to main walk component");

  // Deterministic 50-door route check across visible non-ruin Pompeii buildings (base: 44/50 to Forum, 38/50 door-to-door).
  const walkWays = map.ways.filter((w) => WALK_KINDS.has(w.kind));
  const nodesArr = [...ptOf.entries()];
  const nearestNodeKey = (p: Point2): string => {
    let best = nodesArr[0]![0], bd = Infinity;
    for (const [k, pt] of nodesArr) {
      const d = Math.hypot(pt[0] - p[0], pt[1] - p[1]);
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  };
  const visible = map.buildings.filter((b) => !b.hidden && !b.outline && b.use !== "ruin" && (b.rings[0]?.length ?? 0) >= 3);
  const eligible = visible
    .filter((b) => b.box[0] > -240 && b.box[1] < 270 && b.box[2] > -130 && b.box[3] < 155)
    .map((b) => {
      let best = { d: Infinity, curb: b.centre };
      for (const v of b.rings[0]!) {
        for (const w of walkWays) {
          for (let i = 1; i < w.points.length; i++) {
            const r = distSegPt(v, w.points[i - 1]!, w.points[i]!);
            if (r.d < best.d) best = { d: r.d, curb: r.proj };
          }
        }
      }
      return { b, ...best };
    })
    .filter((x) => x.d * CITY_UNIT <= 12.0)
    .sort((a, c) => (Math.round(a.b.centre[0] * 10) - Math.round(c.b.centre[0] * 10)) || (Math.round(a.b.centre[1] * 10) - Math.round(c.b.centre[1] * 10)));

  let seed = 20261219;
  const rand = (): number => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const pool = [...eligible];
  const sample50: typeof eligible = [];
  while (sample50.length < 50 && pool.length) sample50.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]!);

  let toForum = 0, doorToDoor = 0;
  for (let i = 0; i < sample50.length; i++) {
    const ka = nearestNodeKey(sample50[i]!.curb);
    const kb = nearestNodeKey(sample50[(i + 1) % sample50.length]!.curb);
    if (compOf.get(ka) === mainComp) toForum++;
    if (compOf.get(ka) === compOf.get(kb)) doorToDoor++;
  }
  assert.ok(toForum >= 44, `50-door route to Forum is ${toForum}/50 (base limit >= 44/50)`);
  assert.ok(doorToDoor >= 38, `50-door door-to-door is ${doorToDoor}/50 (base limit >= 38/50)`);

  // Former synthetic infill street clashes on #980 ([18.1, -75.1]) and r9-i9-p12 ([2.3, -48.0]) stay clear.
  const streetWays = map.ways.filter((w) => ["main", "street", "pedestrian"].includes(w.kind));
  for (const [label, tx, tz] of [["#980", 18.1, -75.1], ["r9-i9-p12", 2.3, -48.0]] as const) {
    const parcel = visible.find((x) => Math.hypot(x.centre[0] - tx, x.centre[1] - tz) < 3);
    assert.ok(parcel, `parcel ${label} present`);
    for (const w of streetWays) {
      const hwM = wayHalfWidth(w) * CITY_UNIT;
      for (let i = 1; i < w.points.length; i++) {
        const a = w.points[i - 1]!, c = w.points[i]!;
        const steps = Math.max(1, Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) * CITY_UNIT));
        for (let s = 0; s <= steps; s++) {
          const p: Point2 = [a[0] + ((c[0] - a[0]) * s) / steps, a[1] + ((c[1] - a[1]) * s) / steps];
          if (inFootprint(p, parcel.rings)) {
            const pen: number = nearestOnRing(p, parcel.rings[0]!).distance * CITY_UNIT + hwM;
            assert.fail(`street ${w.name ?? "(infill)"} cuts through ${label} by ${pen.toFixed(2)} m`);
          }
        }
      }
    }
  }
});

test("all 7 Pompeii city gates sit on surveyed footprints, stay clear of masonry/walls, and connect with strict 0-snap", () => {
  const map = cityMap("pompeii");
  const cartStrict = buildStrictGraph(map.ways, CART_KINDS);
  const walkStrict = buildStrictGraph(map.ways, WALK_KINDS);

  const routeConnected = (gr: { g: StreetGraph; nodes: Point2[] }, aPt: Point2, bPt: Point2): boolean => {
    const nearest = (p: Point2): Point2 =>
      gr.nodes.reduce((best, n) => (Math.hypot(n[0] - p[0], n[1] - p[1]) < Math.hypot(best[0] - p[0], best[1] - p[1]) ? n : best), gr.nodes[0]!);
    const a = nearest(aPt), b = nearest(bPt);
    const path = gr.g.paths([a[0], 0, a[1]]).to([b[0], 0, b[1]]);
    return Boolean(path && path.length > 0);
  };

  for (const spec of POMPEII_GATE_SPECS) {
    const b = map.buildings.find((x) => !x.hidden && x.name === spec.name);
    assert.ok(b, `gate building present: ${spec.name}`);
    const centre: Point2 = spec.centre ? [spec.centre[0], spec.centre[1]] : [-190.75, 113.25];
    const f = gateLocalFrame(centre, spec.outDeg);

    // Every non-Marina gate (including Porta di Ercolano) sits on its surveyed P-LOD footprint centre.
    if (spec.centre) {
      const offM = Math.hypot(b.centre[0] - spec.centre[0], b.centre[1] - spec.centre[1]) * CITY_UNIT;
      assert.ok(offM <= 0.5, `${spec.name} baked centre offset ${offM.toFixed(2)} m exceeds 0.5 m`);
    }

    // Zero road segments cross any gate pier, bastion or wall tie-in masonry box.
    const boxes = GATE_MASONRY_BOXES[spec.name] ?? [];
    for (const w of map.ways) {
      if (!["main", "street", "pedestrian"].includes(w.kind)) continue;
      for (let i = 1; i < w.points.length; i++) {
        const uv0 = f.toUV(w.points[i - 1]!), uv1 = f.toUV(w.points[i]!);
        if (Math.min(Math.hypot(uv0[0], uv0[1]), Math.hypot(uv1[0], uv1[1])) > 55) continue;
        const steps = Math.max(2, Math.ceil(Math.hypot(uv1[0] - uv0[0], uv1[1] - uv0[1]) / 0.5));
        for (let s = 0; s <= steps; s++) {
          const u = uv0[0] + ((uv1[0] - uv0[0]) * s) / steps;
          const v = uv0[1] + ((uv1[1] - uv0[1]) * s) / steps;
          for (const [u0, u1, v0, v1] of boxes) {
            assert.equal(
              u >= u0 - 0.15 && u <= u1 + 0.15 && v >= v0 - 0.15 && v <= v1 + 0.15,
              false,
              `${spec.name} road ${w.name ?? "(suburban)"} crosses gate masonry at uv=(${u.toFixed(1)}, ${v.toFixed(1)})`,
            );
          }
        }
      }
    }

    // Zero unnamed fortification wall curtains obstruct any gate passage/bastion wallSkipBox.
    if (spec.wallSkipBox) {
      const [u0, u1, v0, v1] = spec.wallSkipBox;
      for (const r of map.buildings) {
        if (r.hidden || r.use !== "ruin" || r.name) continue;
        const [u, v] = f.toUV(r.centre);
        assert.equal(
          u >= u0 && u <= u1 && v >= v0 && v <= v1,
          false,
          `${spec.name} blocked by fortification wall ruin #${r.index} at uv=(${u.toFixed(1)}, ${v.toFixed(1)})`,
        );
      }
    }

    // Strict 0-snap connectivity across every gate passage (walk for all 7; cart for all 6 wheeled gates).
    const inPt = f.at(0, -18), outPt = f.at(0, 28);
    assert.equal(routeConnected(walkStrict, inPt, outPt), true, `${spec.name} walk passage disconnected at 0-snap`);
    if (spec.id !== "porta-marina") {
      assert.equal(routeConnected(cartStrict, inPt, outPt), true, `${spec.name} cart passage disconnected at 0-snap`);
    }
  }

  // Porta di Capua is not fabricated and the misaligned generic tomb clash at [190.65, 77.85] is absent.
  assert.equal(map.buildings.filter((b) => /capua/i.test(b.name ?? "")).length, 0, "Porta di Capua not fabricated");
  const noceraClash = map.buildings.filter(
    (b) => !b.hidden && !b.name && b.use === "civic" && Math.hypot(b.centre[0] - 190.65, b.centre[1] - 77.85) < 5,
  );
  assert.equal(noceraClash.length, 0, "no generic civic box overlapping Tomb of Aninia Didime at Porta Nocera");
});
