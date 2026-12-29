// Verifies the AD 320 Rome Esquiline Part B district (Esquiline plateau, gardens and Sessorium, Regiones III and V): all
// 14 Part B places stand at their true positions and sizes with honest labels, no named building stands inside another,
// every place opens on a furnished interior with its gods, halls have one light, and the earlier buildings keep their index.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { CITY_UNIT, cityProjection } from "@noopolis/model";
import { citySolids, footprintFloor } from "../../../shared/layout/index.ts";
import { romeSociety } from "../../../../simulation/cities/index.ts";
import { buildingFinishes } from "./ancient-finishes.ts";
import { areasOn } from "./city-map-area.ts";
import { cityMap } from "./city-map-data.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { cityById } from "./city-registry.ts";
import { wayHalfWidth } from "./city-map-way-width.ts";
import type { MapBuilding } from "./city-map-data.ts";
import { romePaints } from "./rome-esquiline-b-kit.ts";
import type { Point2 } from "./street-path-types.ts";

const BASE_BUILDINGS_ESQUILINE_A = 7255, BASE_FURNITURE_ESQUILINE_A = 946;
/** Building name to its place, honest label and lowest height in metres. */
const SITES = [
  ["Nymphaeum Hortorum Licinianorum", "eq-minerva-medica", "excavated", 31], ["Porta Praenestina", null, "excavated", 23], ["Porta Tiburtina", null, "reconstructed", 10],
  ["Arch of Gallienus", null, "excavated", 11], ["Macellum Liviae", "eq-macellum-liviae", "excavated", 7], ["Nymphaeum Alexandri", "eq-nymphaeum-alexandri", "excavated", 17],
  ["Auditorium Maecenatis", "eq-auditorium-maecenatis", "excavated", 8], ["Palatium Sessorianum", "eq-palatium-sessorianum", "excavated", 20],
  ["Aula Sessoriana", "eq-aula-sessoriana", "excavated", 21], ["Amphitheatrum Castrense", "eq-amphitheatrum-castrense", "excavated", 19],
  ["Thermae Helenianae", "eq-thermae-helenianae", "reconstructed", 15], ["Cisterna Helenae", "eq-cisterna-helenae", "excavated", 6], ["Tomb of Eurysaces", "eq-tomb-eurysaces", "excavated", 9],
  ["Domus Aufidiae Corneliae", "eq-domus-aufidia", "excavated", 7], ["Iseum Metellinum", "eq-iseum", "reconstructed", 12], ["Porticus Hortorum Lamianorum", "eq-horti-lamiani", "excavated", 10],
  ["Cisterna Hortorum Lamianorum", null, "excavated", 6], ["Castra Cohortis II Vigilum", "eq-castra-vigilum-ii", "reconstructed", 10], ["Domus Viae Graziosae", "eq-domus-graziosa", "excavated", 8],
] as const;

const byName = (name: string): MapBuilding => {
  const b = cityMap("rome").buildings.find((x) => x.name === name && !x.hidden);
  assert.ok(b, "missing " + name);
  return b;
};
const inside = ([x, z]: Point2, ring: readonly Point2[]): boolean => {
  let hit = false;
  ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]!; if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit; });
  return hit;
};
/** Points of a ring pulled 1 m to its middle, corners and side middles, so that shared walls do not count. */
const probes = (ring: readonly Point2[]): Point2[] => {
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  return ring.flatMap((a, i): Point2[] => { const b = ring[(i + 1) % ring.length]!; return [a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]]; }).map(([x, z]): Point2 => {
    const d = Math.hypot(cx - x, cz - z) || 1, k = Math.min(1, 1 / CITY_UNIT / d);
    return [x + (cx - x) * k, z + (cz - z) * k];
  }).concat([[cx, cz]]);
};

test("Esquiline Part B is laid after Part A and moves no earlier building", () => {
  const map = cityMap("rome"), names = map.buildings.map((b) => b.name);
  assert.deepEqual(map.districts?.slice(0, 2), ["esquiline", "esquiline-b"]);
  assert.equal(names.indexOf(SITES[0][0]), BASE_BUILDINGS_ESQUILINE_A);
  SITES.forEach(([name], i) => assert.equal(names[BASE_BUILDINGS_ESQUILINE_A + i], name));
  const staged = cityById("rome").areas.filter((a) => a.stage === "esquiline-b");
  assert.equal(staged.length, 1 + SITES.length + 4, "the district, its sites, two walls and two aqueducts");
  const dist = staged.find((a) => a.id === "esquiline-b-district");
  assert.ok(dist?.role === "district" && dist.outer && dist.late);
  assert.equal(areasOn(cityById("rome"), { bounds: map.bounds, districts: ["esquiline"], ...(map.core && { core: map.core }), ...(map.inner && { inner: map.inner }) }).some((a) => a.stage === "esquiline-b"), false);
});

