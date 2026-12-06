// Sainte-Chapelle on Ile de la Cite: Lutetian limestone buttresses between fifteen tall glowing cobalt-violet
// stained-glass lancets, steep dark Angers slate roof, and slender gilded-trim cedar/lead fleche spire rising 75 m.
// Two-storey interior: Chapelle Basse below and starry midnight-blue Chapelle Haute reliquary hall above.
import { citySolids, illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint, orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import {
  band, centreOf, colonnade, edgesOf, facing, lathe, onEdge, opening, pilaster, polygon, prism, ridgeRoof, walls, type Edge,
} from "./amsterdam-landmark-kit.ts";
import { drawMass, mappedRoof, type MassStyle } from "./amsterdam-landmark-mass.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import { room } from "./city-map-rooms.ts";
import { SAINTE_CHAPELLE_LOOK as LOOK } from "./skin-paris-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const metres = (m: number): number => m / CITY_UNIT;
const TAU = Math.PI * 2;
const FLECHE_TOP = 75 / CITY_UNIT;
const CHAPEL_EAVE = metres(30);
const LOWER_TOP = metres(7.5);

const piecesOf = (map: CityMap, b: MapBuilding): MapBuilding[] =>
  b.parts?.length ? b.parts.map((i) => map.buildings[i]!).filter(Boolean) : [b];

// Glowing west rose window medallion in the upper gable.
function westRose(m: CitySolids, e: Edge, y: number, r: number): void {
  const light = facing(e.n), radius = Math.min(r, e.length * .42);
  if (radius < .25) return;
  const point = (s: number, dy: number, out: number): Point3 => {
    const [x, z] = onEdge(e, e.length / 2 + s, out);
    return [x, y + dy, z];
  };
  m.face(Array.from({ length: 14 }, (_, i) => point((radius + .08) * Math.cos(i * TAU / 14), (radius + .08) * Math.sin(i * TAU / 14), .03)), LOOK.trim, light);
  m.face(Array.from({ length: 14 }, (_, i) => point(radius * Math.cos(i * TAU / 14), radius * Math.sin(i * TAU / 14), .05)), illuminated("#4a4fd4", true), light + .08);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 4, dx = Math.cos(a) * radius, dy = Math.sin(a) * radius, w = .035;
    m.face([point(-dx - w, -dy - w, .065), point(dx - w, dy - w, .065), point(dx + w, dy + w, .065), point(-dx + w, -dy + w, .065)], LOOK.trim, light);
  }
}

function dressChapelWall(m: CitySolids, e: Edge): void {
  band(m, e, 0, metres(1.1), .1, LOOK.trim);
  band(m, e, LOWER_TOP, metres(.45), .12, LOOK.trim);
  band(m, e, CHAPEL_EAVE - .22, .22, .16, LOOK.trim);
  if (e.length < 1.05) return;
  for (const at of [.1, e.length - .1]) {
    pilaster(m, e, at, 0, CHAPEL_EAVE, .24, .22, LOOK.stone);
    const [px, pz] = onEdge(e, at, .14);
    lathe(m, px, pz, [[.14, CHAPEL_EAVE], [.14, CHAPEL_EAVE + .25], [0, CHAPEL_EAVE + .9]], 4, LOOK.trim, Math.PI / 4);
  }
  const isWest = e.n[0] < -.7;
  if (isWest) {
    opening(m, e, { at: e.length / 2, y: .1, width: Math.min(e.length * .55, 1.1), height: LOWER_TOP - .5,
      head: "pointed", glass: LOOK.door, frame: LOOK.trim, mullions: 1 });
    westRose(m, e, LOWER_TOP + (CHAPEL_EAVE - LOWER_TOP) * .55, .95);
    return;
  }
  // Lower chapel pointed window + soaring Upper Chapel stained-glass lancet.
  opening(m, e, { at: e.length / 2, y: metres(1.5), width: Math.min(e.length * .52, 1.0), height: LOWER_TOP - metres(2.3),
    head: "pointed", glass: illuminated(LOOK.glass, true), frame: LOOK.trim, mullions: 1 });
  opening(m, e, { at: e.length / 2, y: LOWER_TOP + .4, width: Math.min(e.length * .68, 1.35), height: CHAPEL_EAVE - LOWER_TOP - .85,
    head: "pointed", glass: illuminated("#4a4fd4", true), frame: LOOK.trim, mullions: 2, transoms: 3 });
}

