// Reichstagsgebaeude inside (Paul Wallot 1894, Norman Foster 1999), by the Bundestag's own levels: the Erdgeschoss, the
// Plenarebene with the Plenarsaal open up to the roof, the Besucherebene with the visitors' tribunes, the
// Praesidialebene, the Fraktionsebene and the roof terrace under the glass dome. The members face the Praesidium and
// the Bundesadler on the east wall; the Westeingangshalle behind the portico rises with its Schwarz Rot Gold panels.
// Sources: bundestag.de (architecture, levels, Plenum, Kuppel), docs/cities/berlin/research.md.
import { citySolids, inFootprint, partsIn, type FloorFixtures, type PlaceFrame } from "../../../shared/layout/index.ts";
import { centreOf } from "./amsterdam-landmark-kit.ts";
import { metres, piecesOf, REICHSTAG_CORNICE } from "./berlin-landmark-civic.ts";
import { fanSeating, wallEmblem } from "./city-landmark-chamber.ts";
import { glassDome } from "./city-landmark-dome.ts";
import type { LandmarkPlan } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { room } from "./city-map-rooms.ts";
import { BERLIN_PALETTE as P, REICHSTAG_FINISH, REICHSTAG_LOOK as L } from "./skin-berlin-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const FLOOR = .136;
// Each level's floor above the ground in metres, then the dome's crown over the roof terrace.
const LEVELS_M = [5.6, 10.8, 15.6, 20.6, 26, 47];
const LEVEL_NAMES = ["Erdgeschoss", "Plenarebene", "Besucherebene", "Präsidialebene", "Fraktionsebene", "Dachterrasse"];
const ROOF = 5, PLENUM = 1;

const SPARE: readonly (readonly (readonly [string, string])[])[] = [
  [["office", "Parlamentssekretariat"], ["storage", "Haustechnik"]],
  [["office", "Abgeordnetenbüro"], ["meeting", "Sitzungssaal"]],
  [["office", "Pressearbeitsraum"], ["meeting", "Vortragsraum"]],
  [["office", "Verwaltung"], ["meeting", "Besprechungsraum"]],
  [["office", "Fraktionsbüro"], ["meeting", "Besprechungsraum"]],
];

/** The Federal Eagle after Ludwig Gies, across -0.5 to 0.5 and up 0 to 1: spread wings, head turned to its right. */
export const BUNDESADLER: readonly Point2[] = [
  [0, 1], [.07, .96], [.07, .88], [.16, .86], [.3, .93], [.42, .9], [.5, .8], [.5, .62], [.44, .46], [.36, .36], [.3, .42],
  [.26, .34], [.2, .26], [.18, .14], [.24, .04], [.14, .06], [.1, 0], [.04, .08], [0, .02], [-.04, .08], [-.1, 0], [-.14, .06],
  [-.24, .04], [-.18, .14], [-.2, .26], [-.26, .34], [-.3, .42], [-.36, .36], [-.44, .46], [-.5, .62], [-.5, .8], [-.42, .9],
  [-.3, .93], [-.16, .86], [-.07, .88], [-.15, .91], [-.07, .97],
];

// The plenary chamber lies on the axis between the two courtyards, under the dome.
function chamberCentre(map: CityMap, b: MapBuilding, axis: Point2, through: Point2): Point2 {
  const dome = piecesOf(map, b).find((p) => p.roof === "dome"), [dx, dz] = dome ? centreOf(dome.rings[0] ?? []) : b.centre;
  const along = (dx - through[0]) * axis[0] + (dz - through[1]) * axis[1];
  return [through[0] + axis[0] * along, through[1] + axis[1] * along];
}

/** The Reichstag's program: its six levels, the Plenarsaal open from the Plenarebene through the roof under the dome
 * and the Westeingangshalle open behind the portico. `span` is the courtyards' axis, the point between them and how
 * far apart they stand. */
export function reichstagPlan(map: CityMap, b: MapBuilding, { axis, through, gap }: { axis: Point2; through: Point2; gap: number }): LandmarkPlan {
  const width = Math.min(15, gap), half = width / 2 - .55, centre = chamberCentre(map, b, axis, through);
  const west = axis[0] < 0 ? 1 : -1, hallLong = metres(36) / 2, lobby = metres(10) / 2;
  const lobbyAt: Point2 = [centre[0] + west * axis[0] * (hallLong + lobby + .6), centre[1] + west * axis[1] * (hallLong + lobby + .6)];
  const floors: StreetRoom[][] = [
    [room("reception", "Besucherdienst", 2), room("office", "Parlamentssekretariat", 2), room("storage", "Haustechnik", 2)],
    [room("chapel", "Andachtsraum", 2), room("breakroom", "Abgeordnetenlobby", 3), room("meeting", "Sitzungssaal", 2)],
    [room("meeting", "Vortragssaal", 3), room("office", "Pressearbeitsraum", 2)],
    [room("office", "Präsidentenbüro", 2), room("council", "Ältestenratssaal", 3), room("meeting", "Empfangssaal", 2)],
    [room("council", "Fraktionssaal", 3), room("council", "Fraktionssaal", 3), room("office", "Fraktionsbüro", 2)],
    [],
  ];
  return {
    floors, spare: (floor, slot) => room(...SPARE[Math.min(floor, SPARE.length - 1)]![slot % 2]!),
    storeys: LEVEL_NAMES.length, eave: REICHSTAG_CORNICE, axis, hall: { width, through },
    levels: [.34, ...LEVELS_M.map(metres)], levelNames: LEVEL_NAMES,
    wells: [
      { centre, half: [hallLong, half], from: PLENUM, to: ROOF, floor: L.carpet, rail: P.steelDark },
      { centre: lobbyAt, half: [lobby, half], from: PLENUM, to: 4, floor: P.marble, rail: P.steelDark },
    ],
    finish: REICHSTAG_FINISH, what: "Seat of the German Bundestag under Norman Foster's glass dome",
    fixtures: reichstagFixtures,
  };
}

