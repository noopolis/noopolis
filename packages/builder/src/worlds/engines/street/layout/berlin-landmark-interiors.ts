// Interior fixture builders for the 8 bespoke Berlin landmarks, all placed in the PlaceFrame's plan coordinates
// and guarded against courtyards and outer walls so every floor remains walkable.
import { citySolids, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { clipRing, earClip, inFootprint, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import { toPlan, type FloorFixtures, type PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { lathe } from "./amsterdam-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { stationFixtures } from "./city-map-station.ts";
import { BERLIN_PALETTE as P } from "./skin-berlin-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const FLOOR = .136, TAU = Math.PI * 2;
const DB_BLUE = "#172957", GRANITE = "#d5d0c6";

const inside = (frame: PlaceFrame, x: number, z: number, pad = .25): boolean =>
  [[0, 0], [pad, 0], [-pad, 0], [0, pad], [0, -pad]].every(([dx, dz]) => inFootprint([x + dx!, z + dz!], frame.rings));

const hallBox = (frame: PlaceFrame) => {
  const [z0, z1] = frame.layout.hall, [x0, x1] = frame.layout.hallRun;
  return { x0, x1, z0, z1, midX: (x0 + x1) / 2, midZ: (z0 + z1) / 2, spanX: x1 - x0, spanZ: z1 - z0 };
};

function safeRing(m: CitySolids, frame: PlaceFrame, x: number, z: number, r0: number, r1: number, y: number, color: string, sides = 24): void {
  for (let i = 0; i < sides; i++) {
    const a = i * TAU / sides, b = (i + 1) * TAU / sides;
    const p = (r: number, t: number): Point3 => [x + r * Math.cos(t), y, z + r * Math.sin(t)];
    const pts = [p(r0, a), p(r1, a), p(r1, b), p(r0, b)];
    if (pts.every(([px, , pz]) => inside(frame, px!, pz!, .05))) m.face(pts, color);
  }
}

function hallSlabs(m: CitySolids, frame: PlaceFrame, c0: string, c1: string, step = 1.4): void {
  const { x0, x1, z0, z1 } = hallBox(frame);
  for (let x = x0 + .1, row = 0; x + step < x1; x += step, row++) {
    for (let z = z0 + .1, col = 0; z + step < z1; z += step, col++) {
      const cx = x + step / 2, cz = z + step / 2;
      if (inside(frame, cx, cz, step * .48)) m.face([[x, FLOOR, z], [x + step - .03, FLOOR, z], [x + step - .03, FLOOR, z + step - .03], [x, FLOOR, z + step - .03]],
        (row + col) % 2 === 0 ? c0 : c1);
    }
  }
}

/** Brandenburger Tor: vaulted stone portals, benches in Raum der Stille and plinths in Besucherinfo. */
export function brandenburgerTorFixtures(frame: PlaceFrame): FloorFixtures[] {
  const m = citySolids(), { x0, x1, z0, z1, midX, midZ, spanX } = hallBox(frame);
  hallSlabs(m, frame, P.sandstonePale, P.sandstone, 1.1);
  for (let k = 0; k < 6; k++) {
    const x = x0 + (k + .5) * spanX / 6;
    for (const z of [z0 + .35, z1 - .35]) if (inside(frame, x, z, .3)) m.box(x, FLOOR, z, .45, 2.8, .45, P.sandstone);
  }
  // Raum der Stille stone benches at north end, Besucherinfo display plinths at south end.
  for (const dx of [-.9, .9]) {
    if (inside(frame, x0 + 1.4 + dx, midZ, .3)) m.box(x0 + 1.4 + dx, FLOOR, midZ, .6, .42, 1.3, P.plinth);
  }
  for (const dz of [-.55, .55]) {
    if (inside(frame, x1 - 1.5, midZ + dz, .25)) {
      m.box(x1 - 1.5, FLOOR, midZ + dz, .55, .75, .55, P.sandstonePale);
      m.box(x1 - 1.5, FLOOR + .75, midZ + dz, .35, .28, .35, P.copper);
    }
  }
  return [{ faces: m.faces, labels: [
    { name: "Mittelpassage", at: [midX, .6, midZ] },
    { name: "Raum der Stille", at: [x0 + 1.4, .9, midZ] },
    { name: "Besucherinfo", at: [x1 - 1.5, 1.1, midZ] },
  ] }];
}

/** Reichstagsgebaeude: circular Plenarsaal with federal eagle, Besuchertribuene and glass dome ramp. */
export function reichstagFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { midX, midZ, spanX, spanZ } = hallBox(frame);
  const r = Math.min(spanX, spanZ) * .36;
  const plenary = citySolids();
  safeRing(plenary, frame, midX, midZ, 0, r, FLOOR + .005, P.marble, 24);
  for (let tier = 0; tier < 3; tier++) {
    const r0 = r * (.42 + tier * .17), r1 = r0 + r * .13;
    safeRing(plenary, frame, midX, midZ, r0, r1, FLOOR + .12 * (tier + 1), tier % 2 ? "#46617d" : "#5a728a", 20);
  }
  if (inside(frame, midX + r * .55, midZ, .5)) {
    plenary.box(midX + r * .55, FLOOR, midZ, .8, .55, 1.8, P.oak);
    plenary.box(midX + r * .78, FLOOR + 1.2, midZ, .14, 1.1, 1.4, P.steelDark);
    plenary.box(midX + r * .72, FLOOR + 1.4, midZ, .08, .65, .75, P.gold);
  }

  const gallery = citySolids();
  if (inside(frame, midX, midZ, 1.2)) {
    lathe(gallery, midX, midZ, [[.8, FLOOR], [1.2, FLOOR + 1.4], [1.6, FLOOR + 2.6]], 12, P.domeGlow);
  }
  safeRing(gallery, frame, midX, midZ, r * .65, r * .95, FLOOR + .02, "#cfd6dc", 24);
  safeRing(gallery, frame, midX, midZ, r * .64, r * .69, FLOOR + .75, P.steelDark, 24);

  return [
    { faces: plenary.faces, labels: [{ name: "Plenarsaal", at: [midX, .9, midZ] }, { name: "Bundesadler", at: [midX + r * .72, 2.5, midZ] }] },
    { faces: gallery.faces, labels: [{ name: "Besuchertribuene", at: [midX, 1.1, midZ + r * .78] }, { name: "Glaskuppel", at: [midX, 2.8, midZ] }] },
  ];
}

/** Berliner Fernsehturm: Eingangshalle lift core and ticket desk; upper Aussichtsetage and Sphere Restaurant. */
export function fernsehturmFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { midX, midZ, spanX, spanZ } = hallBox(frame);
  const r = Math.min(spanX, spanZ) * .36;
  const ground = citySolids();
  if (inside(frame, midX, midZ, 1)) lathe(ground, midX, midZ, [[1.1, FLOOR], [1.1, 2.6]], 12, P.concrete);
  if (inside(frame, midX - r * .7, midZ, .5)) ground.box(midX - r * .7, FLOOR, midZ, .6, .95, 2.2, P.oak);

  const upper = citySolids();
  safeRing(upper, frame, midX, midZ, .9, Math.max(1.8, r * 1.15), FLOOR + .01, "#c6cbd0", 24);
  safeRing(upper, frame, midX, midZ, Math.max(1.7, r * 1.12), Math.max(1.85, r * 1.18), FLOOR + .8, P.sphereGlow, 24);
  if (inside(frame, midX, midZ, .9)) lathe(upper, midX, midZ, [[.95, FLOOR], [.95, 2.5]], 12, P.steelDark);
  const tableR = Math.max(1.3, r * .82);
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8, tx = midX + tableR * Math.cos(a), tz = midZ + tableR * Math.sin(a);
    if (!inside(frame, tx, tz, .35)) continue;
    lathe(upper, tx, tz, [[.1, FLOOR], [.1, FLOOR + .58], [.34, FLOOR + .62]], 8, P.marble);
    for (const s of [-1, 1]) upper.box(tx + s * .42, FLOOR, tz, .22, .42, .22, P.crimson);
  }
  return [
    { faces: ground.faces, labels: [{ name: "Eingangshalle", at: [midX - r * .7, 1.3, midZ] }] },
    { faces: upper.faces, labels: [{ name: "Aussichtsetage", at: [midX, 1.2, midZ + r * .9] }, { name: "Sphere Restaurant", at: [midX, 1.2, midZ - r * .6] }] },
  ];
}

