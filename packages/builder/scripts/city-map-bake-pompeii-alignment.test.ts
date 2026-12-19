// Regression guards for Pompeii AD 79 spatial alignment: Stabian Baths VII.1.8 pilot footprint,
// bearing and cutaway; citywide landmark overhangs, parcel fidelity, street/footway clearance;
// and door-to-street routing from fixed landmarks.
import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { citySolids, footprintOverlap, inFootprint, ringArea, type Point2 } from "../src/worlds/shared/layout/index.ts";
import { cityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { WAY_PASSAGE } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { mapLandmark } from "../src/worlds/engines/street/layout/city-map-landmarks.ts";
import { cityMapLayout } from "../src/worlds/engines/street/layout/city-map-layout.ts";
import { nearestOnRing } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import { mapBuildingId, mapVisits } from "../src/worlds/engines/street/layout/city-map-visit.ts";
import { wayHalfWidth } from "../src/worlds/engines/street/layout/city-map-way-width.ts";
import { STABIAN_BATH_YAW } from "../src/worlds/engines/street/layout/pompeii-landmark-baths.ts";
import { pompeiiHouse } from "../src/worlds/engines/street/layout/pompeii-house-plan.ts";
import { pompeiiSociety } from "../src/simulation/cities/pompeii-society.ts";
import { parseTtlString, simplifyRing, type P } from "./city-map-bake-pompeii-data.ts";
import { makeRingEntry } from "./city-map-bake-pompeii-geo.ts";
import { keepOsmTree } from "./city-map-bake-pompeii-meta.ts";

const distSegPtM = (p: Point2, a: Point2, b: Point2): number => {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
  const t = l2 > 1e-12 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)) : 0;
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dz * t)) * CITY_UNIT;
};

function landmarkMaxOverhangM(name: string): number {
  const map = cityMap("pompeii");
  const b = map.buildings.find((x) => !x.hidden && x.name === name);
  assert.ok(b, `building found: ${name}`);
  const lm = mapLandmark(map, b);
  assert.ok(lm, `landmark found: ${name}`);
  const solids = citySolids();
  lm.draw(solids, map, b);
  let maxOverM = 0;
  for (const f of solids.faces) {
    for (const [x, , z] of f.points) {
      if (!inFootprint([x!, z!], b.rings)) {
        maxOverM = Math.max(maxOverM, nearestOnRing([x!, z!], b.rings[0]!).distance * CITY_UNIT);
      }
    }
  }
  return maxOverM;
}