// What the chamber and the west hall frame in the plan: east as a sign along x, the north side as a sign along z.
function bearings(frame: PlaceFrame) {
  const [chamber, lobby] = frame.wells ?? [];
  const c = Math.cos(frame.yaw), east = c >= 0 ? 1 : -1, north = c >= 0 ? -1 : 1;
  return { chamber: chamber?.rect ?? [-6, 6, -5, 5], lobby: lobby?.rect, east, north };
}

/** Fixtures by level: the Plenarsaal and Westeingangshalle, the tribunes, and the roof terrace with the dome. */
export function reichstagFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { chamber: [l, r, n, f], lobby, east, north } = bearings(frame), midX = (l + r) / 2, midZ = (n + f) / 2;
  const eastX = east > 0 ? r : l, westX = east > 0 ? l : r;
  const fixtures: FloorFixtures[] = Array.from({ length: LEVEL_NAMES.length }, () => ({ faces: [], labels: [] }));

  // Plenarebene: carpet, the Praesidium on its dais under the eagle, the lectern, the benches either side, the members.
  const plenum = citySolids();
  plenum.face([[l, FLOOR, n], [r, FLOOR, n], [r, FLOOR, f], [l, FLOOR, f]], L.carpet);
  // The wall behind the Praesidium stands as high as an opened floor's walls; the eagle hangs over the dais.
  plenum.box(eastX - east * .2, FLOOR, midZ, .3, 3.3, 7.2, L.wall);
  wallEmblem(plenum, { outline: BUNDESADLER, x: eastX - east * .36, y: FLOOR + .75, z: midZ, normal: [-east, 0],
    width: 2.9, height: 2.4, color: L.eagle });
  const dais = eastX - east * 1.3, lectern = eastX - east * 2.6;
  plenum.box(dais, FLOOR, midZ, 1.5, .5, 5.2, L.dais);
  plenum.box(dais + east * .1, FLOOR + .5, midZ, .55, .42, 2.6, L.desk);
  for (const dz of [-.8, 0, .8]) plenum.box(dais + east * .5, FLOOR + .5, midZ + dz, .4, .55, .4, L.chair);
  plenum.box(lectern, FLOOR, midZ, .5, .8, .9, L.dais);
  plenum.box(lectern - east * .9, FLOOR, midZ, .6, .48, 2.4, L.desk);
  for (const side of [north, -north]) {
    for (let k = 0; k < 6; k++) {
      const x = eastX - east * (1.2 + k * .55), z = midZ + side * (3.3 + k * .12);
      plenum.box(x, FLOOR, z, .46, .42, .5, side === north ? L.government : L.chair);
    }
  }
  const seats = fanSeating(plenum, {
    x: lectern, z: midZ, heading: east > 0 ? 0 : Math.PI, near: 2.4, far: Math.abs(lectern - westX) - .6, rows: 12,
    spread: 1.45, seat: .54, rise: .04, aisles: 5, chair: L.chair, desk: L.desk,
    keep: (x, z) => x > l + .35 && x < r - .35 && z > n + .35 && z < f - .35 && Math.abs(x - eastX) > 3.6,
  }, FLOOR);
  if (lobby) {
    const [ll, lr, ln, lf] = lobby, wall = east > 0 ? ll + .2 : lr - .2, lz = (ln + lf) / 2;
    plenum.face([[ll, FLOOR, ln], [lr, FLOOR, ln], [lr, FLOOR, lf], [ll, FLOOR, lf]], P.marble);
    L.flag.forEach((color, i) => plenum.box(wall, FLOOR + .2, lz + (i - 1) * 1.1, .12, 4.2, 1, color));
    fixtures[PLENUM]!.labels.push({ name: "Westeingangshalle", at: [(ll + lr) / 2, 1, lz] }, { name: "Schwarz Rot Gold", at: [wall, 2.4, lz] });
  }
  fixtures[PLENUM]!.faces.push(...plenum.faces);
  fixtures[PLENUM]!.labels.push({ name: "Plenarsaal (" + seats + " Plätze)", at: [midX, 1.2, midZ] }, { name: "Bundesadler", at: [eastX - east * .5, 3.5, midZ] },
    { name: "Regierungsbank", at: [eastX - east * 2.2, .9, midZ + north * 3.6] }, { name: "Bundesrat", at: [eastX - east * 2.2, .9, midZ - north * 3.6] });

  // Besucherebene: tribunes stepped up toward the walls on the north and south rims, rails along their fronts.
  const gallery = citySolids();
  for (const side of [-1, 1]) {
    const rim = side < 0 ? n : f, inward = -side;
    for (let row = 0; row < 3; row++) {
      const z = rim + inward * (.3 + row * .55), y = FLOOR + (2 - row) * .22;
      gallery.box(midX - east * .8, FLOOR, z, (r - l) - 3.2, y - FLOOR + .02, .55, L.dais);
      for (let x = l + 1.4; x < r - 2.6; x += .6) gallery.box(x, y, z, .44, .4, .42, L.chair);
    }
    gallery.box(midX - east * .8, FLOOR, rim + inward * 1.95, (r - l) - 3.2, .62, .05, P.steelDark);
  }
  fixtures[2]!.faces.push(...gallery.faces);
  fixtures[2]!.labels.push({ name: "Besuchertribüne", at: [midX, 1.3, n + .8] }, { name: "Besuchertribüne", at: [midX, 1.3, f - .8] });
  fixtures[0]!.labels.push(...courtyardLabels(frame, midX, n, f, north));
  fixtures[3]!.labels.push({ name: "Präsidialebene", at: [midX, 1, midZ] });
  fixtures[4]!.labels.push({ name: "Fraktionsebene", at: [midX, 1, midZ] });
  fixtures[ROOF] = roofTerrace(frame, midX, midZ, eastX, east, n, f);
  return fixtures;
}

