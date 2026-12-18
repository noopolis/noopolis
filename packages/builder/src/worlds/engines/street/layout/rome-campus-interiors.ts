// Bespoke interior fixtures for AD 320 Campus Martius landmarks:
// - Pantheon circular rotunda cutaway (alternating square-and-roundel opus sectile floor, 7 radial niches with columns
//   in antis, 8 projecting pedimented aediculae with planetary cult statues, rear cutaway coffered dome & bronze oculus,
//   and Egyptian granite octastyle pronaos; zero pews or office desks).
// - Imperial bath suites (reusing ancient-baths.ts), Saepta Julia luxury bazaar stalls,
//   multi-storey insula cenacula (reusing ancient-insula-kit.ts), and workshops/horrea/stables (ancient-workshop-kit.ts).
import {
  ancientPaint, citySolids, illuminated, inFootprint,
  type CitySolids, type FloorFixtures, type Material, type PlaceFrame,
} from "../../../shared/layout/index.ts";
import { basilicaHallFixtures } from "./ancient-basilica-kit.ts";
import { bathRoom } from "./ancient-baths.ts";
import { insulaInteriorFixtures } from "./ancient-insula-kit.ts";
import { enthronedStatue, standingStatue } from "./ancient-statue-kit.ts";
import { workshopInteriorFixtures, type WorkshopKind } from "./ancient-workshop-kit.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_STONES } from "./skin-rome-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

const FLOOR = 0.136;
const m2u = (metres: number): number => metres / M;
type Rings = readonly (readonly Point2[])[];

function fitsBox(rings: Rings, x: number, z: number, w: number, d: number): boolean {
  const hw = w / 2 + 0.04, hd = d / 2 + 0.04;
  return [[0, 0], [-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].every(([dx = 0, dz = 0]) =>
    inFootprint([x + dx, z + dz], rings));
}

function putBox(m: CitySolids, rings: Rings, x: number, y: number, z: number, w: number, h: number, d: number, mat: Material): void {
  if (fitsBox(rings, x, z, w, d)) m.box(x, y, z, w, h, d, mat);
}

/** Detects Pantheon rotunda centre & axis sign (+1 if rotunda is at +x, -1 if at -x) from its keyhole footprint. */
function pantheonPlanGeometry(ring: readonly Point2[]): { rotX: number; rotZ: number; rotSign: 1 | -1; frontX: number } {
  let minX = Infinity, maxX = -Infinity, sumZ = 0;
  for (const [x, z] of ring) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    sumZ += z;
  }
  const spanNear = (tx: number): number => {
    let lo = Infinity, hi = -Infinity;
    for (const [x, z] of ring) {
      if (Math.abs(x - tx) < m2u(14)) { if (z < lo) lo = z; if (z > hi) hi = z; }
    }
    return hi - lo;
  };
  const rotSign: 1 | -1 = spanNear(maxX - m2u(14)) >= spanNear(minX + m2u(14)) ? 1 : -1;
  const outerR = m2u(27.6);
  const rotX = rotSign > 0 ? maxX - outerR : minX + outerR;
  const frontX = rotSign > 0 ? minX : maxX;
  return { rotX, rotZ: ring.length ? sumZ / ring.length : 0, rotSign, frontX };
}

