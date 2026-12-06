// Eglise Saint-Eustache at Les Halles: built directly from its single mapped footprint (110 m x 58 m) up to real
// Gothic-Renaissance height: 33.5 m nave walls with classical pilasters, flying buttresses, tall round-arched
// Renaissance windows, steep dark copper-slate pitched roof rising to 42 m, classical pedimented west front, and
// single 44 m west bell tower. Interior: soaring 33.4 m nave, Van den Heuvel pipe organ, choir, and Lady Chapel.
import { citySolids, illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint, orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { churchFixtures } from "./amsterdam-landmark-church-interior.ts";
import {
  band, centreOf, edgesOf, lathe, onEdge, opening, pilaster, polygon, prism, ridgeRoof, walls, type Edge,
} from "./amsterdam-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import { room } from "./city-map-rooms.ts";
import { SAINT_EUSTACHE_LOOK as LOOK } from "./skin-paris-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const metres = (m: number): number => m / CITY_UNIT;
const NAVE_EAVE = metres(33.5);
const RIDGE_TOP = metres(42);
const TOWER_TOP = metres(44);
const MAX_TOP = 45 / CITY_UNIT;

// Classical pedimented west front and flanking pilasters on west-facing edges.
function dressWestFront(m: CitySolids, e: Edge): void {
  band(m, e, 0, metres(1.2), .14, LOOK.trim);
  band(m, e, metres(14), metres(.45), .16, LOOK.trim);
  band(m, e, NAVE_EAVE - .25, .25, .2, LOOK.trim);
  for (const at of [.18, e.length - .18]) pilaster(m, e, at, 0, NAVE_EAVE, .32, .14, LOOK.trim);
  if (e.length < 1.6) return;
  opening(m, e, { at: e.length / 2, y: .12, width: Math.min(e.length * .5, 1.3), height: metres(8),
    head: "round", glass: LOOK.door, frame: LOOK.trim, mullions: 1 });
  opening(m, e, { at: e.length / 2, y: metres(15.5), width: Math.min(e.length * .46, 1.2), height: metres(12),
    head: "round", glass: illuminated(LOOK.glass, true), frame: LOOK.trim, mullions: 1, transoms: 2 });
  // Triangular classical pediment above the west cornice.
  const half = e.length * .46, rise = metres(4.2);
  const at = (s: number, dy: number, out: number): Point3 => {
    const [x, z] = onEdge(e, e.length / 2 + s, out);
    return [x, NAVE_EAVE + dy, z];
  };
  m.face([at(-half, 0, .06), at(half, 0, .06), at(0, rise, .06)], LOOK.stone, .92);
  m.face([at(-half, 0, .14), at(half, 0, .14), at(half, .22, .14), at(-half, .22, .14)], LOOK.trim, .95);
}

// Gothic-Renaissance nave/choir wall: classical pilasters, flying buttress piers, two tiers of round-arched windows.
function dressSideWall(m: CitySolids, e: Edge, ring: readonly Point2[], seed: number): void {
  band(m, e, 0, metres(1.2), .12, LOOK.trim);
  band(m, e, metres(14.5), metres(.4), .14, LOOK.trim);
  band(m, e, NAVE_EAVE - .24, .24, .18, LOOK.trim);
  if (e.length < 1.6) return;
  const bays = Math.max(1, Math.round(e.length / metres(6)));
  const step = e.length / bays;
  for (let i = 0; i <= bays; i++) {
    const at = i * step;
    pilaster(m, e, at, 0, NAVE_EAVE - .2, .3, .18, LOOK.trim);
    // Buttress pinnacle rising at cornice on long side walls.
    if (Math.abs(e.n[1]) > .65 && i > 0 && i < bays) {
      const [bx, bz] = onEdge(e, at, .12);
      if (inFootprint([bx - e.n[0] * .2, bz - e.n[1] * .2], [ring])) {
        lathe(m, bx, bz, [[.16, NAVE_EAVE], [.16, NAVE_EAVE + .55], [0, NAVE_EAVE + 1.3]], 4, LOOK.trim, Math.PI / 4);
      }
    }
  }
  for (let i = 0; i < bays; i++) {
    const at = (i + .5) * step, w = Math.min(step * .52, 1.35);
    opening(m, e, { at, y: metres(2.8), width: w, height: metres(9.6), head: "round",
      glass: illuminated(LOOK.glass, (i + seed) % 3 === 0), frame: LOOK.trim, mullions: 1, transoms: 1 });
    opening(m, e, { at, y: metres(16.5), width: w * .95, height: metres(13.8), head: "round",
      glass: illuminated(LOOK.glass, (i + seed) % 2 === 0), frame: LOOK.trim, mullions: 2, transoms: 2 });
  }
}

// Single classical west bell tower tucked inside the south-west corner of the west facade, rising to 44 m.
function drawWestTower(m: CitySolids, ring: readonly Point2[]): void {
  const westEdges = edgesOf(ring, 1.5).filter((e) => e.n[0] < -.75);
  const southWest = westEdges.sort((a, b) => b.a[1] - a.a[1])[0];
  if (!southWest) return;
  const anchor = onEdge(southWest, southWest.length / 2, -1.6);
  if (!inFootprint(anchor, [ring])) return;
  const [tx, tz] = anchor, r = 1.45, base = NAVE_EAVE - .8, belfryTop = metres(39.5);
  const shaft = polygon(tx, tz, r, 4, Math.PI / 4);
  prism(m, shaft, base, belfryTop, LOOK.stone, LOOK.copper);
  for (const e of edgesOf(shaft)) {
    for (const at of [.16, e.length - .16]) pilaster(m, e, at, base, belfryTop - base, .24, .1, LOOK.trim);
    opening(m, e, { at: e.length / 2, y: base + 1.0, width: e.length * .46, height: belfryTop - base - 1.5,
      head: "round", glass: "#2b2f35", frame: LOOK.trim, mullions: 1 });
    band(m, e, belfryTop - .2, .2, .16, LOOK.trim);
  }
  lathe(m, tx, tz, [[r * .85, belfryTop], [r * .8, belfryTop + .5], [r * .48, belfryTop + 1.1], [.08, TOWER_TOP - .3]], 8, LOOK.copper);
  lathe(m, tx, tz, [[.08, TOWER_TOP - .3], [0, TOWER_TOP]], 6, LOOK.gold);
}

function drawSaintEustache(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const ring = b.rings[0] ?? [];
  walls(m, ring, 0, NAVE_EAVE, LOOK.stone);
  for (const [idx, e] of edgesOf(ring, .4).entries()) {
    if (e.n[0] < -.75) dressWestFront(m, e);
    else dressSideWall(m, e, ring, idx);
  }
  ridgeRoof(m, ring, NAVE_EAVE, RIDGE_TOP - NAVE_EAVE, LOOK.slate, LOOK.stone, LOOK.copper);
  drawWestTower(m, ring);
  return MAX_TOP;
}

const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

const renamed = (rooms: readonly (readonly StreetRoom[])[], names: Readonly<Record<string, string>>): StreetRoom[] =>
  rooms.flat().map((r) => names[r.type ?? ""] && !r.name.startsWith(names[r.type ?? ""]!) ? { ...r, name: names[r.type ?? ""]! } : r);

function saintEustacheFixtures(frame: PlaceFrame, organWorld: Point2): FloorFixtures[] {
  const inside = (x: number, z: number): boolean => inFootprint([x, z], frame.rings);
  const base = churchFixtures(frame, {
    look: LOOK, organ: organWorld, pillars: (frame.layout.hall[1] - frame.layout.hall[0]) * .25,
    bay: 2.8, round: false, choir: 7.5, shutters: false, benches: false,
  });
  const east = Math.cos(frame.yaw) >= 0 ? 1 : -1;
  const [r0, r1] = frame.layout.hallRun, mid = (frame.layout.hall[0] + frame.layout.hall[1]) / 2;
  const ladyX = east > 0 ? r1 - 1.5 : r0 + 1.5;
  const faces = (base[0]?.faces ?? []).filter((f) => f.points.every(([x = 0, , z = 0]) => inside(x, z)));
  const labels = (base[0]?.labels ?? []).map((l) => l.name === "Organ" ? { ...l, name: "Van den Heuvel Organ" } : l)
    .filter((l) => inside(l.at[0] ?? 0, l.at[2] ?? 0));
  const m = citySolids();
  if (inside(ladyX, mid)) {
    m.box(ladyX, .14, mid, .65, .5, 1.3, LOOK.gold);
    labels.push({ name: "Lady Chapel", at: [ladyX, 1.4, mid] });
  }
  return [{ faces: [...faces, ...m.faces], labels }];
}

export const SAINT_EUSTACHE: MapLandmark = {
  top: MAX_TOP,
  draw: drawSaintEustache,
  plan(_map, b, own) {
    const ring = b.rings[0] ?? [];
    const { u, lo, hi } = orientedBox(ring);
    const westward: Point2 = u[0] < 0 ? u : [-u[0], -u[1]];
    const through = centreOf(ring);
    const along = ring.map(([x, z]) => x * westward[0] + z * westward[1]);
    const maxW = Math.max(...along), curW = through[0] * westward[0] + through[1] * westward[1];
    const organ: Point2 = [through[0] + westward[0] * (maxW - curW - 2.4), through[1] + westward[1] * (maxW - curW - 2.4)];
    return {
      floors: [renamed(own, {
        office: "Parish office", "spare-office": "Sacristy", meeting: "Chapter room",
        breakroom: "Verger's room", reception: "Visitors' desk",
      })],
      spare: cycle([
        ["chapel", "Lady Chapel"], ["chapel", "St Cecilia Chapel"], ["storage", "Sacristy"],
        ["chapel", "Baptistery"], ["chapel", "Chapel of the Pilgrims"],
      ]),
      storeys: 1,
      eave: metres(33.4),
      axis: u,
      hall: { width: Math.max(8, (hi[1] - lo[1]) * .65), through },
      finish: LOOK.finish,
      what: "Eglise Saint-Eustache, monumental Gothic-Renaissance parish church of Les Halles",
      fixtures: (frame) => saintEustacheFixtures(frame, organ),
    };
  },
};
