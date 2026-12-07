import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { validateSociety, type Society } from "@noopolis/model";
import {
  amsterdamSociety, berlinSociety, florenceSociety, parisSociety, tokyoSociety,
} from "../../../../simulation/catalog/index.ts";
import { cityMap, type CityMap, type MapWay } from "./city-map-data.ts";
import { WAY_SIDEWALK_LEFT, WAY_SIDEWALK_RIGHT, WAY_TUNNEL } from "./city-map-format.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { buildSidewalkNetwork } from "./city-map-sidewalks.ts";
import { DRIVABLE_WAYS, SIDEWALK_WIDTH, wayHalfWidth } from "./city-map-way-width.ts";
import { buildCrowdWalkIndex, placeVisibleCrowd } from "./street-crowd-placement.ts";
import type { Point2 } from "./street-path-types.ts";

interface AuditSegment {
  a: Point2;
  b: Point2;
  half: number;
}

interface CrossingZone {
  at: Point2;
  radius: number;
}

const CELL = 8;
const ckey = (cx: number, cz: number): number => (cx + 32768) * 65536 + (cz + 32768);

function carriagewayAudit(map: CityMap): (x: number, z: number) => boolean {
  const segCells = new Map<number, AuditSegment[]>();
  const crossCells = new Map<number, CrossingZone[]>();
  const ptKey = (p: Point2) => `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)}`;
  const vertices = new Map<string, { at: Point2; deg: number; maxHalf: number; foot: boolean; road: boolean }>();

  for (const way of map.ways) {
    if ((way.flags & WAY_TUNNEL) || way.points.length < 2) continue;
    const isRoad = DRIVABLE_WAYS.has(way.kind);
    const isFoot = way.kind === "footway" || way.kind === "pedestrian" || way.kind === "steps";
    const half = wayHalfWidth(way);
    for (let i = 0; i < way.points.length; i++) {
      const p = way.points[i]!, k = ptKey(p);
      let info = vertices.get(k);
      if (!info) vertices.set(k, (info = { at: p, deg: 0, maxHalf: 0, foot: false, road: false }));
      info.deg += (i > 0 ? 1 : 0) + (i + 1 < way.points.length ? 1 : 0);
      if (isRoad) { info.road = true; if (half > info.maxHalf) info.maxHalf = half; }
      if (isFoot) info.foot = true;
    }
    if (!isRoad) continue;
    for (let i = 0; i + 1 < way.points.length; i++) {
      const a = way.points[i]!, b = way.points[i + 1]!;
      const seg: AuditSegment = { a, b, half };
      const pad = half + 0.5;
      for (let cx = Math.floor((Math.min(a[0], b[0]) - pad) / CELL); cx <= Math.floor((Math.max(a[0], b[0]) + pad) / CELL); cx++) {
        for (let cz = Math.floor((Math.min(a[1], b[1]) - pad) / CELL); cz <= Math.floor((Math.max(a[1], b[1]) + pad) / CELL); cz++) {
          const k = ckey(cx, cz), list = segCells.get(k);
          if (list) list.push(seg); else segCells.set(k, [seg]);
        }
      }
    }
  }

  const pushCross = (at: Point2, radius: number): void => {
    for (let cx = Math.floor((at[0] - radius) / CELL); cx <= Math.floor((at[0] + radius) / CELL); cx++) {
      for (let cz = Math.floor((at[1] - radius) / CELL); cz <= Math.floor((at[1] + radius) / CELL); cz++) {
        const k = ckey(cx, cz), list = crossCells.get(k);
        if (list) list.push({ at, radius }); else crossCells.set(k, [{ at, radius }]);
      }
    }
  };
  for (const info of vertices.values()) {
    if (info.road && (info.deg >= 3 || info.foot)) pushCross(info.at, info.maxHalf + SIDEWALK_WIDTH + 0.5);
  }
  for (const item of map.furniture) {
    if (item.kind === "crossing" || item.kind === "signals") pushCross(item.at, 2.5);
  }

  return (x: number, z: number): boolean => {
    const k = ckey(Math.floor(x / CELL), Math.floor(z / CELL));
    const segs = segCells.get(k);
    if (!segs) return false;
    let onRoad = false;
    for (const seg of segs) {
      if (projectOnSegment([x, z], seg.a, seg.b).distance < seg.half - 0.02) {
        onRoad = true;
        break;
      }
    }
    if (!onRoad) return false;
    for (const zone of crossCells.get(k) ?? []) {
      if (Math.hypot(x - zone.at[0], z - zone.at[1]) <= zone.radius) return false;
    }
    return true;
  };
}