/** Berliner Dom: Predigtkirche octagonal sanctuary, altar, marble pulpit, Sauer organ loft and Empore gallery. */
export function berlinerDomFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { x0, x1, z0, z1, midX, midZ, spanX, spanZ } = hallBox(frame);
  const east = Math.cos(frame.yaw) >= 0 ? 1 : -1, eastEnd = east > 0 ? x1 : x0, westEnd = east > 0 ? x0 : x1;
  const r = Math.min(spanX, spanZ) * .35;
  const ground = citySolids();
  safeRing(ground, frame, midX, midZ, 0, r, FLOOR + .005, P.sandstoneWarm, 8);
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8 + Math.PI / 8, px = midX + r * .92 * Math.cos(a), pz = midZ + r * .92 * Math.sin(a);
    if (inside(frame, px, pz, .35)) lathe(ground, px, pz, [[.38, FLOOR], [.38, 3.1]], 8, P.marble);
  }
  // Altar at east apse, marble pulpit and oak pews.
  const altarX = eastEnd - east * 1.6;
  if (inside(frame, altarX, midZ, .6)) {
    ground.box(altarX, FLOOR, midZ, 1.4, .26, 2.8, P.plinth);
    ground.box(altarX, FLOOR + .26, midZ, .8, .85, 1.9, P.marble);
    ground.box(altarX, FLOOR + 1.11, midZ, .1, .7, .1, P.gold);
  }
  if (inside(frame, midX + east * 1.5, midZ - r * .55, .4)) {
    lathe(ground, midX + east * 1.5, midZ - r * .55, [[.2, FLOOR], [.2, 1.1], [.48, 1.2], [.48, 1.9]], 8, P.marble);
  }
  for (let p = -3; p <= 2; p++) {
    const px = midX + p * .95;
    for (const side of [-1, 1]) {
      const pz = midZ + side * 1.6;
      if (inside(frame, px, pz, .4)) ground.box(px, FLOOR, pz, .38, .44, Math.min(2.2, (z1 - z0) * .22), P.oak);
    }
  }
  const organX = westEnd + east * .9;
  if (inside(frame, organX, midZ, .6)) {
    ground.box(organX, FLOOR, midZ, .9, 2.8, Math.min(4.2, spanZ * .45), P.oak);
    for (let k = -2; k <= 2; k++) ground.box(organX + east * .48, FLOOR + 1.2, midZ + k * .55, .08, 1.8, .18, P.gold);
  }

  const empore = citySolids();
  safeRing(empore, frame, midX, midZ, r * .72, r * .98, FLOOR + .01, P.sandstonePale, 8);
  safeRing(empore, frame, midX, midZ, r * .71, r * .76, FLOOR + .75, P.gold, 8);
  return [
    { faces: ground.faces, labels: [
      { name: "Predigtkirche", at: [midX, .9, midZ] },
      { name: "Altar", at: [altarX, 1.6, midZ] },
      { name: "Sauer-Orgel", at: [organX, 2.9, midZ] },
    ] },
    { faces: empore.faces, labels: [{ name: "Empore", at: [midX, 1.1, midZ + r * .82] }] },
  ];
}

