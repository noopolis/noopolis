// The rules that turn a city's OpenStreetMap elements (with any open-data imports) into one baked map file: buildings
// and their parts, water, land cover, ways, rails, trees, stops, furniture and barriers, each clipped to an outline.
// city-map-bake.ts bakes a whole city with it, city-map-bake-pages.ts each page of a paged one; both pass the same
// elements and city configuration, so a page draws as the same city would.
import type { CityDefinition } from "@noopolis/model";
import {
  MAP_ATTRIBUTION, CITY_MAP_VERSION, CITY_UNIT, BUILDING_USES, COVER_KINDS,
  RAIL_KINDS, STOP_KINDS, WAY_BRIDGE, WAY_KINDS, WAY_ONEWAY, WAY_PASSAGE, WAY_SIDING, WAY_TUNNEL,
  BARRIER_KINDS, FURNITURE_KINDS, WAY_CYCLE_LANE, WAY_SIDEWALK_LEFT, WAY_SIDEWALK_RIGHT,
  encodeRun, type CityMapFile, type RailKind, type StopKind,
} from "../src/worlds/engines/street/layout/city-map-format.ts";
import { buildingUse, coverKind, furnitureKind, heights, isWater, layered, metres, roofShape, skipBuilding, stopKind, wayKind } from "./city-map-tags.ts";
import { holdsTrade, tradeTags } from "./city-map-shops.ts";
import { centroid, clipLine, clipPolygonPieces, pointInPolygon, signedArea, type P } from "./city-map-geometry.ts";
import { elementGeometry, thinPoints, type Element, type LatLon } from "./city-map-bake-elements.ts";

export interface BakeOptions {
  // The box the file declares, [left, right, near, far]; the outline's box rounded when absent.
  bounds?: readonly number[];
  // Thin trees and furniture and drop mapped sidewalks whatever this outline holds (a page of a large city, whose
  // whole would be over the counts the thinning starts at).
  dense?: boolean;
}

export interface BakeCounts { buildings: number; trees: number; stops: number; furniture: number }