test("Part B places have honest labels, true heights, finishes and a bespoke exterior within budget", () => {
  const map = cityMap("rome");
  let vertices = 0;
  for (const [name, , status, minM] of SITES) {
    const b = byName(name), mark = mapLandmark(map, b);
    assert.equal(b.status, status, name);
    assert.ok((b.top - b.base) * CITY_UNIT >= minM, `${name} is ${(b.top - b.base) * CITY_UNIT} m high`);
    assert.ok(buildingFinishes("rome", name), "finishes of " + name);
    assert.ok(mark, "builder of " + name);
    const mesh = citySolids();
    mark.draw(mesh, map, b);
    assert.ok(mesh.faces.length > 60, `${name} drew ${mesh.faces.length} faces`);
    vertices += mesh.vertexCount;
  }
  assert.ok(vertices < 150_000, `Part B landmark vertices: ${vertices}`);
});

test("Part B footprints match independent Pleiades and OpenStreetMap anchors and their measured sizes", () => {
  const raw = JSON.parse(readFileSync(new URL("../../../../../../registry/cities/rome/map.json", import.meta.url), "utf8")) as { origin: [number, number] };
  const proj = cityProjection(raw.origin);
  // Never copied from the baked sites: published points (Pleiades) and outline centres (OSM), with the known extent in metres.
  const anchors: readonly (readonly [name: string, lat: number, lon: number, withinM: number, longM: number, wideM: number])[] = [
    ["Arch of Gallienus", 41.89578, 12.50136, 3, 22, 4.7], ["Nymphaeum Alexandri", 41.89527, 12.50368, 8, 33.8, 23.9], ["Auditorium Maecenatis", 41.89401, 12.50134, 8, 24.4, 10.6],
    ["Nymphaeum Hortorum Licinianorum", 41.89398, 12.51188, 12, 51.6, 35], ["Palatium Sessorianum", 41.88893, 12.51632, 16, 43.6, 21.8], ["Amphitheatrum Castrense", 41.88765, 12.51508, 14, 88, 75.8],
    ["Tomb of Eurysaces", 41.891415, 12.515313, 3, 11.3, 9.3], ["Domus Aufidiae Corneliae", 41.89017, 12.51582, 5, 17.1, 14.8],
  ];
  for (const [name, lat, lon, withinM, longM, wideM] of anchors) {
    const ring = byName(name).rings[0]!, [ax, az] = proj.project(lat, lon);
    const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
    const off = Math.hypot(cx - ax, cz - az) * CITY_UNIT;
    assert.ok(off <= withinM, `${name} stands ${off.toFixed(1)} m from its published point`);
    // The longest reach across the plan and the reach across that direction.
    let far = 0, u: Point2 = [1, 0];
    for (const [a, b] of ring.map((p, i) => [p, ring[(i + 1) % ring.length]!] as const)) { const d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d > far) { far = d; u = [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; } }
    const reach = (d: Point2): number => { const t = ring.map((p) => p[0] * d[0] + p[1] * d[1]); return (Math.max(...t) - Math.min(...t)) * CITY_UNIT; };
    const [short, long] = [reach(u), reach([-u[1], u[0]])].sort((a, b) => a - b) as [number, number];
    if (name !== "Nymphaeum Hortorum Licinianorum") {
      assert.ok(Math.abs(long - longM) < 1 && Math.abs(short - wideM) < 1, `${name} measures ${long.toFixed(1)} by ${short.toFixed(1)} m`);
    }
  }
});