/** Rotes Rathaus: vaulted Saeulenhalle on ground, Wappensaal/Festsaal and Senatssaal above. */
export function rotesRathausFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { x0, x1, z0, z1, midX, midZ } = hallBox(frame);
  const ground = citySolids();
  hallSlabs(ground, frame, P.sandstonePale, "#b6684b", 1.2);
  for (let x = x0 + 1.4; x < x1 - 1; x += 2.2) {
    for (const z of [z0 + .45, z1 - .45]) if (inside(frame, x, z, .3)) lathe(ground, x, z, [[.3, FLOOR], [.26, 2.8]], 8, P.brick);
  }
  const upper = citySolids();
  for (let x = x0 + 2; x < x1 - 2; x += 3.2) {
    if (inside(frame, x, midZ, .6)) {
      upper.box(x, FLOOR, midZ, 2.2, .68, 1.2, P.oak);
      for (const s of [-1, 1]) upper.box(x, FLOOR, midZ + s * .85, 1.6, .42, .28, P.crimson);
    }
  }
  return [
    { faces: ground.faces, labels: [{ name: "Saeulenhalle", at: [midX, .9, midZ] }] },
    { faces: upper.faces, labels: [{ name: "Festsaal", at: [midX, 1.1, midZ] }, { name: "Senatssaal", at: [x0 + 2.5, 1.1, midZ] }] },
  ];
}

