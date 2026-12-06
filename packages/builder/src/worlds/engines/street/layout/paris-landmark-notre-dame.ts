// Cathedrale Notre-Dame de Paris: mapped parts in pale Lutetian limestone (post-2024 restoration) and weathered
// lead roofs, twin 69 m west towers with louvred belfries and Gallery of Kings, three west portals, glowing west
// and transept rose windows, flying buttresses, and the 96 m Viollet-le-Duc crossing fleche.
import { citySolids, illuminated, type CitySolids, type Material } from "../../../shared/layout/city-solids.ts";
import { inFootprint, orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { toPlan } from "../../../shared/layout/place-frame.ts";
import {
  band, centreOf, COCKEREL, colonnade, facing, lathe, onEdge, opening, pilaster, polygon, prism, vane, type Edge,
} from "./amsterdam-landmark-kit.ts";
import { drawMass, mappedRoof, type MassStyle } from "./amsterdam-landmark-mass.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import { room } from "./city-map-rooms.ts";
import type { LandmarkLook } from "./skin-amsterdam-landmarks.ts";
import { NOTRE_DAME_LOOK as LOOK } from "./skin-paris-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const metres = (m: number): number => m / CITY_UNIT;
const TAU = Math.PI * 2;
const FLECHE_TOP = 96 / CITY_UNIT;
const TOWER_TOP = metres(69);
const NAVE_EAVE = metres(33);

const piecesOf = (map: CityMap, b: MapBuilding): MapBuilding[] =>
  b.parts?.length ? b.parts.map((i) => map.buildings[i]!).filter(Boolean) : [b];

// Draw a circular Gothic rose window medallion on an exterior edge with stone tracery spokes.
function roseWindow(m: CitySolids, e: Edge, at: number, y: number, radius: number, glass: Material): void {
  const light = facing(e.n), r = Math.min(radius, e.length * .42);
  if (r < .35) return;
  const point = (s: number, dy: number, out: number): Point3 => {
    const [x, z] = onEdge(e, at + s, out);
    return [x, y + dy, z];
  };
  m.face(Array.from({ length: 16 }, (_, i) => point((r + .12) * Math.cos(i * TAU / 16), (r + .12) * Math.sin(i * TAU / 16), .03)), LOOK.trim, light);
  m.face(Array.from({ length: 16 }, (_, i) => point(r * Math.cos(i * TAU / 16), r * Math.sin(i * TAU / 16), .05)), glass, light + .08);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 6, dx = Math.cos(a) * r, dy = Math.sin(a) * r, w = .045;
    const nx = -Math.sin(a) * w, ny = Math.cos(a) * w;
    m.face([point(-dx - nx, -dy - ny, .065), point(dx - nx, dy - ny, .065), point(dx + nx, dy + ny, .065), point(-dx + nx, -dy + ny, .065)], LOOK.trim, light);
  }
  m.face(Array.from({ length: 12 }, (_, i) => point(r * .26 * Math.cos(i * TAU / 12), r * .26 * Math.sin(i * TAU / 12), .075)), LOOK.trim, light);
}

// Dress the west facade block and twin 69 m west towers: portals, Gallery of Kings, 9.6 m west rose, belfry arches.
function dressWestFront(m: CitySolids, e: Edge, from: number, to: number, piece: MapBuilding): void {
  const isTower = piece.top > metres(60);
  if (e.n[0] < -.5 && e.length > 2.2) {
    if (from < metres(6)) {
      opening(m, e, { at: e.length / 2, y: .15, width: Math.min(e.length * .58, metres(5.5)), height: metres(9.2),
        head: "pointed", glass: LOOK.door, frame: LOOK.trim, mullions: 1 });
    }
    if (from < metres(12) && to > metres(13.5)) {
      band(m, e, metres(10.6), metres(.6), .16, LOOK.trim);
      band(m, e, metres(13.1), metres(.5), .18, LOOK.trim);
      const niches = Math.max(3, Math.floor(e.length / .75));
      for (let i = 0; i < niches; i++) {
        opening(m, e, { at: (i + .5) * e.length / niches, y: metres(11.1), width: e.length / niches * .55, height: metres(1.8),
          head: "pointed", glass: LOOK.brick, frame: LOOK.trim });
      }
    }
    if (!isTower && from < metres(18) && to > metres(27) && e.length > 3.2) {
      roseWindow(m, e, e.length / 2, metres(20.5), metres(4.8), illuminated(LOOK.paint[0]!, true));
      for (const side of [-1, 1]) {
        opening(m, e, { at: e.length / 2 + side * (e.length * .36), y: metres(16), width: metres(1.6), height: metres(8.5),
          head: "pointed", glass: illuminated(LOOK.glass, true), frame: LOOK.trim, mullions: 1 });
      }
      band(m, e, metres(27), metres(.55), .18, LOOK.trim);
    }
  }
  if (isTower && to > TOWER_TOP - 1) {
    for (const at of [.16, e.length - .16]) pilaster(m, e, at, from, to - from, .32, .12, LOOK.trim);
    band(m, e, TOWER_TOP - .32, .32, .2, LOOK.trim);
    if (e.length > 2) {
      const belfryY = Math.max(from + .5, metres(46));
      if (to - belfryY > metres(6)) {
        for (const side of [-1, 1]) {
          opening(m, e, { at: e.length / 2 + side * e.length * .22, y: belfryY, width: Math.min(e.length * .34, metres(3.2)),
            height: to - belfryY - metres(3), head: "pointed", glass: "#2b2f36", frame: LOOK.trim, mullions: 1 });
        }
      }
    }
  }
}