function drawPantheonOpusSectile(
  m: CitySolids, rotX: number, rotZ: number, innerR: number,
  mats: { marble: Material; giallo: Material; porphyry: Material; granite: Material; trav: Material },
): void {
  // Circular pavonazzetto/white marble base slab filling the entire 43.3 m cella.
  m.oval(rotX, FLOOR + 0.004, rotZ, innerR + m2u(0.3), innerR + m2u(0.3), mats.marble, 32);
  // Authentic Hadrianic alternating square-and-roundel grid (mat-pantheon-opus-sectile.jpg, ~3.1 m pitch).
  const pitch = m2u(3.15), sq = m2u(2.5), inSq = m2u(1.72), roundR = m2u(0.95);
  const steps = Math.floor(innerR / pitch);
  for (let ix = -steps; ix <= steps; ix++) {
    for (let iz = -steps; iz <= steps; iz++) {
      const dx = ix * pitch, dz = iz * pitch;
      if (Math.hypot(dx, dz) + sq * 0.65 > innerR - m2u(0.45)) continue;
      const tx = rotX + dx, tz = rotZ + dz;
      const even = ((ix + iz) & 1) === 0;
      if (even) {
        // Giallo antico square containing a purple porphyry or grey granite circular roundel.
        m.ground(tx, tz, sq, sq, FLOOR + 0.01, mats.giallo);
        m.oval(tx, FLOOR + 0.016, tz, roundR, roundR, (ix & 1) === 0 ? mats.porphyry : mats.granite, 12);
      } else {
        // Red-purple porphyry border framing a bright pavonazzetto/giallo inner square.
        m.ground(tx, tz, sq, sq, FLOOR + 0.01, mats.porphyry);
        m.ground(tx, tz, inSq, inSq, FLOOR + 0.016, (iz & 1) === 0 ? mats.marble : mats.giallo);
      }
    }
  }
  // Subtle circular travertine perimeter border along the drum base.
  for (let i = 0; i < 32; i++) {
    const a0 = (i / 32) * Math.PI * 2, a1 = ((i + 1) / 32) * Math.PI * 2;
    const r0 = innerR - m2u(0.25), r1 = innerR + m2u(0.35);
    m.face([
      [rotX + Math.cos(a0) * r0, FLOOR + 0.012, rotZ + Math.sin(a0) * r0],
      [rotX + Math.cos(a1) * r0, FLOOR + 0.012, rotZ + Math.sin(a1) * r0],
      [rotX + Math.cos(a1) * r1, FLOOR + 0.012, rotZ + Math.sin(a1) * r1],
      [rotX + Math.cos(a0) * r1, FLOOR + 0.012, rotZ + Math.sin(a0) * r1],
    ], mats.trav);
  }
}