// The north courtyard holds Hans Haacke's trough "Der Bevölkerung"; each courtyard is found beyond the hall's band.
function courtyardLabels(frame: PlaceFrame, x: number, n: number, f: number, north: number): FloorFixtures["labels"] {
  const out: FloorFixtures["labels"] = [];
  for (const side of [-1, 1]) {
    let z = side < 0 ? n : f, start: number | undefined;
    for (let step = 0; step < 120; step++, z += side * .25) {
      const open = !inFootprint([x, z], frame.rings);
      if (open && start === undefined) start = z;
      if (!open && start !== undefined) break;
    }
    if (start !== undefined) out.push({ name: side === north ? "Nordhof: Der Bevölkerung" : "Südhof", at: [x, 1, (start + z) / 2] });
  }
  return out;
}

// The roof terrace: stone paving, Foster's dome over the chamber with its two 230 m ramps and its cone of 360 mirrors,
// and the roof garden restaurant at the east end.
function roofTerrace(frame: PlaceFrame, x: number, z: number, eastX: number, east: number, n: number, f: number): FloorFixtures {
  const m = citySolids();
  const [l, r] = frame.wells?.[0]?.rect ?? [x, x];
  for (const box of [[-Infinity, l, -Infinity, Infinity], [r, Infinity, -Infinity, Infinity], [l, r, -Infinity, n], [l, r, f, Infinity]] as const)
    // Paving leaves out the slivers the footprint's outline makes at the towers' corners.
    for (const part of partsIn(frame, [...box])) if (part.every(([px, pz]) => [[.4, 0], [-.4, 0], [0, .4], [0, -.4]]
      .some(([dx, dz]) => inFootprint([px + dx!, pz + dz!], frame.rings)))) m.face(part.map(([px, pz]) => [px, FLOOR - .004, pz]), L.terrace);
  const apex = metres(47) - REICHSTAG_CORNICE, top = metres(40) - REICHSTAG_CORNICE;
  glassDome(m, { x, z, base: FLOOR, apex, radius: metres(20), ribs: 24, rings: 17, steel: P.steel, ramp: L.ramp,
    ramps: { count: 2, length: metres(230), width: metres(1.8), top },
    cone: { foot: -.4, head: top + .3, footRadius: metres(1.25), headRadius: metres(7.5), facets: 30, tiers: 12 }, mirror: L.mirror });
  const restaurant = eastX + east * 2.4, keep = (px: number, pz: number): boolean => inFootprint([px, pz], frame.rings);
  for (let i = 0; i < 3; i++) {
    for (let j = -2; j <= 2; j++) {
      const tx = restaurant + east * i * 1.3, tz = z + j * 1.25;
      if (!keep(tx, tz) || tz < n || tz > f) continue;
      m.box(tx, FLOOR, tz, .55, .5, .55, L.table);
      for (const [dx, dz] of [[.45, 0], [-.45, 0]]) m.box(tx + dx!, FLOOR, tz + dz!, .3, .32, .3, L.government);
    }
  }
  return { faces: m.faces, labels: [
    { name: "Glaskuppel", at: [x, apex + .4, z] }, { name: "Spiegelkegel", at: [x, 1.6, z] },
    { name: "Dachgartenrestaurant", at: [restaurant + east * 1.3, 1, z] }, { name: "Dachterrasse", at: [x, 1, n + .6] },
  ] };
}