test("Stabian Baths VII.1.8 exterior, cutaway axis, water pool and street clearance stay aligned", () => {
  const map = cityMap("pompeii");
  const baths = map.buildings.find((b) => !b.hidden && b.name === "Stabian Baths");
  assert.ok(baths, "Stabian Baths building present");

  const maxOverM = landmarkMaxOverhangM("Stabian Baths");
  assert.ok(maxOverM <= 0.25, `Stabian Baths exterior overhang ${maxOverM.toFixed(3)} m exceeds 0.25 m`);

  // No rendered Stabian Baths face may intrude into any neighbouring building parcel.
  const solids = citySolids();
  mapLandmark(map, baths)!.draw(solids, map, baths);
  const neighbours = map.buildings.filter((o) => o !== baths && !o.hidden && !o.outline
    && o.box[0] <= baths.box[1] + 5 && o.box[1] >= baths.box[0] - 5
    && o.box[2] <= baths.box[3] + 5 && o.box[3] >= baths.box[2] - 5);
  let overlappedNeighbours = 0;
  for (const n of neighbours) {
    const hit = solids.faces.some((f) => f.points.some(([x, , z]) => {
      const p: Point2 = [x!, z!];
      return !inFootprint(p, baths.rings) && inFootprint(p, n.rings) && nearestOnRing(p, n.rings[0]!).distance * CITY_UNIT > 0.25;
    }));
    if (hit) overlappedNeighbours++;
  }
  assert.equal(overlappedNeighbours, 0, `Stabian Baths overlaps ${overlappedNeighbours} neighbouring buildings`);

  // Cutaway frame yaw matches the surveyed P-LOD east bath wing axis (-32 deg) and carries natatio + bath rooms.
  const visit = mapVisits(map, new Set()).open(mapBuildingId(baths.index));
  const frame = visit?.building.frame;
  assert.ok(frame, "Stabian Baths opens as an interior cutaway");
  let diffDeg = Math.abs(((frame.yaw - STABIAN_BATH_YAW) * 180) / Math.PI) % 180;
  if (diffDeg > 90) diffDeg = 180 - diffDeg;
  assert.ok(diffDeg <= 2.0, `Stabian Baths cutaway yaw diff ${diffDeg.toFixed(2)} deg exceeds 2 deg`);
  const labels = (frame.fixtures ?? []).flatMap((fx) => fx.labels.map((l) => l.name));
  assert.ok(labels.includes("Natatio") && labels.includes("Palaestra") && labels.includes("Frigidarium"),
    `Stabian Baths cutaway labels present: ${labels.join(", ")}`);

  // No stray axis-aligned baked water rectangle sits in the sandy palaestra of Stabian Baths.
  const strayWater = map.water.filter((rings) => rings[0]!.some((p) => inFootprint(p, baths.rings)));
  assert.equal(strayWater.length, 0, "no bogus baked water box inside Stabian Baths palaestra");

  // Via Stabiana and Via dell'Abbondanza carriageways stay strictly outside the Stabian Baths footprint.
  for (const w of map.ways) {
    if (w.name !== "Via Stabiana" && w.name !== "Via dell'Abbondanza") continue;
    const hwM = wayHalfWidth(w) * CITY_UNIT;
    for (let i = 1; i < w.points.length; i++) {
      const a = w.points[i - 1]!, b = w.points[i]!;
      const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * CITY_UNIT));
      for (let k = 0; k <= steps; k++) {
        const p: Point2 = [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps];
        if (Math.hypot(p[0] - baths.centre[0], p[1] - baths.centre[1]) > 35) continue;
        assert.equal(inFootprint(p, baths.rings), false, `${w.name} centreline enters Stabian Baths`);
        const gapM = nearestOnRing(p, baths.rings[0]!).distance * CITY_UNIT - hwM;
        assert.ok(gapM >= -0.1, `${w.name} carriageway intrudes into Stabian Baths (${gapM.toFixed(2)} m)`);
      }
    }
  }
});

