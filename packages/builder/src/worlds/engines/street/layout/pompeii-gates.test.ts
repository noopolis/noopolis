// Guards every attested Pompeii AD 79 city gate: surveyed axes/footprints, clear cart & footway passages,
// blocking-wall skips, Porta di Capua non-fabrication, AD 79 masonry finishes, picking and road connectivity.
import assert from "node:assert/strict";
import { test } from "vitest";
import { StreetGraph, citySolids, inFootprint, pointInRing, type Point2 } from "../../../shared/layout/index.ts";
import { cityMap } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { mapBuildingId, mapVisits } from "./city-map-visit.ts";
import {
  ERCOLANO_TOMBS, NOCERA_TOMBS, POMPEII_GATE_SPECS, PORTA_DI_CAPUA_AUDIT,
  gateFrame, gateGrade,
} from "./pompeii-gates-data.ts";

function drawGate(name: string) {
  const map = cityMap("pompeii");
  const b = map.buildings.find((lot) => !lot.hidden && lot.name === name);
  assert.ok(b, `gate building exists: ${name}`);
  const lm = mapLandmark(map, b);
  assert.ok(lm, `gate landmark exists: ${name}`);
  const m = citySolids();
  const top = lm.draw(m, map, b);
  const skipped = new Set(lm.skip ? lm.skip(map, b) : []);
  const bounds = lm.bounds ? lm.bounds(map, b) : b.box;
  return { map, b, lm, m, top, skipped, bounds };
}

function facesInBox(
  faces: ReturnType<typeof citySolids>["faces"],
  map: ReturnType<typeof cityMap>,
  f: ReturnType<typeof gateFrame>,
  uLo: number, uHi: number, vLo: number, vHi: number, hLo: number, hHi: number,
): number {
  let count = 0;
  for (const face of faces) {
    let fu0 = Infinity, fu1 = -Infinity, fv0 = Infinity, fv1 = -Infinity, fh0 = Infinity, fh1 = -Infinity;
    for (const [x, y, z] of face.points) {
      const [u, v] = f.toUV([x!, z!]);
      const h = (y! - gateGrade(map, [x!, z!])) * M;
      if (u < fu0) fu0 = u;
      if (u > fu1) fu1 = u;
      if (v < fv0) fv0 = v;
      if (v > fv1) fv1 = v;
      if (h < fh0) fh0 = h;
      if (h > fh1) fh1 = h;
    }
    if (fu1 > uLo && fu0 < uHi && fv1 > vLo && fv0 < vHi && fh1 > hLo && fh0 < hHi) count++;
  }
  return count;
}

test("Porta di Ercolano has a clear triple-arched plan, open central vantage court and immediate Via dei Sepolcri tombs", () => {
  const spec = POMPEII_GATE_SPECS["Porta di Ercolano"]!;
  const f = gateFrame(spec.centre, spec.outDeg);
  const { map, m, skipped } = drawGate("Porta di Ercolano");

  // Central 4.45 m carriage passage and both 1.37 m side pedestrian footways stay strictly clear.
  assert.equal(facesInBox(m.faces, map, f, -1.95, 1.95, -9.15, 9.15, 0.15, 3.2), 0, "central cartway clear");
  assert.equal(facesInBox(m.faces, map, f, -1.95, 1.95, -5.0, 5.0, 3.5, 9.0), 0, "central vantage court open to sky");
  assert.equal(facesInBox(m.faces, map, f, 3.35, 4.4, -9.15, 9.15, 0.35, 2.5), 0, "SW pedestrian footway clear");
  assert.equal(facesInBox(m.faces, map, f, -4.4, -3.35, -9.15, 9.15, 0.35, 2.5), 0, "NE pedestrian footway clear");

  // Both outer and inner central vaults and side footway vaults exist at surveyed heights.
  assert.ok(facesInBox(m.faces, map, f, -1.8, 1.8, 6.0, 8.8, 4.0, 6.2) > 4, "outer central vault present");
  assert.ok(facesInBox(m.faces, map, f, -1.8, 1.8, -8.8, -6.0, 4.0, 6.2) > 4, "inner central vault present");
  assert.ok(facesInBox(m.faces, map, f, 3.3, 4.4, -8.0, 8.0, 2.8, 4.2) > 4, "SW footway vault present");
  assert.ok(facesInBox(m.faces, map, f, -4.4, -3.3, -8.0, 8.0, 2.8, 4.2) > 4, "NE footway vault present");

  // Blocking fortification walls crossing Via delle Tombe are skipped.
  assert.ok(skipped.size >= 3, "skips blocking outer walls at Ercolano");

  // Every immediate Via dei Sepolcri approach tomb emits ground-anchored solids outside the gate.
  for (const tomb of ERCOLANO_TOMBS) {
    const [tu, tv] = f.toUV(tomb.centre);
    assert.ok(facesInBox(m.faces, map, f, tu - 1.5, tu + 1.5, tv - 1.5, tv + 1.5, 0.2, tomb.heightM + 0.5) > 0,
      `Ercolano approach tomb drawn: ${tomb.label}`);
  }

  // Authentic opus vittatum mixtum + white stucco finishes present.
  const finishes = new Set(m.faces.map((face) => face.paint.finish));
  for (const expected of ["incertum", "yellowTuff", "latericium", "marbledStucco", "limestone", "basalt"] as const) {
    assert.ok(finishes.has(expected), `Porta di Ercolano uses ${expected}`);
  }
});