/** Altes Museum: Vorhalle colonnade and Pantheon-inspired central Rotunde with Corinthian columns and plinths. */
export function altesMuseumFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { x0, midX, midZ, spanX, spanZ } = hallBox(frame);
  const r = Math.min(spanX, spanZ) * .38;
  const ground = citySolids();
  hallSlabs(ground, frame, P.marble, P.sandstonePale, 1.2);
  safeRing(ground, frame, midX, midZ, 0, r, FLOOR + .008, P.sandstone, 24);
  safeRing(ground, frame, midX, midZ, r * .25, r * .28, FLOOR + .012, P.gold, 24);
  for (let i = 0; i < 12; i++) {
    const a = i * TAU / 12, cx = midX + r * .88 * Math.cos(a), cz = midZ + r * .88 * Math.sin(a);
    if (inside(frame, cx, cz, .28)) lathe(ground, cx, cz, [[.26, FLOOR], [.22, 2.8]], 8, P.sandstonePale);
    if (i % 2 === 0) {
      const px = midX + r * .55 * Math.cos(a), pz = midZ + r * .55 * Math.sin(a);
      if (inside(frame, px, pz, .25)) {
        ground.box(px, FLOOR, pz, .42, .85, .42, P.plinth);
        lathe(ground, px, pz, [[.14, FLOOR + .85], [.12, FLOOR + 1.5], [0, FLOOR + 1.75]], 6, P.marble);
      }
    }
  }
  const upper = citySolids();
  safeRing(upper, frame, midX, midZ, r * .66, r * .92, FLOOR + .01, P.sandstonePale, 24);
  safeRing(upper, frame, midX, midZ, r * .65, r * .7, FLOOR + .75, P.plinth, 24);
  return [
    { faces: ground.faces, labels: [{ name: "Vorhalle", at: [x0 + 1.8, .9, midZ] }, { name: "Rotunde", at: [midX, 1.1, midZ] }] },
    { faces: upper.faces, labels: [{ name: "Rotundengalerie", at: [midX, 1.1, midZ + r * .78] }] },
  ];
}

/** Konzerthaus Berlin: Vestibuel columns on ground and crimson-and-gold Grosser Saal concert hall above. */
export function konzerthausFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { x0, x1, z0, z1, midX, midZ, spanZ } = hallBox(frame);
  const ground = citySolids();
  hallSlabs(ground, frame, P.marble, P.sandstonePale, 1.3);
  for (let x = x0 + 1.6; x < x1 - 1.2; x += 2.6) {
    for (const z of [z0 + .4, z1 - .4]) if (inside(frame, x, z, .3)) lathe(ground, x, z, [[.28, FLOOR], [.24, 2.7]], 8, P.sandstonePale);
  }
  const hall = citySolids();
  const stageX = x1 - 2.4;
  if (inside(frame, stageX, midZ, .8)) {
    hall.box(stageX, FLOOR, midZ, 3.2, .45, Math.min(4.8, spanZ * .75), P.oak);
    hall.box(stageX + 1.2, FLOOR + .45, midZ, .55, 2.6, Math.min(3.6, spanZ * .58), P.oak);
    for (let k = -3; k <= 3; k++) hall.box(stageX + .88, FLOOR + 1.1, midZ + k * .42, .08, 1.7, .14, P.gold);
  }
  for (let x = x0 + 1.6; x < stageX - 2.2; x += .88) {
    for (const side of [-1, 1]) {
      const pz = midZ + side * Math.min(1.4, spanZ * .25);
      if (inside(frame, x, pz, .35)) hall.box(x, FLOOR, pz, .42, .42, Math.min(1.8, spanZ * .32), P.crimson);
    }
  }
  return [
    { faces: ground.faces, labels: [{ name: "Vestibuel", at: [midX, .9, midZ] }] },
    { faces: hall.faces, labels: [{ name: "Grosser Saal", at: [midX, 1.1, midZ] }, { name: "Konzertorgel", at: [stageX + 1.2, 2.9, midZ] }] },
  ];
}

