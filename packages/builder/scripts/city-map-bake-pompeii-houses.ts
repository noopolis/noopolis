// Bake PBMP / P-LOD RDF (CC BY) citywide for Pompeii. Arguments are property.ttl and space.ttl.
// Match by the quantised parcel box, never a volatile building index or translated name.
import { writeFile } from "node:fs/promises";
import { cityProjection, CITY_UNIT, MAP_QUANTUM } from "@noopolis/model";
import { parsePbmpTtl, projectLonLatRing, simplifyRing, ringArea2, centroid, type P } from "./city-map-bake-pompeii-data.ts";
import { footprintOverlap, ringArea } from "../src/worlds/shared/layout/index.ts";
import { cityMap, type MapBuilding } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { mapLandmark } from "../src/worlds/engines/street/layout/city-map-landmarks.ts";
import { boxOf, projectOnSegment } from "../src/worlds/engines/street/layout/city-map-plane.ts";

const [properties, spaces] = process.argv.slice(2);
if (!properties || !spaces) throw Error("Expected property.ttl and space.ttl");
const projection = cityProjection([40.75095, 14.4886]);
const map = cityMap("pompeii");
const plots = new Map(map.buildings.map(b => [b.box.join(), b]));
// Fixed local origins and street-front orientations (degrees) for pilot houses and service buildings.
const fixed: Record<string, [number, number, number]> = {
  "r6-i8-p5": [-168.9691, 12.5066, -25],
  "r6-i12-p2": [-137.833, -9.478, -25.81],
  "r1-i6-p15": [27.1, 43.99, -32.15],
  "r7-i2-p33": [-105.47973, 24.40193, -15],
  "r7-i5-p17": [-150.692, 37.9522, -30],
  "r7-i12-p18": [-63.42945, 32.40507, -53],
  "r7-i12-p20": [-63.42945, 32.40507, -53],
};

const roads = map.ways.filter(w => ["main", "street", "pedestrian"].includes(w.kind))
  .flatMap(w => w.points.slice(1).map((b, i) => [w.points[i]!, b] as const));
function streetAngle(ring: P[]): number {
  let score = Infinity, angle = 0;
  ring.forEach(([x, z], i) => {
    const [u, v] = ring[(i + 1) % ring.length]!, len = Math.hypot(u - x, v - z);
    if (len < .55) return;
    const mid: P = [(x + u) / 2, (z + v) / 2];
    for (const [a, b] of roads) {
      const { at, distance } = projectOnSegment(mid, a, b);
      const facing = ((at[0] - mid[0]) * (v - z) - (at[1] - mid[1]) * (u - x)) / len;
      const cost = distance + (distance - facing) * 2 + .75 / len;
      if (cost < score) { score = cost; angle = Math.atan2(z - v, x - u); }
    }
  });
  return angle * 180 / Math.PI;
}

const byProperty = new Map<string, Map<string, P[]>>();
for (const s of await parsePbmpTtl(spaces)) {
  const [id, label] = s.id.split("-space-");
  if (!id || !label) continue;
  // The stair room is numbered with .18, but stands in the adjoining entrance parcel .20.
  const owner = id === "r7-i12-p18" && label === "g" ? "r7-i12-p20" : id;
  const rooms = byProperty.get(owner) ?? new Map<string, P[]>();
  // Keep centimetres on clear floors. Only the cadastral key must snap to the map grid.
  const ring = simplifyRing(s.ring.map(([lon, lat]) => projection.project(lat, lon)), fixed[owner] ? .012 : .075);
  if (Math.abs(ringArea2(ring)) * CITY_UNIT ** 2 > .45) rooms.set(label, ring);
  byProperty.set(owner, rooms);
}

const matchSettledPlot = (ring: readonly P[], rawBox: readonly [number, number, number, number]): MapBuilding | undefined => {
  const area = ringArea(ring);
  let best: MapBuilding | undefined, bestIou = 0.5;
  for (const cand of map.buildings) {
    if (cand.hidden || cand.outline) continue;
    const cb = cand.box;
    if (cb[1] < rawBox[0] || cb[0] > rawBox[1] || cb[3] < rawBox[2] || cb[2] > rawBox[3]) continue;
    const inter = footprintOverlap([ring], cand.rings);
    const iou = inter / Math.max(1e-6, area + ringArea(cand.rings[0]!) - inter);
    if (iou > bestIou) { best = cand; bestIou = iou; }
  }
  return best;
};