describe("city-map sidewalk projection", () => {
  it("offsets drivable ways onto drawn sidewalks, keeps pedestrian streets centred, and resolves a 4-way corner", () => {
    const ew: MapWay = {
      kind: "main", flags: WAY_SIDEWALK_LEFT | WAY_SIDEWALK_RIGHT, layer: 0, name: "East-West Ave",
      points: [[-30, 0], [0, 0], [30, 0]],
    };
    const ns: MapWay = {
      kind: "street", flags: WAY_SIDEWALK_LEFT | WAY_SIDEWALK_RIGHT, layer: 0, name: "North-South St",
      points: [[0, -30], [0, 0], [0, 30]],
    };
    const ped: MapWay = {
      kind: "pedestrian", flags: 0, layer: 0, name: "Plaza",
      points: [[30, 0], [50, 0]],
    };
    const result = buildSidewalkNetwork(
      [
        { way: ew, wayIndex: 0, surface: "sidewalk", points: ew.points },
        { way: ns, wayIndex: 1, surface: "sidewalk", points: ns.points },
        { way: ped, wayIndex: 2, surface: "pavement", points: ped.points },
      ],
      [ew, ns, ped],
      [],
    );

    const ewHalf = wayHalfWidth(ew);
    const nsHalf = wayHalfWidth(ns);
    const ewCorridors = result.corridors.filter((c) => c.way === ew);
    const nsCorridors = result.corridors.filter((c) => c.way === ns);
    assert.equal(ewCorridors.length, 2);
    assert.equal(nsCorridors.length, 2);
    for (const c of ewCorridors) {
      for (const [, z] of c.points) {
        assert.ok(Math.abs(z) > ewHalf && Math.abs(z) < ewHalf + SIDEWALK_WIDTH, `E-W sidewalk z=${z} lies on drawn sidewalk`);
      }
    }
    for (const c of nsCorridors) {
      for (const [x] of c.points) {
        assert.ok(Math.abs(x) > nsHalf && Math.abs(x) < nsHalf + SIDEWALK_WIDTH, `N-S sidewalk x=${x} lies on drawn sidewalk`);
      }
    }
    // 4-way intersection at (0, 0) resolves to a single shared corner node with zero crossing edges there.
    const crossingsAtOrigin = result.crossings.filter(([a, b]) => Math.hypot((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) < 5);
    assert.equal(crossingsAtOrigin.length, 0);
    // Pedestrian street stays walkable across its full width.
    const pedCorridor = result.corridors.find((c) => c.way === ped)!;
    assert.equal(pedCorridor.points[1]![1], 0);
    assert.ok(pedCorridor.halfWidth >= 0.8);
  });

  it("keeps crowd walkers inside narrow sidewalks without spilling into the carriageway", () => {
    const roadHalf = 1.3;
    const sidewalkZ = -(roadHalf + 0.42);
    const idx = buildCrowdWalkIndex(
      [{ from: [-40, 0.33, sidewalkZ], to: [40, 0.33, sidewalkZ], surface: "sidewalk", length: 80 }],
      [],
      ["coral", "blue"],
      [
        { kind: "family", weight: 0.4, minSize: 3, maxSize: 5 },
        { kind: "tour", weight: 0.2, minSize: 10, maxSize: 15, guide: true },
      ],
    );
    let total = 0, onRoad = 0;
    placeVisibleCrowd({
      index: idx,
      bounds: [-50, 50, -10, 10],
      crowd: { at: {}, travelling: 240 },
      recordedMoving: 0,
      seed: "sidewalk-clamp",
      renderTick: 100,
      residentScale: 0.7,
      emit: (_x, _y, z) => {
        total++;
        if (Math.abs(z) < roadHalf) onRoad++;
      },
    });
    assert.ok(total > 100);
    assert.equal(onRoad, 0, `${onRoad}/${total} crowd walkers spilled onto carriageway`);
  });

  const CITY_CASES: readonly { id: string; make: () => Society; maxShare: number }[] = [
    { id: "berlin", make: berlinSociety, maxShare: 0.02 },
    { id: "amsterdam", make: amsterdamSociety, maxShare: 0.025 },
    { id: "paris", make: parisSociety, maxShare: 0.02 },
    { id: "tokyo", make: tokyoSociety, maxShare: 0.02 },
    { id: "florence", make: florenceSociety, maxShare: 0.05 },
  ];

  for (const { id, make, maxShare } of CITY_CASES) {
    it(`keeps ${id} walk network and crowd walkers off vehicle carriageways away from crossings`, () => {
      const map = cityMap(id);
      const isRoadAwayFromCrossing = carriagewayAudit(map);
      const project = validateSociety(make());
      const scene = cityMapScene(project, true, true);
      const { walk, ports } = scene.streetPaths;

      // Every port remains connected to the city gate.
      const gate = ports.get(project.id)!;
      const fromGate = walk.paths(gate.walk);
      for (const [portId, port] of ports) {
        assert.ok(Number.isFinite(fromGate.distance(port.walk)), `${id} port ${portId} stays reachable on foot`);
      }

      // Crowd walkers sampled across the city stay off vehicle carriageways away from crossings.
      const idx = buildCrowdWalkIndex(walk.edges, []);
      let total = 0, onRoad = 0;
      placeVisibleCrowd({
        index: idx,
        bounds: map.bounds as [number, number, number, number],
        crowd: { at: {}, travelling: 800 },
        recordedMoving: 0,
        seed: `${id}:audit`,
        renderTick: 1800,
        residentScale: scene.residentScale ?? 0.7,
        maxTotal: 1000,
        emit: (x, _y, z) => {
          total++;
          if (isRoadAwayFromCrossing(x, z)) onRoad++;
        },
      });
      assert.ok(total > 200, `${id} emitted ${total} crowd walkers`);
      const share = onRoad / total;
      assert.ok(
        share <= maxShare,
        `${id}: ${(share * 100).toFixed(1)}% (${onRoad}/${total}) of crowd walkers on carriageway away from crossings (limit ${(maxShare * 100).toFixed(0)}%)`,
      );
    }, 60_000);
  }
});