const isButtress = (p: MapBuilding): boolean => p.top <= 14.5 && ringArea(p.rings[0] ?? []) < 2.2;
const isTowerPart = (p: MapBuilding): boolean => p.top > 25 && p.top < 35 && ringArea(p.rings[0] ?? []) > 10;

const style: MassStyle = {
  roof: (piece) => {
    if (piece.base >= 13 && piece.top <= 20) {
      return piece.roof === "unknown" ? { kind: "hip", rise: Math.max(.5, piece.top - piece.base - .2) }
        : mappedRoof(piece, 1.1, .2);
    }
    if (piece.top > 18) return { kind: "flat", rise: 0 };
    if (isButtress(piece)) return mappedRoof(piece, .9, .5);
    return piece.roof === "unknown" ? { kind: "flat", rise: 0 } : mappedRoof(piece, .85, 1.4);
  },
  wall: () => LOOK.stone,
  roofColor: (piece) => piece.base >= 13 || piece.top > 18 ? LOOK.lead : isButtress(piece) ? LOOK.trim : LOOK.lead,
  ridge: LOOK.trim,
  dress(m, e, from, to, piece, gable) {
    if (piece.top > 18 && piece.base < .3) {
      dressWestFront(m, e, from, to, piece);
      return;
    }
    if (isButtress(piece)) return;
    if (piece.base >= 13 && gable && e.length > 2.5) {
      // Transept gable rose medallion in the upper gable.
      roseWindow(m, e, e.length / 2, to + 1.2, 1.1, illuminated(LOOK.paint[1]!, true));
      return;
    }
    if (to - from < 1.8 || e.length < 1.5) return;
    const sill = from + Math.max(.4, (to - from) * .18);
    // Transept north/south faces on the clerestory (13789) get the 13 m rose window medallions.
    if (piece.top > 12 && piece.top < 15 && Math.abs(e.n[1]) > .82 && e.length > 3.6 && to - from > 2.4) {
      roseWindow(m, e, e.length / 2, (from + to) / 2, Math.min(metres(6.5), (to - from) * .46), illuminated(LOOK.paint[0]!, true));
      return;
    }
    const bays = Math.max(1, Math.round(e.length / metres(5.5)));
    for (let i = 0; i <= bays; i++) {
      if ((i > 0 && i < bays) || e.length > 3.5) pilaster(m, e, i * e.length / bays, from, to - from - .15, .28, .22, LOOK.stone);
    }
    if (to - sill < 1.2) return;
    for (let i = 0; i < bays; i++) {
      opening(m, e, { at: (i + .5) * e.length / bays, y: sill, width: Math.min(1.15, e.length / bays * .54),
        height: to - sill - .35, head: "pointed", glass: illuminated(LOOK.glass, (i + piece.index) % 2 === 0),
        frame: LOOK.trim, mullions: 2, transoms: 1 });
    }
  },
};