const roofStyle: MassStyle = {
  roof: (piece) => piece.roof === "unknown" ? { kind: "flat", rise: 0 } : mappedRoof(piece, 1.15, .15),
  wall: () => LOOK.stone,
  roofColor: () => LOOK.slate,
  ridge: LOOK.gold,
};

function drawFleche(m: CitySolids, spire: MapBuilding | undefined, fallbackCentre: Point2): void {
  const [x, z] = spire ? centreOf(spire.rings[0] ?? []) : fallbackCentre;
  const y0 = 17.2, y1 = 20.8, tip = FLECHE_TOP - .75;
  prism(m, polygon(x, z, .72, 8, Math.PI / 8), y0, y0 + .7, LOOK.lead, LOOK.lead);
  colonnade(m, x, z, .64, 8, y0 + .7, y1 - y0 - .8, .09, LOOK.lead, Math.PI / 8);
  lathe(m, x, z, [[.38, y0 + .7], [.38, y1 - .1]], 8, "#2c313a", Math.PI / 8);
  for (const [px, pz] of polygon(x, z, .82, 8, Math.PI / 8)) {
    lathe(m, px, pz, [[.08, y0 + .5], [.08, y1 + .5], [0, y1 + 1.2]], 4, LOOK.gold, Math.PI / 8);
  }
  lathe(m, x, z, [[.68, y1 - .1], [.54, y1 + .5], [.28, y1 + 4.2], [.02, tip]], 8, LOOK.lead, Math.PI / 8);
  for (const ry of [y1, y1 + 3.2, y1 + 6.4]) {
    const r = .54 * (1 - (ry - y1) / Math.max(1, tip - y1)) + .06;
    lathe(m, x, z, [[r, ry], [r, ry + .14]], 8, LOOK.gold, Math.PI / 8);
  }
  // Golden finial cross and angel crown at 75 m.
  m.box(x, tip, z, .05, .75, .05, LOOK.gold);
  m.box(x, tip + .5, z, .42, .05, .05, LOOK.gold);
}

function drawSainteChapelle(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [];
  walls(m, outer, 0, CHAPEL_EAVE, LOOK.stone);
  for (const e of edgesOf(outer, .15)) dressChapelWall(m, e);
  const pieces = piecesOf(map, b);
  const roofs = pieces.filter((p) => p.base >= 11 && p.top <= 19 && ringArea(p.rings[0] ?? []) > 5);
  if (roofs.length) drawMass(m, roofs, roofStyle);
  else ridgeRoof(m, outer, CHAPEL_EAVE, metres(12.5), LOOK.slate, LOOK.stone, LOOK.gold);
  // West corner turret pinnacles (13023, 13024).
  for (const turret of pieces.filter((p) => p.base < 1 && p.top >= 18 && p.top <= 20 && ringArea(p.rings[0] ?? []) > .5)) {
    const [tx, tz] = centreOf(turret.rings[0] ?? []);
    lathe(m, tx, tz, [[.52, CHAPEL_EAVE], [.52, 17.5], [.38, 17.8], [0, turret.top]], 6, LOOK.trim);
  }
  const spire = pieces.find((p) => p.top > 28);
  drawFleche(m, spire, centreOf(outer));
  return FLECHE_TOP;
}

const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