function drawPantheonCofferedCutaway(
  m: CitySolids, rotX: number, rotZ: number, innerR: number, apseAngle: number,
  mats: { stucco: Material; cofferDark: Material; marble: Material; gilt: Material },
): void {
  // Architectural rear-hemisphere cutaway dome (155 deg arc over the south main apse) with 4 concentric tiers of
  // recessed square coffers (lacunaria) rising cleanly to the open 8.9 m circular gilded-bronze oculus ring!
  const wallTop = FLOOR + m2u(8.2);
  const oculusR = m2u(4.45);
  const domeRise = m2u(13.2);
  const arcHalf = Math.PI * 0.44;
  const cols = 12, tiers = 4;
  // Horizontal marble entablature ring along the rear cutaway drum wall.
  for (let c = 0; c < cols; c++) {
    const a0 = apseAngle - arcHalf + (c / cols) * (arcHalf * 2);
    const a1 = apseAngle - arcHalf + ((c + 1) / cols) * (arcHalf * 2);
    const rIn = innerR - m2u(0.2), rOut = innerR + m2u(4.4);
    m.face([
      [rotX + Math.cos(a0) * rIn, wallTop, rotZ + Math.sin(a0) * rIn],
      [rotX + Math.cos(a1) * rIn, wallTop, rotZ + Math.sin(a1) * rIn],
      [rotX + Math.cos(a1) * rOut, wallTop, rotZ + Math.sin(a1) * rOut],
      [rotX + Math.cos(a0) * rOut, wallTop, rotZ + Math.sin(a0) * rOut],
    ], mats.marble);
  }
  // Four tiers of stepped recessed coffers curving smoothly inward toward the oculus compression ring.
  for (let t = 0; t < tiers; t++) {
    const f0 = t / tiers, f1 = (t + 1) / tiers;
    const th0 = f0 * (Math.PI * 0.38), th1 = f1 * (Math.PI * 0.38);
    const r0 = oculusR + (innerR - oculusR) * Math.cos(th0);
    const r1 = oculusR + (innerR - oculusR) * Math.cos(th1);
    const y0 = wallTop + domeRise * Math.sin(th0);
    const y1 = wallTop + domeRise * Math.sin(th1);
    const thick = m2u(1.4);
    for (let c = 0; c < cols; c++) {
      const a0 = apseAngle - arcHalf + (c / cols) * (arcHalf * 2);
      const a1 = apseAngle - arcHalf + ((c + 1) / cols) * (arcHalf * 2);
      const am0 = a0 + (a1 - a0) * 0.14, am1 = a1 - (a1 - a0) * 0.14;
      const ym0 = y0 + (y1 - y0) * 0.14, ym1 = y1 - (y1 - y0) * 0.14;
      const rm0 = r0 + (r1 - r0) * 0.14, rm1 = r1 - (r1 - r0) * 0.14;
      // Coffer rib band (inner face) + deep recessed shadowed lacunar panel + gilt rosette centre!
      m.face([
        [rotX + Math.cos(a0) * r0, y0, rotZ + Math.sin(a0) * r0],
        [rotX + Math.cos(a1) * r0, y0, rotZ + Math.sin(a1) * r0],
        [rotX + Math.cos(a1) * r1, y1, rotZ + Math.sin(a1) * r1],
        [rotX + Math.cos(a0) * r1, y1, rotZ + Math.sin(a0) * r1],
      ], mats.stucco, 0.94);
      const recess = m2u(0.45);
      m.face([
        [rotX + Math.cos(am0) * (rm0 + recess), ym0, rotZ + Math.sin(am0) * (rm0 + recess)],
        [rotX + Math.cos(am1) * (rm0 + recess), ym0, rotZ + Math.sin(am1) * (rm0 + recess)],
        [rotX + Math.cos(am1) * (rm1 + recess), ym1, rotZ + Math.sin(am1) * (rm1 + recess)],
        [rotX + Math.cos(am0) * (rm1 + recess), ym1, rotZ + Math.sin(am0) * (rm1 + recess)],
      ], mats.cofferDark, 0.72);
      // Outer dome shell cap above the coffered inner ribs.
      m.face([
        [rotX + Math.cos(a0) * (r0 + thick), y0 + m2u(0.35), rotZ + Math.sin(a0) * (r0 + thick)],
        [rotX + Math.cos(a0) * (r1 + thick), y1 + m2u(0.35), rotZ + Math.sin(a0) * (r1 + thick)],
        [rotX + Math.cos(a1) * (r1 + thick), y1 + m2u(0.35), rotZ + Math.sin(a1) * (r1 + thick)],
        [rotX + Math.cos(a1) * (r0 + thick), y0 + m2u(0.35), rotZ + Math.sin(a1) * (r0 + thick)],
      ], mats.stucco, 0.88);
      // Gilded bronze rosette boss at the centre of each coffer.
      const amid = (a0 + a1) * 0.5, rmid = (r0 + r1) * 0.5 + recess * 0.4, ymid = (y0 + y1) * 0.5;
      m.box(rotX + Math.cos(amid) * rmid, ymid, rotZ + Math.sin(amid) * rmid, m2u(0.42), m2u(0.28), m2u(0.42), mats.gilt);
    }
  }
  // Full 360-degree gilded-bronze circular oculus compression ring floating at the dome crown!
  const oculusY = wallTop + domeRise * Math.sin(Math.PI * 0.38);
  const ocSides = 24, rOuter = oculusR + m2u(1.45), ocH = m2u(0.95);
  for (let i = 0; i < ocSides; i++) {
    const a0 = (i / ocSides) * Math.PI * 2, a1 = ((i + 1) / ocSides) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    const p = (r: number, c: number, s: number, y: number): [number, number, number] => [rotX + c * r, y, rotZ + s * r];
    m.face([p(oculusR, c0, s0, oculusY + ocH), p(oculusR, c1, s1, oculusY + ocH), p(rOuter, c1, s1, oculusY + ocH), p(rOuter, c0, s0, oculusY + ocH)], mats.gilt);
    m.face([p(oculusR, c0, s0, oculusY), p(oculusR, c0, s0, oculusY + ocH), p(oculusR, c1, s1, oculusY + ocH), p(oculusR, c1, s1, oculusY)], mats.gilt, 0.9);
    m.face([p(rOuter, c0, s0, oculusY), p(rOuter, c1, s1, oculusY), p(rOuter, c1, s1, oculusY + ocH), p(rOuter, c0, s0, oculusY + ocH)], mats.stucco, 0.85);
  }
}