test("citywide fixed landmarks stay inside footprints, parcel simplification holds corners, and footways clear buildings", () => {
  const fixedLandmarks = [
    "Stabian Baths", "Palaestra Grande", "Quadriporticus of the Theatres", "Large Theatre", "Odeon",
    "Bakery of Modestus", "Fullonica of Stephanus", "Thermopolium of Vetutius Placidus",
    "Building of Eumachia", "Castellum Aquae", "Temple of Apollo",
  ];
  for (const name of fixedLandmarks) {
    const ovh = landmarkMaxOverhangM(name);
    assert.ok(ovh <= 0.25, `${name} overhangs footprint by ${ovh.toFixed(2)} m (limit 0.25 m)`);
  }

  // Closed-ring Douglas-Peucker preserves small rectangular parcels without collapsing corners to triangles.
  const smallShop: P[] = [[0, 0], [0.8, 0.01], [1.6, 0], [1.6, 1.2], [0, 1.2]];
  const simp = simplifyRing(smallShop, 0.04);
  assert.equal(simp.length, 4, `small rectangular parcel preserves all 4 corners, got ${simp.length}`);
  assert.ok(footprintOverlap([simp], [smallShop]) / ringArea(smallShop) > 0.99, "parcel area preserved > 99%");

  // Footways and steps inside closed buildings stay under 8% each (open-air venues like Amphitheatre & Triangular Forum carry real steps/tunnels).
  const map = cityMap("pompeii");
  const visible = map.buildings.filter((b) => !b.hidden && !b.outline && (b.rings[0]?.length ?? 0) >= 3);
  const closed = visible.filter((b) => b.name !== "Amphitheatre of Pompeii" && b.name !== "Triangular Forum");
  for (const kind of ["footway", "steps"] as const) {
    let total = 0, inside = 0;
    for (const w of map.ways) {
      if (w.kind !== kind) continue;
      for (let i = 1; i < w.points.length; i++) {
        const a = w.points[i - 1]!, b = w.points[i]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const steps = Math.max(1, Math.ceil((len * CITY_UNIT) / 0.5));
        for (let k = 0; k < steps; k++) {
          const p: Point2 = [a[0] + ((b[0] - a[0]) * (k + 0.5)) / steps, a[1] + ((b[1] - a[1]) * (k + 0.5)) / steps];
          total += len / steps;
          if (closed.some((bld) => p[0] >= bld.box[0] && p[0] <= bld.box[1] && p[1] >= bld.box[2] && p[1] <= bld.box[3] && inFootprint(p, bld.rings))) {
            inside += len / steps;
          }
        }
      }
    }
    const pct = total > 0 ? (100 * inside) / total : 0;
    assert.ok(pct < 8, `${kind} length inside closed buildings is ${pct.toFixed(1)}% (limit < 8%)`);
  }

  // Via del Foro carriageway clashes stay <= 5 buildings (down from 42).
  const vdfWays = map.ways.filter((w) => w.name === "Via del Foro");
  let vdfClashes = 0;
  for (const b of visible) {
    const hit = vdfWays.some((w) => {
      const hwM = wayHalfWidth(w) * CITY_UNIT;
      for (let i = 1; i < w.points.length; i++) {
        const a = w.points[i - 1]!, c = w.points[i]!;
        if (b.rings[0]!.some((v) => distSegPtM(v, a, c) - hwM < -0.25)) return true;
      }
      return false;
    });
    if (hit) vdfClashes++;
  }
  assert.ok(vdfClashes <= 5, `Via del Foro clashes with ${vdfClashes} buildings (limit <= 5)`);

  // Surveyed P-LOD parcels (e.g. Temple of Isis r8-i7-p28) win over fallback OSM monuments (Large Theatre)
  // so settleBuildings never half-plane-chops the Sacrarium annex (space-14) or curved south corridor (space-13).
  const isis = map.buildings.find((b) => !b.hidden && b.name === "Temple of Isis");
  const theatre = map.buildings.find((b) => !b.hidden && b.name === "Large Theatre");
  assert.ok(isis && theatre, "Temple of Isis and Large Theatre present");
  assert.ok(isis.rings[0]!.length >= 15, `Temple of Isis outer ring has ${isis.rings[0]!.length} vertices (expected >= 15 P-LOD vertices)`);
  assert.ok(inFootprint([-15.91, 91.10], isis.rings), "Temple of Isis ring covers Sacrarium Annex (space-14)");
  assert.ok(inFootprint([-13.0, 89.8], isis.rings), "Temple of Isis ring covers South Corridor (space-13)");
  assert.ok(footprintOverlap(isis.rings, theatre.rings) <= 0.05, "Temple of Isis and Large Theatre stay clear");

  // Turtle string literals unescape cleanly without truncating names, and Casa dei Ceii is intact.
  assert.equal(parseTtlString('p-lod:plod-english-title "Casa dei \\"\\"Vei\\"\\"" ;', "p-lod:plod-english-title"), 'Casa dei ""Vei""');
  const badNames = map.buildings.map((b) => b.name).filter((n): n is string => !!n && (n.includes("\\") || n.includes('"')));
  assert.deepEqual(badNames, [], `truncated or escaped building names found: ${badNames.join(", ")}`);
  assert.ok(map.buildings.some((b) => b.name === "Casa dei Ceii"), "Casa dei Ceii present in Pompeii map");

  // OSM trees stay outside roofed buildings unless inside an open unroofed house garden.
  const bldEntry = makeRingEntry([[0, 0], [10, 0], [10, 10], [0, 10]]);
  const gardenEntry = makeRingEntry([[3, 3], [7, 3], [7, 7], [3, 7]]);
  assert.equal(keepOsmTree([12, 5], [bldEntry], [gardenEntry]), true, "outdoor tree kept");
  assert.equal(keepOsmTree([5, 5], [bldEntry], [gardenEntry]), true, "open garden tree kept");
  assert.equal(keepOsmTree([1, 1], [bldEntry], [gardenEntry]), false, "roofed room tree dropped");
  const roofTrees = map.trees.filter((pt) =>
    visible.some((b) => {
      if (b.name === "Palaestra Grande" || b.name === "Triangular Forum") return false;
      if (pt[0] < b.box[0] || pt[0] > b.box[1] || pt[1] < b.box[2] || pt[1] > b.box[3] || !inFootprint(pt, b.rings)) return false;
      const house = pompeiiHouse(b);
      if (!house) return true;
      return !house.rooms.some((r) => {
        const open = (r.use as string) === "garden" || Boolean((r as { unroofed?: boolean }).unroofed);
        return open && inFootprint(pt, [r.ring.map(([x, z]) => house.world(x, z))]);
      });
    }));
  assert.equal(roofTrees.length, 0, `${roofTrees.length} trees stand inside roofed Pompeii buildings`);

  // Amphitheatre II.6.1 footprint trims to surveyed P-LOD space-85 ellipse (no city-wall wedge),
  // Piazzale cover clears the arena, and WSW stairs + West narrow passage connect into the walk graph.
  const amph = map.buildings.find((b) => !b.hidden && b.name === "Amphitheatre of Pompeii");
  assert.ok(amph, "Amphitheatre of Pompeii present");
  assert.ok(ringArea(amph.rings[0]!) < 2000, `Amphitheatre area ${ringArea(amph.rings[0]!).toFixed(0)} sq.u trimmed clear of city-wall wedge`);
  const piazzale = map.cover.find((c) => c.name === "Piazzale dell'Anfiteatro");
  assert.ok(piazzale && footprintOverlap(piazzale.rings, amph.rings) <= 0.05, "Piazzale cover stays clear of Amphitheatre ellipse");
  const westPassage = map.ways.find((w) => w.kind === "footway" && (w.flags & WAY_PASSAGE) !== 0
    && w.points.some(([x, z]) => Math.hypot(x - 211.5, z + 1.3) * CITY_UNIT < 4));
  assert.ok(westPassage, "Amphitheatre West narrow passage footway present");
  const amphWays = map.ways.filter((w) => ["pedestrian", "footway", "steps"].includes(w.kind)
    && w.points.some(([x, z]) => Math.hypot(x - 231.7, z + 12.9) * CITY_UNIT < 120));
  const wswStairs = amphWays.filter((w) => w.kind === "steps" && w.points.length >= 4);
  assert.ok(wswStairs.length >= 2, `both WSW double stair flights snapped onto Piazzale and upper rim (found ${wswStairs.length})`);
});

