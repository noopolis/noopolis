import { createHash } from "node:crypto";
import { cityMap, type MapBuilding } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { cityById } from "../src/worlds/engines/street/layout/city-registry.ts";
import { shedFrames } from "../src/worlds/engines/street/layout/city-map-sheds.ts";
import { windowRoomsByBuilding } from "../src/worlds/engines/street/layout/city-map-window-rooms.ts";
import { cityBackdrop, HOUSES_FROM } from "../src/worlds/engines/street/three/city-backdrop.ts";
import { dressedShells } from "../src/worlds/engines/street/three/city-backdrop-buildings.ts";
import { landmarkOwner } from "../src/worlds/engines/street/three/city-backdrop-landmarks.ts";
import { shedGlass } from "../src/worlds/engines/street/three/city-train-sheds.ts";
import { cityMesh } from "../src/worlds/shared/three/city-mesh.ts";
import { coverage, inspectMesh, reference, type Survey } from "./city-drift-mesh.ts";
import { inspectWalls, outline } from "./city-drift-walls.ts";

const classes = ["roof-error", "wall-short", "wall-through", "uncovered", "outside", "facade-offset", "blocked-bay", "clipped-bay",
  "missing-red", "open-step", "non-manifold", "inverted", "roof-degenerate", "wall-degenerate"] as const;
type Failure = typeof classes[number];
export type Counts = Record<Failure, number>;

export function countClasses(rows: { failures: Failure[] }[]): Counts {
  const counts = Object.fromEntries(classes.map(c => [c, 0])) as Counts;
  for (const row of rows) for (const failure of row.failures) counts[failure]++;
  return counts;
}