// Viollet-le-Duc's 96 m oak-and-lead crossing fleche spire.
function drawFleche(m: CitySolids, spire: MapBuilding, roofTop: number): void {
  const [x, z] = centreOf(spire.rings[0] ?? []);
  const y0 = Math.max(roofTop - .8, 17.8), y1 = y0 + metres(7.5), y2 = y1 + metres(6.5);
  const tip = FLECHE_TOP - .9;
  prism(m, polygon(x, z, 1.1, 8, Math.PI / 8), y0, y0 + 1.1, LOOK.lead, LOOK.lead);
  colonnade(m, x, z, .95, 8, y0 + 1.1, y1 - y0 - 1.2, .14, LOOK.lead, Math.PI / 8);
  lathe(m, x, z, [[.58, y0 + 1.1], [.58, y1 - .1]], 8, "#383d42", Math.PI / 8);
  prism(m, polygon(x, z, 1.02, 8, Math.PI / 8), y1 - .1, y1 + .2, LOOK.gold, LOOK.lead);
  colonnade(m, x, z, .72, 8, y1 + .2, y2 - y1 - .4, .11, LOOK.lead, Math.PI / 8);
  lathe(m, x, z, [[.42, y1 + .2], [.42, y2 - .2]], 8, "#383d42", Math.PI / 8);
  lathe(m, x, z, [[.78, y2 - .2], [.62, y2 + .4], [.36, y2 + 4.5], [.03, tip]], 8, LOOK.lead, Math.PI / 8);
  for (const ringY of [y2 + .4, y2 + 3.8, y2 + 7.2]) {
    const r = .62 * (1 - (ringY - y2) / Math.max(1, tip - y2)) + .08;
    lathe(m, x, z, [[r, ringY], [r, ringY + .18]], 8, LOOK.gold, Math.PI / 8);
  }
  vane(m, x, tip, z, .9, LOOK.gold, COCKEREL);
}

// Flying buttress flyers bridging from outer pier tops up to the clerestory wall.
function drawFlyers(m: CitySolids, piers: readonly MapBuilding[], nave: MapBuilding | undefined): void {
  if (!nave) return;
  const [nx, nz] = centreOf(nave.rings[0] ?? []);
  for (const pier of piers) {
    const [px, pz] = centreOf(pier.rings[0] ?? []);
    const dx = nx - px, dz = nz - pz, d = Math.hypot(dx, dz) || 1;
    const ux = dx / d, uz = dz / d, sx = -uz * .14, sz = ux * .14;
    const reach = Math.min(3.4, d * .42), y0 = Math.min(pier.top - .4, 11.2), y1 = Math.min(nave.top - .5, 13.2);
    const tx = px + ux * reach, tz = pz + uz * reach;
    m.face([[px - sx, y0, pz - sz], [tx - sx, y1, tz - sz], [tx + sx, y1, tz + sz], [px + sx, y0, pz + sz]], LOOK.trim, .92);
    m.face([[px - sx, y0 - .35, pz - sz], [tx - sx, y1 - .35, tz - sz], [tx - sx, y1, tz - sz], [px - sx, y0, pz - sz]], LOOK.stone, .78);
    m.face([[px + sx, y0, pz + sz], [tx + sx, y1, tz + sz], [tx + sx, y1 - .35, tz + sz], [px + sx, y0 - .35, pz + sz]], LOOK.stone, .86);
  }
}

function drawNotreDame(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const pieces = piecesOf(map, b);
  const spire = pieces.find((p) => p.top > 35);
  const body = pieces.filter((p) => p !== spire && ringArea(p.rings[0] ?? []) >= .25);
  const ground = body.filter((p) => p.base < .3);
  const upper = body.filter((p) => p.base >= .3 && p.top <= 20);
  drawMass(m, ground, style);
  drawMass(m, upper, style);
  // Tower corner pinnacles / parapets at 69 m.
  for (const tower of ground.filter(isTowerPart)) {
    for (const [cx, cz] of polygon(...centreOf(tower.rings[0] ?? []), 2.2, 4, Math.PI / 4)) {
      lathe(m, cx, cz, [[.22, TOWER_TOP], [.22, TOWER_TOP + .6], [0, TOWER_TOP + 1.2]], 4, LOOK.trim, Math.PI / 4);
    }
  }
  const nave = ground.find((p) => p.top > 12 && p.top < 15 && ringArea(p.rings[0] ?? []) > 200);
  drawFlyers(m, ground.filter(isButtress), nave);
  if (spire) drawFleche(m, spire, 18.75);
  return FLECHE_TOP + .5;
}

const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

const renamed = (rooms: readonly (readonly StreetRoom[])[], names: Readonly<Record<string, string>>): StreetRoom[] =>
  rooms.flat().map((r) => names[r.type ?? ""] && !r.name.startsWith(names[r.type ?? ""]!) ? { ...r, name: names[r.type ?? ""]! } : r);