/** Berlin Hauptbahnhof: concourse galleries plus elevated Stadtbahn platforms, tracks and DB signage. */
export function hauptbahnhofFixtures(map: CityMap, b: MapBuilding, frame: PlaceFrame, concourse: readonly StreetRoom[]): FloorFixtures[] {
  const base = stationFixtures(map, b, frame, concourse);
  const local = ([x, z]: Point2): Point2 => {
    const [px, , pz] = toPlan(frame, [x, 0, z]);
    return [px - frame.x, pz - frame.z];
  };
  const { midX, midZ, x0, x1 } = hallBox(frame);
  const below = citySolids();
  for (const f of base[0]?.faces ?? []) if (f.points.every(([px, , pz]) => inside(frame, px!, pz!, .05))) below.faces.push(f);
  if (inside(frame, x0 + 2.5, midZ, .5)) below.box(x0 + 2.5, FLOOR, midZ, 1.2, .95, 3.2, DB_BLUE);

  const above = citySolids();
  for (const f of base[1]?.faces ?? []) if (f.points.every(([px, , pz]) => inside(frame, px!, pz!, .05))) above.faces.push(f);
  const platTop = FLOOR + .36, bounds: [number, number, number, number] = [x0 - 2, x1 + 2, -Infinity, Infinity];
  const labels = [...(base[1]?.labels ?? [])];
  let idx = labels.length;
  const [bl, br, bn, bf] = b.box;
  const nearBox = (x: number, z: number): boolean => x >= bl - 2 && x <= br + 2 && z >= bn - 2 && z <= bf + 2;
  for (const cover of map.cover) {
    if (cover.kind !== "platform") continue;
    const [cl, cr, cn, cf] = cover.box;
    if (cr < bl - 2 || cl > br + 2 || cf < bn - 2 || cn > bf + 2 || ringArea(cover.rings[0] ?? []) < 50) continue;
    const clipped = clipRing((cover.rings[0] ?? []).map(local), bounds);
    if (clipped.length < 3) continue;
    const tris = earClip(clipped).filter((tri) => tri.every(([tx, tz]) => inside(frame, tx!, tz!, .05)));
    if (!tris.length) continue;
    for (const tri of tris) above.face(tri.map(([x, z]): Point3 => [x, platTop, z]), GRANITE);
    const [sx, sz] = tris[0]![0]!;
    if (inside(frame, sx, sz, .2)) {
      above.box(sx, platTop, sz, .12, 1.8, .12, P.steelDark);
      above.box(sx, platTop + 1.65, sz, 2.4, .45, .2, DB_BLUE);
      labels.push({ name: "Gleis " + (++idx + 10), at: [sx, platTop + 2.1, sz] });
    }
  }
  if (!labels.length && inside(frame, midX, midZ, 1)) {
    above.box(midX, platTop, midZ, Math.min(8, x1 - x0 - 2), .36, 1.8, GRANITE);
    above.box(midX, platTop + 1.65, midZ, 2.4, .45, .2, DB_BLUE);
    labels.push({ name: "Stadtbahnsteig", at: [midX, platTop + 2.1, midZ] });
  }
  for (const rail of map.rails) {
    if (rail.kind !== "rail") continue;
    for (let i = 0; i + 1 < rail.points.length; i++) {
      const rp = rail.points[i]!, rq = rail.points[i + 1]!;
      if (!nearBox(rp[0], rp[1]) && !nearBox(rq[0], rq[1])) continue;
      const p = local(rp), q = local(rq);
      if (!inside(frame, p[0], p[1], .05) || !inside(frame, q[0], q[1], .05)) continue;
      const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
      if (len > .1) above.box((p[0] + q[0]) / 2, FLOOR + .02, (p[1] + q[1]) / 2, len, .05, .36, P.steelDark, Math.atan2(dz, dx));
    }
  }
  return [
    { faces: below.faces, labels: [{ name: "Reisezentrum", at: [x0 + 2.5, 1.2, midZ] }, { name: "Passage", at: [midX, .9, midZ] }] },
    { faces: above.faces, labels },
  ];
}