test("door routes from Stabian Baths and all society landmarks reach a real street", () => {
  const map = cityMap("pompeii");
  const layout = cityMapLayout(pompeiiSociety());
  const streetKinds = new Set(["main", "street", "pedestrian"]);

  const stabian = layout.placed.find((p) => p.site.place.id === "stabian-baths");
  assert.ok(stabian, "stabian-baths placed in layout");
  const stabianCurbDistM = Math.hypot(stabian.entrance[0] - stabian.curb[0], stabian.entrance[2] - stabian.curb[1]) * CITY_UNIT;
  assert.ok(stabianCurbDistM <= 6.0, `Stabian Baths door-to-curb ${stabianCurbDistM.toFixed(2)} m exceeds 6 m`);

  let bestKind = "", bestDist = Infinity;
  for (const w of map.ways) {
    for (let i = 1; i < w.points.length; i++) {
      const d = distSegPtM(stabian.curb, w.points[i - 1]!, w.points[i]!);
      if (d < bestDist) { bestDist = d; bestKind = w.kind; }
    }
  }
  assert.ok(streetKinds.has(bestKind), `Stabian Baths curb snapped to ${bestKind}, expected real street`);

  assert.ok(layout.placed.length >= 40, `expected >= 40 placed society sites, got ${layout.placed.length}`);
  for (const p of layout.placed) {
    assert.ok(Number.isFinite(p.entrance[0]) && Number.isFinite(p.curb[0]), `finite route for ${p.site.place.id}`);
    const nearWay = map.ways.some((w) => {
      for (let i = 1; i < w.points.length; i++) {
        if (distSegPtM(p.curb, w.points[i - 1]!, w.points[i]!) <= 6.0) return true;
      }
      return false;
    });
    assert.ok(nearWay, `curb for ${p.site.place.id} connects to street network`);
  }
});