function chapelFixtures(frame: PlaceFrame): FloorFixtures[] {
  const inside = (x: number, z: number): boolean => inFootprint([x, z], frame.rings);
  const [r0, r1] = frame.layout.hallRun, [z0, z1] = frame.layout.hall, mid = (z0 + z1) / 2;
  const east = Math.cos(frame.yaw) >= 0 ? 1 : -1;
  const lo = Math.min(r0, r1) + .7, hi = Math.max(r0, r1) - .7;
  const lower = citySolids(), upper = citySolids();
  const lowLabels: FloorFixtures["labels"] = [], highLabels: FloorFixtures["labels"] = [];
  const lowH = Math.max(2.2, (frame.levels[1] ?? 4) - (frame.levels[0] ?? 0) - .3);
  const highH = Math.max(3.2, (frame.levels[2] ?? 10) - (frame.levels[1] ?? 4) - .3);

  // Ground floor: Chapelle Basse blue-and-gold columns and ticket vestibule.
  const cols = Math.max(3, Math.floor((hi - lo) / 1.8));
  for (let i = 0; i < cols; i++) {
    const x = lo + (i + .5) * (hi - lo) / cols;
    for (const side of [-1, 1]) {
      const z = mid + side * Math.min(1.4, (z1 - z0) * .28);
      if (!inside(x, z)) continue;
      lathe(lower, x, z, [[.2, .14], [.2, lowH * .75], [.26, lowH * .85]], 8, "#1d2b53");
      lathe(lower, x, z, [[.27, lowH * .85], [.27, lowH * .92]], 8, LOOK.gold);
    }
  }
  const vestX = east > 0 ? lo + .8 : hi - .8;
  if (inside(vestX, mid)) {
    lower.box(vestX, .14, mid, .6, .45, 1.4, LOOK.oak);
    lowLabels.push({ name: "Ticket vestibule", at: [vestX, 1.2, mid] });
  }
  if (inside((lo + hi) / 2, mid)) lowLabels.push({ name: "Chapelle Basse", at: [(lo + hi) / 2, 1.4, mid] });

  // Upper floor: Chapelle Haute stained glass ring, midnight-blue starry vault ribs, gilded baldaquin.
  const bays = Math.max(5, Math.floor((hi - lo) / 1.4));
  const spring = Math.min(highH * .6, 3.4), crown = Math.min(highH - .15, spring + 1.4);
  for (let i = 0; i < bays; i++) {
    const x = lo + (i + .5) * (hi - lo) / bays;
    for (const side of [-1, 1]) {
      const z = mid + side * Math.min(2.2, (z1 - z0) * .36);
      if (!inside(x, z)) continue;
      const pane = illuminated(i % 2 === 0 ? "#4a4fd4" : "#c83254", true);
      upper.box(x, .5, z, .75, Math.max(1.8, spring - .4), .08, pane);
      upper.box(x + .42, .14, z, .14, spring, .16, LOOK.trim);
    }
    const spanZ = Math.min(2.0, (z1 - z0) * .34);
    if (inside(x, mid - spanZ) && inside(x, mid + spanZ)) {
      for (let s = 0; s < 6; s++) {
        const a0 = s / 6 * Math.PI, a1 = (s + 1) / 6 * Math.PI;
        const za = mid - Math.cos(a0) * spanZ, ya = spring + Math.sin(a0) * (crown - spring);
        const zb = mid - Math.cos(a1) * spanZ, yb = spring + Math.sin(a1) * (crown - spring);
        upper.face([[x - .12, ya, za], [x + .12, ya, za], [x + .12, yb, zb], [x - .12, yb, zb]], "#1d2b53", .9);
      }
      upper.oval(x, crown - .04, mid, .14, .14, LOOK.gold, 5);
    }
  }
  const apseX = east > 0 ? hi - 1.1 : lo + 1.1;
  if (inside(apseX, mid)) {
    upper.box(apseX, .14, mid, .9, .55, 1.3, LOOK.gold);
    for (const dx of [-.45, .45]) for (const dz of [-.65, .65]) {
      if (inside(apseX + dx, mid + dz)) upper.box(apseX + dx, .69, mid + dz, .08, 1.5, .08, LOOK.gold);
    }
    upper.box(apseX, 2.19, mid, 1.05, .28, 1.45, LOOK.gold);
    highLabels.push({ name: "Baldaquin", at: [apseX, 2.7, mid] });
  }
  if (inside((lo + hi) / 2, mid)) highLabels.push({ name: "Chapelle Haute", at: [(lo + hi) / 2, 1.2, mid] });
  const filterIn = (faces: FloorFixtures["faces"]): FloorFixtures["faces"] =>
    faces.filter((f) => f.points.every(([x = 0, , z = 0]) => inside(x, z)));
  return [
    { faces: filterIn(lower.faces), labels: lowLabels },
    { faces: filterIn(upper.faces), labels: highLabels },
  ];
}

export const SAINTE_CHAPELLE: MapLandmark = {
  top: FLECHE_TOP + 1,
  draw: drawSainteChapelle,
  plan(_map, b) {
    const outer = b.rings[0] ?? [];
    const { u, lo, hi } = orientedBox(outer);
    const width = Math.max(4, (hi[1] - lo[1]) * .72);
    return {
      floors: [
        [room("chapel", "Chapelle Basse", 2), room("reception", "Ticket vestibule")],
        [room("chapel", "Chapelle Haute", 3)],
      ],
      spare: cycle([["storage", "Sacristy"], ["chapel", "Reliquary alcove"]]),
      storeys: 2,
      eave: 28 / CITY_UNIT,
      axis: u,
      hall: { width, through: centreOf(outer) },
      finish: LOOK.finish,
      what: "Royal Gothic chapel of Louis IX with jewel-box stained glass",
      fixtures: chapelFixtures,
    };
  },
};