const NON_DOMUS_NAME = /bakery|fullonica|thermopol|caupona|lupanar|pistrin/i;
const rows: string[] = [];
const seenKeys = new Set<string>();
let count = 0, named = 0, excavatedDomus = 0, reconstructedLots = 0;

for (const p of await parsePbmpTtl(properties)) {
  const ring = simplifyRing(projectLonLatRing(p.ring, projection), .14);
  const rawBox = boxOf(ring.map(q => q.map(t => Math.round(t * MAP_QUANTUM) / MAP_QUANTUM) as P));
  const b = plots.get(rawBox.join()) ?? matchSettledPlot(ring, rawBox);
  if (!b || b.hidden || b.outline) continue;
  const key = b.box.join();
  if (seenKeys.has(key)) continue;
  const isFaun = p.id === "r6-i12-p2" || b.name === "House of the Faun";
  const isDomestic = b.use === "house" || b.use === "shop" || b.use === "works";
  const isNonLandmarkCivic = b.use === "civic" && !mapLandmark(map, b);
  if (!isFaun && !isDomestic && !isNonLandmarkCivic) continue;
  seenKeys.add(key);
  const [x, z] = b.centre;
  const [cx, cz, deg] = fixed[p.id] ?? [+x.toFixed(3), +z.toFixed(3), +streetAngle(b.rings[0]!).toFixed(2)];
  const u = Math.cos(deg * Math.PI / 180) * CITY_UNIT, v = Math.sin(deg * Math.PI / 180) * CITY_UNIT;
  const rooms: Record<string, number[]> = {};
  for (const [label, points] of byProperty.get(p.id) ?? []) {
    // Reject spaces belonging to a distant MultiPolygon component (e.g. P-LOD r6-i16-p15 split across 400 m).
    const [rx, rz] = centroid(points);
    if (rx < b.box[0] - 2 || rx > b.box[1] + 2 || rz < b.box[2] - 2 || rz > b.box[3] + 2) continue;
    rooms[label] = points.flatMap(([a, c]) => [Math.round(((a - cx) * u + (c - cz) * v) * 100), Math.round(((a - cx) * v - (c - cz) * u) * 100)]);
    count++;
  }
  const hasRooms = Object.keys(rooms).length > 0;
  const isDomus = isFaun || b.use === "house" || (/Private Dwellings/i.test(p.desc) && !NON_DOMUS_NAME.test(b.name ?? ""));
  const reconstructed = isDomus && !hasRooms;
  if (isDomus && hasRooms) excavatedDomus++;
  if (reconstructed) reconstructedLots++;
  if (p.title) named++;
  rows.push(JSON.stringify(key) + ":" + JSON.stringify({
    id: p.id, cx, cz, degrees: deg,
    shops: /shop/i.test(p.desc) || b.use === "works",
    ...(isDomus && { domus: true }),
    ...(reconstructed && { reconstructed: true }),
    spaces: rooms,
  }));
}

// Cover unexcavated/unsurveyed domestic house lots with documented reconstructed house plans sized to the lot.
for (const b of map.buildings) {
  if (b.hidden || b.outline || b.use !== "house" || mapLandmark(map, b)) continue;
  const key = b.box.join();
  if (seenKeys.has(key)) continue;
  seenKeys.add(key);
  const [x, z] = b.centre;
  const cx = +x.toFixed(3), cz = +z.toFixed(3), deg = +streetAngle(b.rings[0]!).toFixed(2);
  reconstructedLots++;
  rows.push(JSON.stringify(key) + ":" + JSON.stringify({
    id: "recon-" + b.index, cx, cz, degrees: deg, shops: false, domus: true, reconstructed: true, spaces: {},
  }));
}

console.log({ plots: rows.length, named, rooms: count, excavatedDomus, reconstructedLots });
await writeFile(new URL("../../registry/cities/pompeii/house-plots.json", import.meta.url), "{" + rows.join(",") + "}\n");