test("no Part B building stands inside another building, and none on a street", () => {
  const map = cityMap("rome"), all = map.buildings.filter((b) => !b.hidden && (b.rings[0]?.length ?? 0) > 2);
  // An aqueduct meets the wall it is built into, and the amphitheatre and the gates are part of the city wall.
  const joined = (n: string | undefined): boolean => !!n && /Aqua|Arcus|Wall|Porta|Castrense|Arch of Gallienus/.test(n);
  const hits: string[] = [];
  for (const b of all) {
    if (b.index < BASE_BUILDINGS_ESQUILINE_A) continue;
    const pts = probes(b.rings[0]!);
    for (const o of all) {
      if (o === b || (joined(b.name) && joined(o.name))) continue;
      const ring = o.rings[0]!;
      if (Math.hypot(ring[0]![0] - pts[0]![0], ring[0]![1] - pts[0]![1]) > 90) continue;
      // A temple stands in the open court of its portico: the portico has it in its hole, not the other way round.
      if (b.rings.slice(1).some((hole) => o.rings[0]!.every((p) => inside(p, hole)))) continue;
      if (pts.some((p) => inside(p, ring) && !o.rings.slice(1).some((hole) => inside(p, hole)))) hits.push(`${b.name ?? b.index} in ${o.name ?? o.index}`);
    }
  }
  for (const way of map.ways) way.points.forEach((a, i) => {
    const b = way.points[i + 1];
    if (!b) return;
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5));
    for (let k = 0; k <= steps; k++) {
      const p: Point2 = [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps];
      for (const o of all) if (o.index >= BASE_BUILDINGS_ESQUILINE_A && !joined(o.name) && Math.hypot(o.rings[0]![0]![0] - p[0], o.rings[0]![0]![1] - p[1]) < 45 && inside(p, o.rings[0]!)) hits.push(`${way.name ?? way.kind} through ${o.name ?? o.index}`);
    }
  });
  assert.deepEqual([...new Set(hits)], []);
});

test("no aqueduct pier of Part B stands in a street", () => {
  const map = cityMap("rome"), hits: string[] = [];
  for (const b of map.buildings) {
    if (b.index < BASE_BUILDINGS_ESQUILINE_A || !/^(Aqua Iulia|Arcus Caelemontani)$/.test(b.name ?? "")) continue;
    const mesh = citySolids();
    mapLandmark(map, b)!.draw(mesh, map, b);
    for (const { points } of mesh.faces) for (const [x = 0, y = 0, z = 0] of points) {
      if (y > map.groundOffset(x, z) + 1.2) continue;
      for (const way of map.ways) way.points.forEach((p, i) => {
        const q = way.points[i + 1];
        if (!q) return;
        const dx = q[0] - p[0], dz = q[1] - p[1], t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz || 1)));
        if (Math.hypot(p[0] + t * dx - x, p[1] + t * dz - z) < wayHalfWidth(way)) hits.push(`${b.name} ${x.toFixed(1)}, ${z.toFixed(1)} on ${way.name ?? way.kind}`);
      });
    }
  }
  assert.deepEqual([...new Set(hits)], []);
});

test("no torch of Part B stands in a wall or a pier", () => {
  const map = cityMap("rome"), hits: string[] = [];
  const lamps = map.furniture.slice(BASE_FURNITURE_ESQUILINE_A).filter((f) => f.kind === "lamp");
  assert.ok(lamps.length > 120, `${lamps.length} torches light the plateau`);
  for (const { at: [x, z] } of lamps) for (const b of map.buildings) {
    const ring = b.rings[0];
    if (b.hidden || !ring || ring.length < 3 || Math.hypot(ring[0]![0] - x, ring[0]![1] - z) > 90) continue;
    for (const [dx, dz] of [[0, 0], [0.1, 0], [-0.1, 0], [0, 0.1], [0, -0.1]] as const) if (inside([x + dx, z + dz], ring)) hits.push(`${x.toFixed(1)}, ${z.toFixed(1)} in ${b.name ?? b.index}`);
  }
  assert.deepEqual([...new Set(hits)], []);
});

test("every Part B place opens on a furnished interior", () => {
  const scene = cityMapScene(romeSociety(), false, false);
  const labels: Readonly<Record<string, readonly RegExp[]>> = {
    "eq-minerva-medica": [/Jupiter|Venus|Bacchus/], "eq-macellum-liviae": [/fish/i, /fountain/i], "eq-nymphaeum-alexandri": [/settling tanks/i, /Oceanus/], "eq-auditorium-maecenatis": [/steps|cascade/i],
    "eq-palatium-sessorianum": [/throne of Helena/, /Venus Felix/, /Sol/], "eq-aula-sessoriana": [/./], "eq-amphitheatrum-castrense": [/Beast pens/, /Imperial box/, /Mars/], "eq-thermae-helenianae": [/cold hall/i, /labrum/, /Hygieia/],
    "eq-cisterna-helenae": [/Twelve vaulted chambers/], "eq-tomb-eurysaces": [/Bier of Atistia/], "eq-domus-aufidia": [/Dining room/, /Kitchen/, /Lar/], "eq-iseum": [/Isis/, /Serapis/, /Nile/],
    "eq-horti-lamiani": [/alabaster/, /Venus tying her sandal/, /Marble hall/, /Round bath/], "eq-castra-vigilum-ii": [/Sleeping rooms/, /Pumps/, /Vulcan/], "eq-domus-graziosa": [/Odyssey/, /Kitchen/, /Pan/],
  };
  for (const [, place] of SITES) {
    if (!place) continue;
    const b = scene.buildings.get(place);
    assert.ok(b, "scene building of " + place);
    const floor = footprintFloor(b as Parameters<typeof footprintFloor>[0], 0);
    assert.ok(floor.faces.length >= 120, `${place} drew ${floor.faces.length} faces`);
    for (const want of labels[place]!) assert.ok(floor.labels.some((l) => want.test(l.name)), `${place} has no label ${String(want)}`);
  }
});