test("all 7 attested gates have clear passages, wall skips, zero neighbor overlap, covering bounds and no fabricated Porta di Capua", () => {
  const map = cityMap("pompeii");
  assert.equal(Object.keys(POMPEII_GATE_SPECS).length, 7);
  assert.equal(PORTA_DI_CAPUA_AUDIT.attested, false);
  assert.equal(map.buildings.some((b) => /capua/i.test(b.name ?? "")), false, "Porta di Capua is never fabricated");

  // Continuous curtain wall exists at the disproven Porta di Capua / Torre IX site.
  const wallNearTorreIX = map.buildings.some((b) =>
    !b.hidden && b.use === "ruin"
    && Math.hypot(b.centre[0] - PORTA_DI_CAPUA_AUDIT.centre[0], b.centre[1] - PORTA_DI_CAPUA_AUDIT.centre[1]) * M < 18);
  assert.ok(wallNearTorreIX, "continuous fortification wall stands at Torre IX (disproven Porta di Capua)");

  for (const [name, spec] of Object.entries(POMPEII_GATE_SPECS)) {
    const { b, m, skipped, bounds } = drawGate(name);
    const f = gateFrame(spec.centre, spec.outDeg);
    const clearHalf = spec.clearSpanM / 2 - 0.25;
    const vMax = Math.max(spec.depthM / 2, ...spec.outerBastionM) + 2;
    const vMin = -spec.depthM / 2;

    if (name !== "Porta Marina") {
      // Clear roadway passage through the gate and bastion funnel (no twisted piers or retaining plinth dams).
      assert.equal(facesInBox(m.faces, map, f, -clearHalf, clearHalf, vMin, vMax, 0.25, 3.0), 0,
        `${name} carriageway is clear of gate geometry`);
      // Vault soffit rises cleanly over the carriage passage.
      assert.ok(facesInBox(m.faces, map, f, -clearHalf, clearHalf, -spec.depthM / 2, spec.depthM / 2 + 1, 3.4, 7.6) > 4,
        `${name} has overhead vaulted arch`);
    }

    // No unskipped fortification wall cuts across the gate passage or bastion funnel.
    for (const w of map.buildings) {
      if (w.hidden || w.use !== "ruin" || skipped.has(w.index)) continue;
      if (Math.hypot(w.centre[0] - spec.centre[0], w.centre[1] - spec.centre[1]) * M > vMax + 15) continue;
      const uvs = w.rings[0]!.map((p) => f.toUV(p));
      const wu0 = Math.min(...uvs.map((p) => p[0])), wu1 = Math.max(...uvs.map((p) => p[0]));
      const wv0 = Math.min(...uvs.map((p) => p[1])), wv1 = Math.max(...uvs.map((p) => p[1]));
      const blocks = wu1 > -clearHalf && wu0 < clearHalf && wv1 > vMin && wv0 < vMax;
      assert.equal(blocks, false, `${name} unskipped wall #${w.index} blocks passage`);
    }

    // No gate or tomb solid overlaps any non-skipped neighbor building above grade.
    for (const nb of map.buildings) {
      if (nb.hidden || nb.use === "ruin" || nb.index === b.index || skipped.has(nb.index)) continue;
      if (Math.hypot(nb.centre[0] - spec.centre[0], nb.centre[1] - spec.centre[1]) * M > 50) continue;
      const ring = nb.rings[0]!;
      for (const face of m.faces) {
        for (const [x, y, z] of face.points) {
          if ((y! - gateGrade(map, [x!, z!])) * M > 0.25) {
            assert.equal(pointInRing([x!, z!], ring), false, `${name} overlaps neighbor b#${nb.index} (${nb.name ?? nb.use})`);
          }
        }
      }
    }

    // Expanded BackdropIndex bounds cover all emitted vertices so gate bastions and tombs never clip.
    for (const face of m.faces) {
      for (const [x, , z] of face.points) {
        assert.ok(x! >= bounds[0] - 0.5 && x! <= bounds[1] + 0.5 && z! >= bounds[2] - 0.5 && z! <= bounds[3] + 0.5,
          `${name} vertex [${x!.toFixed(1)},${z!.toFixed(1)}] inside bounds [${bounds.map((n) => n.toFixed(1)).join(",")}]`);
      }
    }
  }

  // Porta Nocera draws all 11 immediate necropolis tomb shapes.
  const noc = drawGate("Porta Nocera");
  const nocF = gateFrame(POMPEII_GATE_SPECS["Porta Nocera"]!.centre, POMPEII_GATE_SPECS["Porta Nocera"]!.outDeg);
  for (const tomb of NOCERA_TOMBS) {
    const [tu, tv] = nocF.toUV(tomb.centre);
    assert.ok(facesInBox(noc.m.faces, map, nocF, tu - 2, tu + 2, tv - 2, tv + 2, 0.2, tomb.heightM + 0.5) > 0,
      `Nocera necropolis tomb drawn: ${tomb.label}`);
  }
});