/** Pantheon rotunda cutaway: real circular alternating square-and-roundel marble opus sectile floor, 7 radial niches
 *  with Corinthian columns in antis, 8 projecting pedimented aediculae with planetary cult statues, rear cutaway
 *  coffered dome with open circular gilded oculus, and north granite pronaos. Zero pews, zero modern desks. */
export function pantheonFixtures(frame: PlaceFrame): FloorFixtures[] {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const ring = frame.rings[0] ?? [];
  const { rotX, rotZ, rotSign, frontX } = pantheonPlanGeometry(ring);
  const m = citySolids();
  const marble = ancientPaint("whiteMarble", L.marble), stucco = ancientPaint("plaster", S.stucco);
  const cofferDark = ancientPaint("plaster", "#b6a68c"), trav = ancientPaint("limestone", L.stone);
  const giallo = ancientPaint("colouredMarble", S.gialloAntico), porphyry = ancientPaint("colouredMarble", S.porphyry);
  const greyGr = ancientPaint("limestone", S.greyGranite), pinkGr = ancientPaint("limestone", S.pinkGranite);
  const gilt = ancientPaint("bronze", S.giltBronze), bronze = ancientPaint("bronze", S.bronze);
  const innerR = m2u(21.4), outerR = m2u(26.6), apseAngle = rotSign > 0 ? 0 : Math.PI, entryAngle = rotSign > 0 ? Math.PI : 0;

  // 1. Circular Hadrianic alternating square-and-roundel opus sectile floor.
  drawPantheonOpusSectile(m, rotX, rotZ, innerR, { marble, giallo, porphyry, granite: greyGr, trav });

  // 2. Thick circular drum piers separating the 8 axial/diagonal bays (tapered low in front, full order at rear!).
  for (let k = 0; k < 8; k++) {
    const pierA = entryAngle + (k + 0.5) * (Math.PI / 4);
    const rearFactor = Math.max(0, Math.cos(pierA - apseAngle));
    const pierH = m2u(2.4 + rearFactor * 5.8);
    const px = rotX + Math.cos(pierA) * (innerR + m2u(2.7));
    const pz = rotZ + Math.sin(pierA) * (innerR + m2u(2.7));
    m.box(px, FLOOR, pz, m2u(4.8), pierH, m2u(7.4), stucco, pierA);
    m.box(px, FLOOR + pierH, pz, m2u(5.1), m2u(0.35), m2u(7.7), marble, pierA);

    // 8 projecting pedimented marble aediculae against the inner face of every pier (alternating triangular/segmental).
    const aedR = innerR - m2u(0.85);
    const ax = rotX + Math.cos(pierA) * aedR, az = rotZ + Math.sin(pierA) * aedR;
    const faceInYaw = pierA + Math.PI;
    // Marble altar base + twin porphyry/giallo colonnettes + pediment cap + cult statue!
    m.box(ax, FLOOR, az, m2u(1.4), m2u(1.1), m2u(2.8), marble, faceInYaw);
    for (const side of [-1, 1] as const) {
      const tx = -Math.sin(pierA) * side * m2u(1.05), tz = Math.cos(pierA) * side * m2u(1.05);
      m.box(ax + tx, FLOOR + m2u(1.1), az + tz, m2u(0.34), m2u(2.7), m2u(0.34), k % 2 === 0 ? porphyry : giallo, faceInYaw);
    }
    const pedY = FLOOR + m2u(3.8);
    m.box(ax, pedY, az, m2u(1.55), m2u(0.36), m2u(3.05), marble, faceInYaw);
    m.box(ax, pedY + m2u(0.36), az, m2u(1.2), m2u(k % 2 === 0 ? 0.52 : 0.34), m2u(k % 2 === 0 ? 1.8 : 2.5), k % 2 === 0 ? marble : giallo, faceInYaw);
    standingStatue(m, {
      at: [ax, az], y: FLOOR + m2u(1.1), yaw: faceInYaw, heightM: 2.3,
      pose: k % 2 === 0 ? "draped" : "orator", attribute: k % 2 === 0 ? "patera" : "scroll",
      body: marble, accent: gilt, pedestalH: 0.25, pedestalStone: giallo,
    });
  }

  // 3. Seven radial niches (1 main south apse + 6 exedrae screened by pairs of Corinthian columns in antis) + cult statues!
  const nicheGods = [
    { k: 4, pose: "enthroned" as const, attr: "sceptre" as const, head: "none" as const, col: porphyry, name: "Apse of Jupiter" },
    { k: 2, pose: "armed" as const, attr: "spear-shield" as const, head: "helmet" as const, col: giallo, name: "Exedra of Mars" },
    { k: 6, pose: "draped" as const, attr: "patera" as const, head: "diadem" as const, col: giallo, name: "Exedra of Venus" },
    { k: 1, pose: "orator" as const, attr: "scroll" as const, head: "none" as const, col: marble, name: "Exedra of Apollo" },
    { k: 3, pose: "draped" as const, attr: "sceptre" as const, head: "none" as const, col: marble, name: "Exedra of Saturn" },
    { k: 5, pose: "armed" as const, attr: "spear" as const, head: "helmet" as const, col: marble, name: "Exedra of Divus Julius" },
    { k: 7, pose: "draped" as const, attr: "patera" as const, head: "diadem" as const, col: marble, name: "Exedra of Diana" },
  ] as const;
  for (const g of nicheGods) {
    const ang = entryAngle + g.k * (Math.PI / 4);
    const rearFactor = Math.max(0, Math.cos(ang - apseAngle));
    const backH = m2u(2.6 + rearFactor * 5.6);
    const faceIn = ang + Math.PI;
    // Recessed niche back wall + marble niche floor paving.
    const bx = rotX + Math.cos(ang) * (outerR - m2u(0.7)), bz = rotZ + Math.sin(ang) * (outerR - m2u(0.7));
    m.box(bx, FLOOR, bz, m2u(1.4), backH, m2u(8.2), stucco, ang);
    const fx = rotX + Math.cos(ang) * (innerR + m2u(2.0)), fz = rotZ + Math.sin(ang) * (innerR + m2u(2.0));
    m.box(fx, FLOOR, fz, m2u(4.4), m2u(0.18), m2u(7.6), g.k === 4 ? porphyry : giallo, ang);
    // Pair of tall Corinthian screen columns in antis at the mouth of each niche!
    for (const side of [-1, 1] as const) {
      const cx = rotX + Math.cos(ang) * (innerR + m2u(0.25)) - Math.sin(ang) * side * m2u(2.35);
      const cz = rotZ + Math.sin(ang) * (innerR + m2u(0.25)) + Math.cos(ang) * side * m2u(2.35);
      m.box(cx, FLOOR, cz, m2u(0.95), m2u(0.45), m2u(0.95), marble, ang);
      m.box(cx, FLOOR + m2u(0.45), cz, m2u(0.72), m2u(4.6), m2u(0.72), g.col, ang);
      m.box(cx, FLOOR + m2u(5.05), cz, m2u(0.96), m2u(0.48), m2u(0.96), marble, ang);
    }
    const sx = rotX + Math.cos(ang) * (innerR + m2u(2.4)), sz = rotZ + Math.sin(ang) * (innerR + m2u(2.4));
    if (g.pose === "enthroned") {
      enthronedStatue(m, {
        at: [sx, sz], y: FLOOR + m2u(0.18), yaw: faceIn, heightM: 4.6,
        body: marble, drapery: gilt, throne: porphyry, accent: gilt, pedestalH: 1.2, pedestalStone: marble,
      });
    } else {
      standingStatue(m, {
        at: [sx, sz], y: FLOOR + m2u(0.18), yaw: faceIn, heightM: 3.4,
        pose: g.pose, attribute: g.attr, headgear: g.head, body: marble, accent: gilt, pedestalH: 1.0, pedestalStone: giallo,
      });
    }
  }

  // 4. Central sacrificial marble altar & four glowing bronze tripod braziers around the oculus floor spot.
  m.box(rotX, FLOOR, rotZ, m2u(2.1), m2u(1.25), m2u(2.1), marble);
  m.box(rotX, FLOOR + m2u(1.25), rotZ, m2u(2.4), m2u(0.22), m2u(2.4), giallo);
  for (let i = 0; i < 4; i++) {
    const ba = entryAngle + (i + 0.5) * (Math.PI / 2);
    const bx = rotX + Math.cos(ba) * m2u(6.4), bz = rotZ + Math.sin(ba) * m2u(6.4);
    m.box(bx, FLOOR, bz, m2u(0.62), m2u(1.35), m2u(0.62), bronze);
    m.box(bx, FLOOR + m2u(1.35), bz, m2u(0.48), m2u(0.32), m2u(0.48), illuminated("#ffba5a"));
  }

  // 5. Rear half-cutaway coffered concrete dome & open circular gilded-bronze oculus!
  drawPantheonCofferedCutaway(m, rotX, rotZ, innerR, apseAngle, { stucco, cofferDark, marble, gilt });

  // 6. Projecting north octastyle pronaos: travertine floor, 8 grey + 8 pink granite column shafts & bronze double doors!
  const pronDir = -rotSign;
  const doorX = rotX + pronDir * m2u(26.2);
  const porchMidX = (doorX + frontX) * 0.5;
  const porchLen = Math.abs(frontX - doorX);
  if (porchLen > m2u(6)) {
    m.ground(porchMidX, rotZ, porchLen, m2u(32.0), FLOOR + 0.008, trav);
    // Cast-bronze monumental double doors flanking the entrance vestibule.
    for (const side of [-1, 1] as const) {
      m.box(doorX, FLOOR, rotZ + side * m2u(3.2), m2u(0.75), m2u(4.2), m2u(2.2), bronze);
      // Flanking apsed pronaos niches with Augustus & Agrippa!
      standingStatue(m, {
        at: [doorX + pronDir * m2u(1.8), rotZ + side * m2u(11.0)], y: FLOOR, yaw: entryAngle, heightM: 3.1,
        pose: side < 0 ? "armed" : "orator", attribute: side < 0 ? "spear" : "scroll",
        body: gilt, drapery: marble, accent: gilt, pedestalH: 1.0, pedestalStone: marble,
      });
    }
    // 8 front grey Egyptian granite columns + 8 inner pink granite columns (cut cleanly at 3.8 m height).
    const colFrontX = frontX - pronDir * m2u(1.6);
    for (let i = 0; i < 8; i++) {
      const cz = rotZ + (-14.5 + (29.0 * i) / 7) / M;
      m.box(colFrontX, FLOOR, cz, m2u(1.4), m2u(0.45), m2u(1.4), marble);
      m.box(colFrontX, FLOOR + m2u(0.45), cz, m2u(1.1), m2u(3.6), m2u(1.1), greyGr);
    }
    for (const frac of [0.35, 0.68]) {
      const rx = doorX + (colFrontX - doorX) * frac;
      for (const zOff of [-14.5, -5.8, 5.8, 14.5]) {
        m.box(rx, FLOOR, rotZ + m2u(zOff), m2u(1.35), m2u(0.42), m2u(1.35), marble);
        m.box(rx, FLOOR + m2u(0.42), rotZ + m2u(zOff), m2u(1.04), m2u(3.4), m2u(1.04), pinkGr);
      }
    }
  }

  return [{
    faces: m.faces,
    labels: [
      { name: "Opus Sectile Rotunda & Oculus", at: [rotX, 1.2, rotZ] },
      { name: "Main Apse of Jupiter", at: [rotX + Math.cos(apseAngle) * m2u(18), 2.2, rotZ] },
      { name: "Octastyle Granite Pronaos", at: [porchMidX, 1.2, rotZ] },
    ],
  }];
}