// Lean Gothic/Renaissance Parisian church interior: limestone flagstones, nave arcade piers + stone vault ribs,
// bench banks either side of the central aisle, west organ gallery, choir stalls, and east High Altar.
export function parisCathedralFixtures(frame: PlaceFrame, spec: {
  look: LandmarkLook;
  organ: Point2;
  organLabel: string;
  eastLabel: string;
  bay: number;
  round: boolean;
  choir: number;
}): FloorFixtures[] {
  const FLOOR = .135, m = citySolids(), { layout } = frame;
  const [z0, z1] = layout.hall, mid = (z0 + z1) / 2, [r0, r1] = layout.hallRun;
  const height = (frame.levels[1] ?? 6) - (frame.levels[0] ?? 0);
  const inside = (x: number, z: number): boolean => inFootprint([x, z], frame.rings);
  const east = Math.cos(frame.yaw) >= 0 ? 1 : -1;
  const [organX, , organZ] = toPlan(frame, [spec.organ[0], 0, spec.organ[1]]), organ: Point2 = [organX - frame.x, organZ - frame.z];
  const westEnd = organ[0], eastEnd = east > 0 ? r1 : r0, pillars = (z1 - z0) * .25;
  const along = (from: number, to: number, step: number): number[] => {
    const span = Math.abs(to - from), count = Math.max(0, Math.floor(span / step)), lo = Math.min(from, to);
    return Array.from({ length: count }, (_, i) => lo + (i + .5) * span / count);
  };
  const { look } = spec, labels: FloorFixtures["labels"] = [];

  for (let x = r0, row = 0; x < r1; x += 2.4, row++) {
    for (let z = z0 + .1, k = 0; z + 2.2 < z1; z += 2.4, k++) {
      if (!inside(x + 1.2, z + 1.1)) continue;
      m.face([[x + .05, FLOOR, z], [x + 2.35, FLOOR, z], [x + 2.35, FLOOR, z + 2.3], [x + .05, FLOOR, z + 2.3]],
        look.slabs[(row * 3 + k * 5) % look.slabs.length]!);
    }
  }
  const spring = Math.min(height * .58, 6.5), crown = Math.min(height - .25, spring + pillars * .95);
  const xs = along(Math.min(westEnd, eastEnd) + 1.6, Math.max(westEnd, eastEnd) - 1.0, spec.bay);
  for (const x of xs) {
    for (const side of [-1, 1]) {
      const z = mid + side * pillars;
      if (!inside(x, z)) continue;
      if (spec.round) lathe(m, x, z, [[.42, FLOOR], [.42, .35], [.3, .45], [.3, spring - .4], [.42, spring]], 6, look.marble);
      else m.box(x, FLOOR, z, .75, spring, .75, look.plaster);
    }
    if (inside(x, mid - pillars) && inside(x, mid + pillars)) {
      for (let i = 0; i < 6; i++) {
        const a0 = i * Math.PI / 6, a1 = (i + 1) * Math.PI / 6, w = .08;
        const za = mid - Math.cos(a0) * pillars, ya = spring + Math.sin(a0) * (crown - spring);
        const zb = mid - Math.cos(a1) * pillars, yb = spring + Math.sin(a1) * (crown - spring);
        m.face([[x - w, ya, za], [x + w, ya, za], [x + w, yb, zb], [x - w, yb, zb]], look.vault, .9);
      }
    }
  }
  const choirStart = eastEnd - east * spec.choir, seatsFrom = westEnd + east * 2.8, seatsTo = choirStart - east * 1.4;
  const reach = Math.min(pillars - .6, 3.2), bankLen = Math.max(.6, reach - .6);
  for (const x of along(seatsFrom, seatsTo, 1.35)) {
    for (const side of [-1, 1]) {
      const zz = mid + side * (.6 + bankLen / 2);
      if (!inside(x, zz)) continue;
      m.box(x, FLOOR, zz, .32, .24, bankLen, look.bench);
      m.box(x - east * .15, FLOOR + .24, zz, .06, .26, bankLen, look.bench);
    }
  }
  // West Great Organ gallery and pipe towers.
  const orgW = (z1 - z0) * .3, orgTop = Math.min(height - .4, spring + 2.4), gal = Math.min(2.4, orgTop * .35);
  if (inside(organ[0] + east * .5, organ[1])) {
    m.box(organ[0] + east * .5, gal, organ[1], 1.1, .24, orgW + .5, look.oak);
    for (const [off, w, h] of [[0, orgW * .24, orgTop], [-.32, orgW * .18, orgTop * .84], [.32, orgW * .18, orgTop * .84]] as const) {
      const tz = organ[1] + off * orgW;
      m.box(organ[0] + east * .3, gal + .24, tz, .55, h - gal - .24, w, look.oak);
      m.box(organ[0] + east * .6, gal + .45, tz, .06, (h - gal) * .62, w * .72, look.pipes);
      m.box(organ[0] + east * .3, h, tz, .62, .12, w + .08, look.gold);
    }
    labels.push({ name: spec.organLabel, at: [organ[0] + east * .6, orgTop + .3, organ[1]] });
  }
  const naveMid = (seatsFrom + seatsTo) / 2;
  if (inside(naveMid, mid)) labels.push({ name: "Nave", at: [naveMid, .6, mid] });
  if (inside(choirStart, mid)) {
    m.box(choirStart, FLOOR + 1.4, mid, .16, .18, Math.min(z1 - z0 - .4, pillars * 2), look.gold);
    labels.push({ name: "Choir", at: [(choirStart + eastEnd) / 2, .8, mid] });
  }
  const altarX = eastEnd - east * 2.2;
  if (inside(altarX, mid)) {
    m.box(altarX, FLOOR, mid, .8, .55, 1.8, look.gold);
    m.box(altarX + east * .3, FLOOR, mid, .25, 1.2, .25, look.trim);
    labels.push({ name: spec.eastLabel, at: [altarX, 1.5, mid] });
  }
  const faces = m.faces.filter((f) => f.points.every(([x = 0, , z = 0]) => inside(x, z)));
  return [{ faces, labels }];
}