/** One map file of `all` within `outline` (scene units, counter-clockwise). */
export function bakeMapFile(city: CityDefinition, all: readonly Element[], outline: readonly P[], project: (g: LatLon) => P,
  options: BakeOptions = {}): { file: CityMapFile; counts: BakeCounts } {
  const { line, ring, closed, areaRings } = elementGeometry(project);
  const within = (p: P): boolean => pointInPolygon(p, outline);
  const xs = outline.map((p) => p[0]), zs = outline.map((p) => p[1]);
  const names: string[] = [], nameIndex = new Map<string, number>();
  const nameOf = (name: string | undefined): number => {
    if (!name) return -1;
    let index = nameIndex.get(name);
    if (index === undefined) nameIndex.set(name, (index = names.push(name) - 1));
    return index;
  };
  const ccw = (points: P[], outer: boolean): P[] => (signedArea(points) > 0) === outer ? points : [...points].reverse();

  const file: CityMapFile = {
    version: CITY_MAP_VERSION, unit: CITY_UNIT, origin: city.map.origin,
    attribution: [MAP_ATTRIBUTION, ...new Set((city.map.imports ?? []).map((source) => source.attribution))].join("; "),
    outline: [], bounds: [...options.bounds ?? [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)].map((v) => Math.round(v))],
    names,
    buildings: { rings: [], use: [], roof: [], height: [], base: [], year: [], named: [], outline: [], partOf: [] },
    water: { rings: [] }, cover: { kind: [], name: [], rings: [] }, canals: { name: [], points: [] },
    ways: { kind: [], flags: [], layer: [], name: [], width: [], lanes: [], points: [] },
    rails: { kind: [], flags: [], points: [] }, trees: [], stops: { kind: [], name: [], points: [] },
    furniture: { kind: [], points: [] }, barriers: { kind: [], points: [] },
  };
  encodeRun(outline, file.outline);

  // Buildings. An outline with parts (Simple 3D Buildings) is kept as an undrawn outline that carries the name, and
  // its parts draw it, so a church shows its tower and the station its halls.
  const parts = all.filter((e) => e.tags?.["building:part"] && e.tags["building:part"] !== "no" && closed(e) && !skipBuilding(e.tags));
  const shells = all.filter((e) => e.tags?.["building"] && e.tags["building"] !== "no" && (!e.tags["building:part"] || e.tags["building:part"] === "no" || e.type === "relation") && !skipBuilding(e.tags));
  // Named bridges that carry unnamed buildings (like Ponte Vecchio's shops) become the outline owning those buildings.
  const bridgeShells: Element[] = [];
  const bridgeOwned = new Map<Element, Element>();
  for (const e of all) {
    if (e.type === "node" || !e.tags || e.tags["man_made"] !== "bridge" || !e.tags["name"]) continue;
    const main = areaRings(e).outer[0];
    if (!main || main.length < 3 || !within(centroid(main))) continue;
    const hosted = shells.filter((s) => !s.tags?.["name"] && areaRings(s).outer.some((r) => r.length > 2 && pointInPolygon(centroid(r), main)));
    if (hosted.length > 0) {
      bridgeShells.push(e);
      for (const h of hosted) bridgeOwned.set(h, e);
    }
  }
  const partShell = new Map<Element, Element>();
  const shellRings = new Map(shells.map((e) => [e, areaRings(e).outer[0]] as const));
  for (const part of parts) {
    const c = centroid(ring(part.geometry));
    // The smallest shell holding it: a large outline may hold the building the part belongs to as well.
    const size = (e: Element): number => Math.abs(signedArea(shellRings.get(e) ?? []));
    const shell = shells.filter((e) => { const main = shellRings.get(e); return !!main && pointInPolygon(c, main); })
      .reduce<Element | undefined>((best, e) => !best || size(e) < size(best) ? e : best, undefined);
    if (shell) partShell.set(part, shell);
  }
  for (const [child, bridge] of bridgeOwned) partShell.set(child, bridge);
  const outlined = new Set([...partShell.values(), ...bridgeShells]), shellIndex = new Map<Element, number>();
  let buildingCount = 0;
  const trades = holdsTrade(all.filter((e) => e.type === "node" && e.tags && tradeTags(e.tags)).map((e) => project(e as LatLon)));
  for (const e of [...bridgeShells, ...shells, ...parts]) {
    const { outer, inner } = areaRings(e);
    const main = outer[0];
    if (!main || main.length < 3) continue;
    const shell = partShell.get(e);
    if (!within(centroid(main)) || (shell && !shellIndex.has(shell))) continue;
    const isBridge = bridgeShells.includes(e);
    const own = isBridge ? "shop" : buildingUse(e.tags!);
    const kept = shell && (e.tags!["building:part"] === "yes" || own === "house") && !bridgeShells.includes(shell) ? buildingUse(shell.tags!) : own;
    const use = kept === "house" && trades(main) ? "shop" : kept;
    for (const piece of outer) {
      if (piece.length < 3) continue;
      const holes = inner.filter((hole) => hole.length > 2 && pointInPolygon(hole[0]!, piece));
      const pieceArea = Math.abs(signedArea(piece));
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [px, pz] of piece) { minX = Math.min(minX, px); maxX = Math.max(maxX, px); minZ = Math.min(minZ, pz); maxZ = Math.max(maxZ, pz); }
      const dx = Math.max(0.1, maxX - minX), dz = Math.max(0.1, maxZ - minZ), aspect = Math.max(dx / dz, dz / dx);
      const [top, base] = isBridge ? [120, 0] : heights(e.tags!, use, pieceArea, holes.length > 0, aspect, Math.abs(e.id));
      file.buildings.rings.push(1 + holes.length);
      encodeRun(ccw(piece, true), file.buildings.rings);
      for (const hole of holes) encodeRun(ccw(hole, false), file.buildings.rings);
      file.buildings.use.push(BUILDING_USES.indexOf(use));
      file.buildings.roof.push(roofShape(e.tags!));
      file.buildings.height.push(top);
      file.buildings.base.push(base);
      file.buildings.year.push(Number.parseInt(/\d{4}/.exec(e.tags!["start_date"] ?? shell?.tags?.["start_date"] ?? "")?.[0] ?? "0", 10));
      if (e.tags!["name"] && piece === main) file.buildings.named.push(buildingCount, nameOf(e.tags!["name"]));
      if (piece === main && outlined.has(e)) {
        shellIndex.set(e, buildingCount);
        file.buildings.outline.push(buildingCount);
      }
      if (shell) file.buildings.partOf.push(buildingCount, shellIndex.get(shell)!);
      buildingCount++;
    }
  }

  // Water and land cover, clipped to the outline.
  function pushArea(rings: number[], e: Element): boolean {
    const { outer, inner } = areaRings(e);
    let pushed = false;
    for (const shell of outer) {
      const shellHoles = inner.filter((hole) => hole.length > 2 && pointInPolygon(hole[0]!, shell))
        .flatMap((hole) => clipPolygonPieces(ccw(hole, true), outline));
      for (const clipped of clipPolygonPieces(ccw(shell, true), outline)) {
        if (clipped.length < 3 || Math.abs(signedArea(clipped)) < .5) continue;
        const holes = shellHoles.filter((hole) => hole.length > 2 && pointInPolygon(centroid(hole), clipped));
        rings.push(1 + holes.length);
        encodeRun(clipped, rings);
        for (const hole of holes) encodeRun(ccw(hole, false), rings);
        pushed = true;
      }
    }
    return pushed;
  }
  for (const e of all) if (e.tags && e.type !== "node" && isWater(e.tags)) pushArea(file.water.rings, e);

  const covers = all.flatMap((e) => {
    const kind = e.tags && e.type !== "node" ? coverKind(e.tags) : null;
    return kind && (e.type === "relation" || closed(e)) ? [{ e, kind: COVER_KINDS.indexOf(kind) }] : [];
  }).sort((a, b) => a.kind - b.kind);
  for (const { e, kind } of covers) {
    const before = file.cover.rings.length;
    if (!pushArea(file.cover.rings, e)) continue;
    // pushArea may write several outer rings; each is a cover of its own.
    let count = 0;
    for (let i = before; i < file.cover.rings.length; count++) {
      const rings = file.cover.rings[i++]!;
      for (let r = 0; r < rings; r++) i += 1 + file.cover.rings[i]! * 2;
    }
    for (let n = 0; n < count; n++) {
      file.cover.kind.push(kind);
      file.cover.name.push(nameOf(e.tags!["name"]));
    }
  }
  // Open linear railway platforms (common in Italian stations like Firenze SMN): buffer into platform island polygons.
  const platformKind = COVER_KINDS.indexOf("platform");
  for (const e of all) {
    if (e.type !== "way" || closed(e) || !e.tags || e.tags["railway"] !== "platform" || e.tags["tram"] === "yes") continue;
    const pts = line(e.geometry);
    if (pts.length < 2) continue;
    const half = 2.6 / CITY_UNIT;
    const left: P[] = [], right: P[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(pts.length - 1, i + 1)]!;
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len, nz = dx / len;
      left.push([pts[i]![0] + nx * half, pts[i]![1] + nz * half]);
      right.push([pts[i]![0] - nx * half, pts[i]![1] - nz * half]);
    }
    for (const poly of clipPolygonPieces(ccw([...left, ...right.reverse()], true), outline)) {
      if (poly.length < 3 || Math.abs(signedArea(poly)) < 1) continue;
      file.cover.rings.push(1);
      encodeRun(poly, file.cover.rings);
      file.cover.kind.push(platformKind);
      file.cover.name.push(nameOf(e.tags["ref"] ? "Binario " + e.tags["ref"] : e.tags["name"]));
    }
  }
  for (const e of all) {
    const w = e.type === "way" ? e.tags?.["waterway"] : undefined;
    if ((w !== "canal" && w !== "river") || e.tags?.["tunnel"]) continue;
    for (const run of clipLine(line(e.geometry), outline)) {
      file.canals.name.push(nameOf(e.tags!["name"]));
      encodeRun(run, file.canals.points);
    }
  }

  // Ways and rails, cut to the outline.
  // Dense municipal OSM imports (like Paris) map every road's sidewalk and crossing as a separate footway micro-way
  // even though carriageways already draw sidewalks and carry pedestrian routing. Prune those when a city exceeds the
  // footway budget so the baked map and compiled world stay fast.
  const rawFootways = all.filter((e) => e.type === "way" && e.tags?.["highway"] === "footway").length;
  const pruneSidewalks = options.dense || rawFootways > 6000;
  for (const e of all) {
    const kind = e.type === "way" && e.tags && !e.tags["indoor"] && e.tags["area"] !== "yes" ? wayKind(e.tags) : null;
    if (!kind) continue;
    const t = e.tags!;
    if (pruneSidewalks && kind === "footway" && (t["footway"] === "sidewalk" || t["footway"] === "crossing")) continue;
    const oneway = t["oneway"] === "yes" || t["oneway"] === "-1" || t["junction"] === "roundabout";
    const sidewalk = t["sidewalk"] ?? t["sidewalk:both"] ?? "";
    const sides = (["both", "left", "separate"].includes(sidewalk) || ["yes", "separate"].includes(t["sidewalk:left"] ?? "") ? WAY_SIDEWALK_LEFT : 0) |
      (["both", "right", "separate"].includes(sidewalk) || ["yes", "separate"].includes(t["sidewalk:right"] ?? "") ? WAY_SIDEWALK_RIGHT : 0);
    const cycleLane = /lane|track/.test(t["cycleway"] ?? t["cycleway:both"] ?? t["cycleway:right"] ?? t["cycleway:left"] ?? "") ? WAY_CYCLE_LANE : 0;
    const flags = (t["bridge"] && t["bridge"] !== "no" ? WAY_BRIDGE : 0) | (t["tunnel"] === "building_passage" || t["covered"] === "yes" ? WAY_PASSAGE :
      t["tunnel"] && t["tunnel"] !== "no" ? WAY_TUNNEL : 0) | (oneway ? WAY_ONEWAY : 0) | sides | cycleLane;
    const points = line(e.geometry);
    if (t["oneway"] === "-1") points.reverse();
    for (const run of clipLine(points, outline)) {
      file.ways.kind.push(WAY_KINDS.indexOf(kind));
      file.ways.flags.push(flags);
      file.ways.layer.push(layered(t));
      file.ways.name.push(nameOf(t["name"]));
      file.ways.width.push(Math.round((metres(t["width"]) ?? 0) * 10));
      file.ways.lanes.push(Math.min(9, Number.parseInt(t["lanes"] ?? "0", 10) || 0));
      encodeRun(run, file.ways.points);
    }
  }
    for (const e of all) {
    const r = e.type === "way" ? e.tags?.["railway"] ?? "" : "";
    const kind: RailKind | null = r === "rail" || r === "light_rail" ? "rail" : r === "tram" ? "tram" : r === "subway" ? "metro" : null;
    if (!kind) continue;
    const t = e.tags!;
    const flags = (t["bridge"] && t["bridge"] !== "no" ? WAY_BRIDGE : 0) | (t["tunnel"] && t["tunnel"] !== "no" ? WAY_TUNNEL : 0) |
      (t["service"] ? WAY_SIDING : 0);
    for (const run of clipLine(line(e.geometry), outline)) {
      file.rails.kind.push(RAIL_KINDS.indexOf(kind));
      file.rails.flags.push(flags);
      encodeRun(run, file.rails.points);
    }
  }

  // Trees: mapped trees, and tree rows planted every 3.5 units.
  const trees: P[] = [];
  for (const e of all) {
    if (e.type === "node" && e.tags?.["natural"] === "tree") trees.push(project(e as LatLon));
    if (e.type === "way" && e.tags?.["natural"] === "tree_row") {
      const row = line(e.geometry);
      for (let i = 0; i + 1 < row.length; i++) {
        const [a, b] = [row[i]!, row[i + 1]!], steps = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3.5));
        for (let s = 0; s < steps; s++) trees.push([a[0] + (b[0] - a[0]) * s / steps, a[1] + (b[1] - a[1]) * s / steps]);
      }
    }
  }
  const clippedTrees = trees.filter(within).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const keptTrees = options.dense || clippedTrees.length > 8000 ? thinPoints(clippedTrees, 2.4) : clippedTrees;
  encodeRun(keptTrees, file.trees);

  // Stops: one per name and kind, at the mean of its mapped positions.
  const stops = new Map<string, { kind: StopKind; name: string; points: P[] }>();
  for (const e of all) {
    const kind = e.type === "node" && e.tags?.["name"] ? stopKind(e.tags) : null;
    if (!kind) continue;
    const p = project(e as LatLon), key = kind + "/" + e.tags!["name"];
    if (!within(p)) continue;
    const stop = stops.get(key) ?? { kind, name: e.tags!["name"]!, points: [] };
    stop.points.push(p);
    stops.set(key, stop);
  }
  for (const stop of [...stops.values()].sort((a, b) => a.name.localeCompare(b.name) || a.kind.localeCompare(b.kind))) {
    file.stops.kind.push(STOP_KINDS.indexOf(stop.kind));
    file.stops.name.push(nameOf(stop.name));
    encodeRun([centroid(stop.points)], file.stops.points);
  }

  // Street furniture and land barriers.
  const furniture: { kind: number; at: P }[] = [];
  for (const e of all) {
    const kind = e.type === "node" && e.tags ? furnitureKind(e.tags) : -1, at = kind >= 0 ? project(e as LatLon) : null;
    if (at && within(at)) furniture.push({ kind, at });
  }
  // When OSM street_lamp coverage is sparse, place procedural lamps along mapped streets and squares during bake.
  const lampKind = FURNITURE_KINDS.indexOf("lamp");
  const mappedLamps = furniture.filter((item) => item.kind === lampKind).length;
  if (mappedLamps < file.ways.kind.length / 4) {
    const seenCell = new Set<string>();
    const keyOf = (p: P): string => Math.round(p[0] / 8) + "," + Math.round(p[1] / 8);
    for (const item of furniture) if (item.kind === lampKind) seenCell.add(keyOf(item.at));
    for (const e of all) {
      if (e.type !== "way" || !e.tags) continue;
      const wk = wayKind(e.tags);
      if (!wk || !["main", "street", "pedestrian"].includes(wk) || e.tags["tunnel"]) continue;
      const pts = line(e.geometry);
      let carry = 4;
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i]!, b = pts[i + 1]!, dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
        if (len < 0.5) continue;
        const nx = -dz / len, nz = dx / len, offset = wk === "main" ? 2.4 : 1.5;
        for (let d = carry; d < len; d += 12) {
          const side = Math.round(d) % 2 === 0 ? 1 : -1;
          const p: P = [a[0] + (dx / len) * d + nx * offset * side, a[1] + (dz / len) * d + nz * offset * side];
          const k = keyOf(p);
          if (within(p) && !seenCell.has(k)) {
            seenCell.add(k);
            furniture.push({ kind: lampKind, at: p });
          }
        }
        carry = (carry + len) % 12;
      }
    }
  }
  furniture.sort((a, b) => a.kind - b.kind || a.at[1] - b.at[1] || a.at[0] - b.at[0]);
  const keptFurniture = options.dense || furniture.length > 10000
    ? FURNITURE_KINDS.flatMap((_, kind) => {
      const gap = kind === FURNITURE_KINDS.indexOf("lamp") ? 5.5 : kind === FURNITURE_KINDS.indexOf("crossing") ? 4 : 2.5;
      return thinPoints(furniture.filter((item) => item.kind === kind).map((item) => item.at), gap).map((at) => ({ kind, at }));
    })
    : furniture;
  file.furniture.kind = keptFurniture.map((item) => item.kind);
  encodeRun(keptFurniture.map((item) => item.at), file.furniture.points);
  for (const e of all) {
    const b = e.type === "way" ? e.tags?.["barrier"] ?? "" : "";
    const kind = (BARRIER_KINDS as readonly string[]).indexOf(b === "retaining_wall" ? "wall" : b === "guard_rail" ? "railing" : b);
    if (kind < 0) continue;
    for (const run of clipLine(line(e.geometry), outline)) {
      file.barriers.kind.push(kind);
      encodeRun(run, file.barriers.points);
    }
  }
  return { file, counts: { buildings: buildingCount, trees: keptTrees.length, stops: stops.size, furniture: keptFurniture.length } };
}