/** Imperial Campus Martius Baths cutaway (Thermae Agrippae & Alexandrinae): frigidarium, tepidarium & caldarium via ancient-baths.ts. */
export function campusThermaeFixtures(frame: PlaceFrame): FloorFixtures[] {
  const L = ROME_BRICK_LOOK;
  const [z0, z1] = frame.layout.hall, [x0, x1] = frame.layout.hallRun;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const spanX = Math.max(4, x1 - x0 - 1.2), spanZ = Math.max(3, z1 - z0 - 0.8);
  const m = citySolids();
  const cellW = Math.min(7.5, (spanX / 3) * M), cellL = Math.min(8.5, spanZ * M);
  const kinds = ["frigidarium", "tepidarium", "caldarium"] as const;
  for (let i = 0; i < kinds.length; i++) {
    const rx = cx + (i - 1) * (spanX * 0.31);
    if (fitsBox(frame.rings, rx, cz, cellW / M * 0.8, cellL / M * 0.8)) {
      bathRoom(m, { kind: kinds[i]!, centre: [rx, cz], width: cellW, length: cellL, yaw: 0 }, FLOOR, L);
    }
  }
  return [{
    faces: m.faces,
    labels: [
      { name: "Frigidarium Pool", at: [cx - spanX * 0.31, 1.2, cz] },
      { name: "Tepidarium Brazier", at: [cx, 1.2, cz] },
      { name: "Caldarium Labrum", at: [cx + spanX * 0.31, 1.2, cz] },
    ],
  }];
}