function notreDameFixtures(frame: PlaceFrame, organWorld: Point2): FloorFixtures[] {
  return parisCathedralFixtures(frame, {
    look: LOOK, organ: organWorld, organLabel: "Great Organ", eastLabel: "High Altar", bay: 3.4, round: true, choir: 8.5,
  });
}

export const NOTRE_DAME: MapLandmark = {
  top: FLECHE_TOP + 1,
  draw: drawNotreDame,
  plan(map, b, own) {
    const pieces = piecesOf(map, b);
    const nave = pieces.find((p) => p.top > 12 && p.top < 15 && ringArea(p.rings[0] ?? []) > 200) ?? b;
    const axis = orientedBox(nave.rings[0] ?? b.rings[0] ?? []).u;
    const westward: Point2 = axis[0] < 0 ? axis : [-axis[0], -axis[1]];
    const navePts = nave.rings[0] ?? b.rings[0] ?? [];
    const across = navePts.map(([x, z]) => -x * axis[1] + z * axis[0]);
    const along = navePts.map(([x, z]) => x * westward[0] + z * westward[1]);
    const width = Math.max(8, (Math.max(...across) - Math.min(...across)) * .62);
    const through = centreOf(navePts);
    const maxW = Math.max(...along), curW = through[0] * westward[0] + through[1] * westward[1];
    const organ: Point2 = [through[0] + westward[0] * (maxW - curW - 2.2), through[1] + westward[1] * (maxW - curW - 2.2)];
    return {
      floors: [renamed(own, {
        office: "Chapter room", "spare-office": "Chapter room", meeting: "Treasury",
        breakroom: "Sacristy", reception: "Visitors' desk",
      })],
      spare: cycle([
        ["chapel", "Chapel of Saint-Anne"], ["chapel", "Chapel of Saint-Marcel"], ["chapel", "Chapel of Saint-Denis"],
        ["chapel", "Chapel of Saint-Louis"], ["chapel", "Chapel of Sainte-Geneviève"], ["chapel", "Chapel of Saint-Charles"],
        ["chapel", "Chapel of Saint-Ferdinand"], ["chapel", "Chapel of Saint-Georges"], ["chapel", "Chapel of Saint-Guillaume"],
        ["chapel", "Chapel of Saint-Germain"], ["chapel", "Lady Chapel"], ["archive", "Treasury"],
        ["storage", "Sacristy"], ["chapel", "Baptistery"], ["meeting", "Chapter room"],
      ]),
      storeys: 1,
      eave: NAVE_EAVE,
      axis,
      hall: { width, through },
      finish: LOOK.finish,
      what: "Cathedrale Notre-Dame de Paris, Gothic cathedral on Ile de la Cite",
      fixtures: (frame) => notreDameFixtures(frame, organ),
    };
  },
};