export function scan(survey?: Survey, only?: Set<number>) {
  const map = cityMap("amsterdam"), { projection } = cityById(map.city);
  const { tiles } = cityBackdrop(map, new Set(), { streamed: true });
  while (tiles.prepare && !tiles.prepare());
  const level = tiles.levels.find(l => l.from === HOUSES_FROM)!;
  const rooms = windowRoomsByBuilding(map), parent = (b: MapBuilding) => outline(map.buildings, b);
  const { drawn, party } = dressedShells(map.buildings.filter(b => !b.hidden && !b.outline && !b.shed), [], parent, map);
  const shells = new Map(drawn.map(s => [s.building.index, s]));
  const heights = createHash("sha256");
  type Mesh = ReturnType<typeof inspectMesh>;
  const measure = (building: MapBuilding, mesh: Mesh, walls: Float32Array, siblings?: Mesh["roof"][]) => {
    const landmark = landmarkOwner(map, building, parent(building)), b = landmark ?? building, { index, box } = b;
    const special = !!landmark || !!b.shed;
    const { metrics, roof, slopes } = mesh;
    const ref = survey && reference(survey.match(parent(b) ?? b));
    const { fingerprint, ...area } = coverage(b, roof, slopes, ref, siblings);
    // Without the optional survey cache, a changed set of height samples must trigger a new comparison.
    heights.update(index + "/" + fingerprint + ";");
    const mine = rooms.get(index) ?? [];
    const wall = special ? { shortM: 0, throughM: 0, gapAt: "", offWall: 0, clipped: 0, blocked: 0, missingRed: mine.length }
      : inspectWalls(shells.get(index)!, walls, roof, party, mine);
    const failures: Failure[] = [];
    if ((area.maeM ?? 0) > 0.6) failures.push("roof-error");
    if (wall.shortM > 0.15) failures.push("wall-short");
    if (wall.throughM > 0.15) failures.push("wall-through");
    if (area.uncovered > 0.005) failures.push("uncovered");
    if (area.outside > 0.005) failures.push("outside");
    if (wall.offWall) failures.push("facade-offset");
    if (wall.blocked) failures.push("blocked-bay");
    if (wall.clipped) failures.push("clipped-bay");
    if (wall.missingRed) failures.push("missing-red");
    if (metrics.openM > 0.25) failures.push("open-step");
    if (metrics.nonManifold) failures.push("non-manifold");
    if (metrics.inverted) failures.push("inverted");
    if (metrics.roofDegenerate) failures.push("roof-degenerate");
    if (metrics.wallDegenerate) failures.push("wall-degenerate");
    const [lat, lon] = projection.unproject(...b.centre);
    const kind = landmark ? "landmark" : b.shed ? "shed" : b.partOf !== undefined ? "part" : b.roofModel ? "survey" : "fallback";
    // Sort by the worst visible defect. Keep all raw measurements and class counts independent.
    const severity = Math.max(wall.shortM, wall.throughM, area.maeM ?? 0, Math.min(20, metrics.openM / 5),
      10 * Math.min(1, area.uncovered + area.outside), wall.missingRed ? 5 : 0, wall.offWall || wall.blocked || wall.clipped ? 1 : 0);
    return { index, name: b.name ?? parent(b)?.name ?? "", kind, osm: ref?.osm ?? "", bag: ref?.bag ?? "", lat, lon, x: b.centre[0], z: b.centre[1],
      span: Math.max(box[1] - box[0], box[3] - box[2]), height: b.top, red: mine.length, ...area, ...wall, ...metrics, severity, failures };
  };
  const rows: ReturnType<typeof measure>[] = [];
  const selected = only && new Set([...only].map(id => {
    const b = map.buildings[id];
    if (!b) throw Error(`Unknown map index ${id}`);
    const landmark = landmarkOwner(map, b, parent(b));
    return landmark?.parts?.[0] ?? id;
  }));
  // Stacked parts can live in different tiles. Delay just their survey comparison until all
  // siblings have drawn, keeping only the parts' own slices, never their complete tile buffers.
  const groups = new Map<number, { b: MapBuilding; walls: Float32Array; mesh: Mesh }[]>();
  const needed = selected && new Set([...selected].flatMap(id => parent(map.buildings[id]!)?.parts ?? [id]));
  for (let j = 0; j < Math.ceil(tiles.depth / level.size); j++) for (let i = 0; i < Math.ceil(tiles.width / level.size); i++) {
    if (!level.box(i, j)) continue;
    if (needed && ![...needed].some(id => {
      const [x, z] = map.buildings[id]!.centre;
      return Math.floor((x - tiles.left) / level.size) === i && Math.floor((z - tiles.near) / level.size) === j;
    })) continue;
    const tile = level.build(i, j);
    for (const [id, [a, b, c, d]] of tile.spans ?? []) {
      if (id < 0 || (needed && !needed.has(id))) continue;
      const house = map.buildings[id]!, flats = tile.flats.subarray(6 * a, 6 * b), walls = tile.facades!.subarray(10 * c, 10 * d);
      const landmark = landmarkOwner(map, house, parent(house));
      const mesh = inspectMesh(landmark ?? house, flats, walls, !!landmark);
      if (house.partOf !== undefined && !landmark) {
        const parts = groups.get(house.partOf) ?? [];
        parts.push({ b: house, walls: walls.slice(), mesh });
        groups.set(house.partOf, parts);
      } else if (!selected || selected.has(id)) rows.push(measure(house, mesh, walls));
    }
  }
  for (const parts of groups.values()) {
    const siblings = parts.map(p => p.mesh.roof);
    for (const { b, mesh, walls } of parts) if (!selected || selected.has(b.index))
      rows.push(measure(b, mesh, walls, siblings));
  }
  for (const frame of shedFrames(map)) {
    if (only && !only.has(frame.building.index)) continue;
    const mesh = cityMesh();
    shedGlass(mesh, frame, [0, 0, 0]);
    const walls = new Float32Array();
    rows.push(measure(frame.building, inspectMesh(frame.building, Float32Array.from(mesh.vertices), walls, true), walls));
  }
  if (!rows.length) throw Error("No rendered buildings");
  if (new Set(rows.map(r => r.index)).size !== rows.length) throw Error("Duplicate rendered building");
  const hidden = map.buildings.filter(b => b.hidden).length;
  const outlines = map.buildings.filter(b => !b.hidden && b.outline).length;
  const combined = only ? undefined : map.buildings.length - hidden - outlines - rows.length;
  rows.sort((a, b) => Number(!!b.failures.length) - Number(!!a.failures.length) ||
    b.severity - a.severity || b.failures.length - a.failures.length || a.index - b.index);
  return { rows, hidden, outlines, combined, surfaceHash: heights.digest("hex"), counts: countClasses(rows), matched: rows.filter(b => b.samples).length, total: rows.length, mapped: map.buildings.length,
    red: rows.reduce((sum, b) => sum + b.red, 0), attribution: map.attribution };
}

export type Scan = ReturnType<typeof scan>;
export type Row = Scan["rows"][number];