/** Saepta Julia luxury bazaar cutaway: marble stalls, bookseller scroll racks, argentarii desks & marble statues. */
export function saeptaBazaarFixtures(frame: PlaceFrame): FloorFixtures[] {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const [z0, z1] = frame.layout.hall, [x0, x1] = frame.layout.hallRun;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const m = citySolids();
  const marble = ancientPaint("whiteMarble", L.marble);
  const wood = ancientPaint("timber", L.timber);
  const gilt = ancientPaint("bronze", S.giltBronze);
  const bronze = ancientPaint("bronze", S.bronze);
  const count = Math.max(3, Math.min(8, Math.round((x1 - x0) / 3.4)));
  for (let i = 0; i < count; i++) {
    const sx = x0 + 1.2 + ((x1 - x0 - 2.4) * i) / Math.max(1, count - 1);
    for (const side of [-1, 1] as const) {
      const sz = cz + side * Math.min(2.2, (z1 - z0) * 0.34);
      putBox(m, frame.rings, sx, FLOOR, sz, 1.3, 0.44, 0.56, i % 2 === 0 ? marble : wood);
      putBox(m, frame.rings, sx, FLOOR + 0.44, sz, 0.35, 0.22, 0.3, i % 3 === 0 ? gilt : bronze);
    }
  }
  if (fitsBox(frame.rings, cx, cz, 1.0, 1.0)) {
    standingStatue(m, {
      at: [cx, cz], y: FLOOR, yaw: 0, heightM: 2.3, pose: "draped", attribute: "scroll", body: marble, pedestalH: 0.9,
    });
  }
  return [{
    faces: m.faces,
    labels: [
      { name: "Argentarii Luxury Stalls", at: [cx, 1.0, cz - 1.2] },
      { name: "Porticus Argonautarum", at: [cx, 1.0, cz + 1.2] },
    ],
  }];
}

/** Multi-storey Campus Martius insula cutaway (ground taberna, piano nobile triclinium, upper cenacula flats). */
export const campusInsulaFixtures = (storeys: number) => (frame: PlaceFrame): FloorFixtures[] =>
  insulaInteriorFixtures(frame, ROME_BRICK_LOOK, storeys);

/** Campus Martius workshop/depot/stables cutaway (Fullonica, Tor di Nona Marble Yards, Horrea, Faction Stables). */
export const campusWorkshopFixtures = (kind: WorkshopKind) => (frame: PlaceFrame): FloorFixtures[] =>
  workshopInteriorFixtures(frame, ROME_BRICK_LOOK, kind);

/** Vaulted imperial hall cutaway (Basilica of Neptune, Athenaeum of Hadrian). */
export const campusBasilicaFixtures = (frame: PlaceFrame): FloorFixtures[] =>
  basilicaHallFixtures(frame, ROME_MARBLE_LOOK);