test("every attested Pompeii gate stays pickable and connects inside-to-outside road and foot paths", () => {
  const map = cityMap("pompeii");
  const visits = mapVisits(map, new Set());

  const buildGraph = (kinds: ReadonlySet<string>, snapUnits: number) => {
    const g = new StreetGraph();
    const nodes: Point2[] = [];
    const canonical = (p: Point2): Point2 => {
      for (const n of nodes) {
        if (Math.hypot(n[0] - p[0], n[1] - p[1]) <= snapUnits) return n;
      }
      nodes.push(p);
      return p;
    };
    for (const w of map.ways) {
      if (!kinds.has(w.kind) || w.points.length < 2) continue;
      for (let i = 1; i < w.points.length; i++) {
        const p0 = w.points[i - 1]!, p1 = w.points[i]!;
        const steps = Math.max(1, Math.ceil(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / 6));
        let prev = canonical(p0);
        for (let s = 1; s <= steps; s++) {
          const t = s / steps;
          const next = canonical([p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t]);
          g.link([prev[0], 0, prev[1]], [next[0], 0, next[1]], w.kind);
          prev = next;
        }
      }
    }
    return { g, nodes };
  };

  const cartGraph = buildGraph(new Set(["main", "street"]), 0.16);
  const walkGraph = buildGraph(new Set(["main", "street", "pedestrian", "footway", "service", "steps"]), 0.16);
  const nearest = (nodes: readonly Point2[], pt: Point2): Point2 => {
    let best = nodes[0]!, bd = Infinity;
    for (const n of nodes) {
      const d = Math.hypot(n[0] - pt[0], n[1] - pt[1]);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  };

  for (const [name, spec] of Object.entries(POMPEII_GATE_SPECS)) {
    const b = map.buildings.find((lot) => !lot.hidden && lot.name === name)!;
    // Find a solid interior point of the gate's pick prism (handles Porta Marina's C-shaped footprint).
    let pickPt: Point2 = b.centre;
    if (!inFootprint(pickPt, b.rings)) {
      outer: for (let x = b.box[0]; x <= b.box[1]; x += 0.3) {
        for (let z = b.box[2]; z <= b.box[3]; z += 0.3) {
          if (inFootprint([x, z], b.rings)) { pickPt = [x, z]; break outer; }
        }
      }
    }
    const picked = visits.pick([pickPt[0], b.top + 8, pickPt[1]], [0, -1, 0]);
    assert.equal(picked, mapBuildingId(b.index), `${name} picks its building id`);
    assert.equal(visits.title(picked!), name, `${name} pick title matches`);

    const f = gateFrame(spec.centre, spec.outDeg);
    const inPt = f.at(0, -18), outPt = f.at(0, 28);
    // Walkers use main roads, streets and pedestrian paths (Porta Marina is pedestrian-only).
    const activeWalk = spec.carriesCarts ? cartGraph : walkGraph;
    const wA = nearest(activeWalk.nodes, inPt), wB = nearest(activeWalk.nodes, outPt);
    const walkLegs = activeWalk.g.paths([wA[0], 0, wA[1]]).to([wB[0], 0, wB[1]]);
    assert.ok(walkLegs && walkLegs.length > 0, `${name} has connected inside-to-outside walk path`);

    if (spec.carriesCarts) {
      const cA = nearest(cartGraph.nodes, inPt), cB = nearest(cartGraph.nodes, outPt);
      const cartLegs = cartGraph.g.paths([cA[0], 0, cA[1]]).to([cB[0], 0, cB[1]]);
      assert.ok(cartLegs && cartLegs.length > 0, `${name} has connected inside-to-outside cart path`);
    }
  }
});