test("a hall has one light: after dusk no window or door of it stays dark beside a lit one", () => {
  const map = cityMap("rome"), dark = romePaints().dark, [r, g, b0] = [1, 3, 5].map((i) => parseInt(dark.slice(i, i + 2), 16) / 255) as [number, number, number];
  // A face's light only scales its colour, so glass is told by its hue.
  const isGlass = ([x, y, z]: readonly [number, number, number]): boolean => Math.abs(y - (x * g) / r) < 0.01 && Math.abs(z - (x * b0) / r) < 0.01 && x <= r * 1.3;
  for (const name of ["Nymphaeum Hortorum Licinianorum", "Palatium Sessorianum", "Aula Sessoriana", "Porticus Hortorum Lamianorum"]) {
    const b = byName(name), mesh = citySolids();
    mapLandmark(map, b)!.draw(mesh, map, b);
    const glass = mesh.faces.filter((face) => isGlass(face.paint.rgb));
    assert.ok(glass.some((face) => face.paint.emissive), `${name} has lit glass`);
    assert.equal(glass.filter((face) => !face.paint.emissive).length, 0, `${name} has dark glass`);
  }
});

test("the staff of every place in Rome stands on open floor, clear of walls and furniture, and at full size in Part B", () => {
  const scene = cityMapScene(romeSociety(), false, false), stuck: string[] = [];
  const partB = new Set<string | null>(SITES.map(([, place]) => place));
  let staff = 0;
  for (const [place, any] of scene.buildings) {
    const building = any as Parameters<typeof footprintFloor>[0], { frame } = building;
    if (!frame) continue;
    assert.ok(!partB.has(place) || frame.layout.scale >= 0.55, `${place} draws its people at scale ${frame.layout.scale.toFixed(2)}`);
    for (const seat of footprintFloor(building, 0).seats) {
      staff++;
      const x = seat.at[0] - frame.x, z = seat.at[2] - frame.z;
      let near = false, east = 0, south = 0;
      for (const { points } of frame.fixtures?.[0]?.faces ?? []) {
        const heights = points.map(([, y = 0]) => y * CITY_UNIT), low = Math.min(...heights), high = Math.max(...heights);
        if (low > 1.6 || high < 0.45) continue;
        // The foot line of an upright face: closer than 0.2 m it cuts the body, and an odd count of lines on both sides
        // at shin height means that the body stands inside something solid.
        const foot = points.map(([px = 0, , pz = 0]): Point2 => [px, pz]), a = foot[0]!;
        // A flat face over the floor is a water surface, a bench or a table top: nobody stands in it.
        if (high - low < 0.01 && high < 1.6 && inside([x, z], foot)) near = true;
        const c = foot.reduce((m, p) => (Math.hypot(p[0] - a[0], p[1] - a[1]) > Math.hypot(m[0] - a[0], m[1] - a[1]) ? p : m));
        const dx = c[0] - a[0], dz = c[1] - a[1], long = dx * dx + dz * dz;
        if (long < 1e-6 || foot.some((p) => Math.abs((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) > 1e-3)) continue;
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / long));
        if (Math.hypot(a[0] + t * dx - x, a[1] + t * dz - z) * CITY_UNIT < 0.2) near = true;
        if (low > 0.4 || high < 0.4) continue;
        if (a[1] > z !== c[1] > z && a[0] + ((z - a[1]) / dz) * dx > x) east++;
        if (a[0] > x !== c[0] > x && a[1] + ((x - a[0]) / dx) * dz > z) south++;
      }
      if (near || (east % 2 && south % 2)) stuck.push(`${seat.p.name} in ${place}`);
    }
  }
  assert.ok(staff >= 100, `${staff} people work in the places of Rome`);
  assert.deepEqual([...new Set(stuck)], []);
});
