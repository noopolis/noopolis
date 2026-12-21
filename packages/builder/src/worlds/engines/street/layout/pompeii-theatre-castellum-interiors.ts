// AD 79 cutaway interiors for Pompeii's Large Theatre (VIII.7.20), Odeon / Theatrum Tectum (VIII.7.17),
// and Castellum Aquae (VI.16). Theatre cutaways match the exact slice 4 exterior stage-edge frames
// without modifying drawLargeTheatre or drawOdeon.
import {
  citySolids, illuminated, inFootprint,
  type CitySolids, type FloorFixtures, type PlaceFrame, type Point2, type Point3,
} from "../../../shared/layout/index.ts";
import { withBuildingFinishes } from "./ancient-finishes.ts";
import { edgesOf } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { THEATRE_ORG_U, THEATRE_ORG_V, theatreFrame } from "./pompeii-theatre-frame.ts";
import { drawTheatreBowl } from "./pompeii-theatre-ad79.ts";
import { THEATRE_MAT as TM } from "./pompeii-theatre-materials.ts";
import { placeNotes, theatreNotes } from "./pompeii-theatre-notes.ts";
import { createWorkBridge, type WorkBridge } from "./pompeii-work-leisure-kit.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";

const coccio = "#b68570", wood = "#7b4c2d", timber = "#623b23";
const bronze = "#ae722f", lead = "#6f6860", lampGlow = illuminated("#ffbd61");

interface StageFrame {
  readonly u: Point2;
  readonly inN: Point2;
  readonly yaw: number;
  readonly len: number;
  readonly at: (su: number, sv: number) => Point2;
}

function longestEdgeFrame(outer: readonly Point2[]): StageFrame {
  const edges = edgesOf(outer);
  const se = edges.reduce((best, e) => (e.length > best.length ? e : best), edges[0]!);
  const u = se.u, inN: Point2 = [-se.n[0], -se.n[1]];
  const mid: Point2 = [(se.a[0] + se.b[0]) * 0.5, (se.a[1] + se.b[1]) * 0.5];
  return {
    u,
    inN,
    yaw: Math.atan2(u[1], u[0]),
    len: se.length,
    at: (su, sv) => [mid[0] + u[0] * su + inN[0] * sv, mid[1] + u[1] * su + inN[1] * sv],
  };
}

function rayMaxInRing(sf: StageFrame, outer: readonly Point2[], orgU: number, orgV: number, ang: number, maxHi: number): number {
  const du = Math.cos(ang), dv = Math.sin(ang);
  let lo = 0, hi = maxHi;
  for (let k = 0; k < 12; k++) {
    const r = (lo + hi) * 0.5;
    if (inFootprint(sf.at(orgU + du * r, orgV + dv * r), [outer])) lo = r;
    else hi = r;
  }
  return Math.max(2.0, lo - 0.14);
}

function drawRadialCavea(
  w: WorkBridge,
  m: CitySolids,
  sf: StageFrame,
  orgU: number,
  orgV: number,
  rMax: number,
  maxH_M: number,
  segs: number,
  tiers: readonly (readonly [number, number, string])[],
  stairIndices: readonly number[],
): void {
  const ptM = (su: number, yM: number, sv: number): Point3 => w.pt(sf.at(su, sv), yM);
  for (let i = 0; i < segs; i++) {
    const a0 = (i * Math.PI) / segs, a1 = ((i + 1) * Math.PI) / segs;
    const u0 = Math.cos(a0), v0 = Math.sin(a0), u1 = Math.cos(a1), v1 = Math.sin(a1);
    // Outer semicircular drum wall.
    m.face([
      ptM(orgU + u0 * rMax, 0, orgV + v0 * rMax),
      ptM(orgU + u1 * rMax, 0, orgV + v1 * rMax),
      ptM(orgU + u1 * rMax, maxH_M, orgV + v1 * rMax),
      ptM(orgU + u0 * rMax, maxH_M, orgV + v0 * rMax),
    ], C.tuff, 0.85 + 0.1 * Math.cos(a0));
    // Stepped seating wedges (ima, media, summa cavea) and praecinctiones walkways.
    for (let t = 0; t + 1 < tiers.length; t++) {
      const [r0, hFrac0, col] = tiers[t]!, [r1, hFrac1] = tiers[t + 1]!;
      const h0 = maxH_M * hFrac0, h1 = maxH_M * hFrac1;
      m.face([
        ptM(orgU + u0 * rMax * r0, h0, orgV + v0 * rMax * r0),
        ptM(orgU + u1 * rMax * r0, h0, orgV + v1 * rMax * r0),
        ptM(orgU + u1 * rMax * r1, h1, orgV + v1 * rMax * r1),
        ptM(orgU + u0 * rMax * r1, h1, orgV + v0 * rMax * r1),
      ], col, 0.94 - t * 0.03);
      // Low marble seat riser step at the inner edge of each tier band.
      if (t + 2 < tiers.length) {
        m.face([
          ptM(orgU + u0 * rMax * r1, h1, orgV + v0 * rMax * r1),
          ptM(orgU + u1 * rMax * r1, h1, orgV + v1 * rMax * r1),
          ptM(orgU + u1 * rMax * r1, Math.max(0.2, h1 - 0.35), orgV + v1 * rMax * r1),
          ptM(orgU + u0 * rMax * r1, Math.max(0.2, h1 - 0.35), orgV + v0 * rMax * r1),
        ], C.marbleShade, 0.82);
      }
    }
  }
  // [excavated] Radial scalaria stairs dividing the cavea into cunei seating wedges.
  for (const idx of stairIndices) {
    const a = (idx * Math.PI) / segs;
    const ca = Math.cos(a), sa = Math.sin(a), steps = 8;
    for (let s = 0; s < steps; s++) {
      const frac = 0.38 + (s / steps) * 0.58;
      const [sx, sz] = sf.at(orgU + ca * rMax * frac, orgV + sa * rMax * frac);
      w.box(m, sx, sz, 0.95, 0.25, 0.72, sf.yaw + a, C.travertine, 0.45 + (s / steps) * (maxH_M - 0.7));
    }
  }
}

/** AD 79 cutaway interior for Pompeii's Large Theatre (VIII.7.20): the same bowl, passages and drum as the exterior. */
export function largeTheatreCutaway(map: CityMap, b: MapBuilding): (frame: PlaceFrame) => FloorFixtures[] {
  const outer = b.rings[0] ?? [];
  const sf = longestEdgeFrame(outer), fr = theatreFrame(outer);
  const orgU = THEATRE_ORG_U, orgV = THEATRE_ORG_V, rMax = fr.rMax;

  return (frame) => {
    const w = createWorkBridge(frame, map, b);
    const m = citySolids();
    m.tag("large-theatre/interior");
    withBuildingFinishes(m, map.city, b, () => {
      w.pave(m, outer, TM.limestone, 0.02, 0.94);

      // [excavated] ima / media / summa cavea with praecinctio, 6 stairs and 6 vomitoria, the crypta, both parodoi with
      // their tribunalia, the drum and the mast sockets: one kit, shared with the exterior (pompeii-theatre-kit).
      drawTheatreBowl({ m, fr, P: (su, sv, y) => w.pt(fr.at(su, sv), y * M) });

      // [excavated] Raised wooden pulpitum stage + brick hyposcaenium wall with alternating niches.
      const stageLenM = sf.len * 0.88 * M;
      const [sx, sz] = sf.at(0, 3.35);
      w.box(m, sx, sz, stageLenM, 1.35, 4.8, sf.yaw, TM.timber);
      const [hx, hz] = sf.at(0, 4.45);
      w.box(m, hx, hz, stageLenM, 1.25, 0.45, sf.yaw, TM.brick);
      for (let n = -3; n <= 3; n++) {
        const [nx, nz] = sf.at(n * 1.55, 4.6);
        w.box(m, nx, nz, 1.05, 0.95, 0.32, sf.yaw, TM.brickDark, 0.12);
      }

      // [excavated] Articulated brick & marble scaenae frons (valva regia apse + flanking hospitalia + Corinthian columns).
      const [fx, fz] = sf.at(0, 1.85);
      w.box(m, fx, fz, stageLenM, 5.2, 1.15, sf.yaw, TM.brick);
      // Central semicircular valva regia exedra + 2 flanking hospitalia doorways.
      const [vrx, vrz] = sf.at(0, 2.25);
      w.box(m, vrx, vrz, 3.2, 3.8, 0.65, sf.yaw, TM.timberDark);
      for (const side of [-1, 1] as const) {
        const [dx, dz] = sf.at(side * 3.8, 2.25);
        w.box(m, dx, dz, 2.1, 3.2, 0.55, sf.yaw, TM.timberDark);
        // Projecting Corinthian aedicula columns flanking the doors.
        for (const off of [1.45, 4.95]) {
          const [cx, cz] = sf.at(side * off, 2.48);
          w.col(m, cx, cz, 0.24, 4.4, "corinthian", TM.marble, TM.marbleShade, 1.35);
        }
      }

      // Warm bronze stage footlights along the pulpitum front edge for night performances.
      for (const off of [-4.2, -1.4, 1.4, 4.2]) {
        const [lx, lz] = sf.at(off, 4.1);
        w.lathe(m, lx, lz, [[0.14, 1.35], [0.16, 1.62]], 8, TM.bronze);
        w.oval(m, lx, lz, 0.11, 0.11, lampGlow, 1.65, 8);
      }

      // [reconstructed] Rear postscaenium actors' service corridor with thick rear perimeter wall and prop chests.
      w.pave(m, [sf.at(-sf.len * 0.44, 0.15), sf.at(sf.len * 0.44, 0.15), sf.at(sf.len * 0.44, 1.35), sf.at(-sf.len * 0.44, 1.35)], TM.cocciopesto, 0.05);
      w.wallRun(m, sf.at(-sf.len * 0.44, 0.15), sf.at(sf.len * 0.44, 0.15), 3.6, 0.72, TM.incertum);
      for (const off of [-3.2, 0, 3.2]) {
        const [bx, bz] = sf.at(off, 0.68);
        w.box(m, bx, bz, 1.65, 0.72, 0.78, sf.yaw, TM.timberDark);
      }
    });

    const lbl = (name: string, su: number, sv: number, yM = 2.4) => ({ name, at: w.pt(sf.at(su, sv), yM) });
    const notes = theatreNotes(), noteSpots = placeNotes(map, b, sf.at, notes.length);
    return [{
      faces: m.faces,
      labels: [
        lbl("Orchestra", orgU, orgV, 1.4),
        lbl("Ima & Media Cavea", orgU, orgV + rMax * 0.6, 7.6),
        lbl("Summa Cavea", orgU, orgV + rMax * 0.87, 14.6),
        lbl("Crypta (covered corridor, 6 vomitoria)", orgU, orgV + rMax * 0.84, 9.4),
        lbl("Cavea counts: 4 ima ledges, 20 media rows, 4 summa rows (attested)", orgU, orgV + rMax * 0.5, 5.6),
        lbl("Parodos (vaulted entry to orchestra)", orgU - rMax * 0.6, orgV - 0.7, 1.6),
        lbl("Parodos (vaulted entry to orchestra)", orgU + rMax * 0.6, orgV - 0.7, 1.6),
        lbl("Mast sockets (attested) / awning (reconstructed)", orgU, orgV + rMax * 0.9, 16.4),
        lbl("Pulpitum Stage", 0, 3.35, 2.4),
        lbl("Scaenae Frons", 0, 1.85, 4.6),
        lbl("Tribunalia", orgU + rMax * 0.44, orgV - 0.7, 4.6),
        lbl("Postscaenium", 0, 0.65, 1.8),
        ...notes.map((note, i) => lbl(note, noteSpots[i]!.su, noteSpots[i]!.sv, noteSpots[i]!.y)),
      ],
    }];
  };
}

/** AD 79 cutaway interior for the Odeon / Theatrum Tectum (VIII.7.17), aligned to its SE stage wall. */
export function odeonCutaway(map: CityMap, b: MapBuilding): (frame: PlaceFrame) => FloorFixtures[] {
  const outer = b.rings[0] ?? [];
  const sf = longestEdgeFrame(outer);
  const orgU = 0, orgV = 4.6, segs = 14;
  let rMax = 6.2;
  for (let i = 0; i <= segs; i++) rMax = Math.min(rMax, rayMaxInRing(sf, outer, orgU, orgV, (i * Math.PI) / segs, 10));

  return (frame) => {
    const w = createWorkBridge(frame, map, b);
    const m = citySolids();
    m.tag("odeon/interior");
    w.pave(m, outer, C.travertine, 0.02, 0.94);

    // [excavated] Perimeter walls of the roofed square theatre capped cleanly at cutaway height (roof lifted).
    for (let i = 0; i < outer.length; i++) {
      w.wallRun(m, outer[i]!, outer[(i + 1) % outer.length]!, 5.8, 0.72, C.plaster);
    }

    // [excavated] Semicircular tuff and marble cavea inscribed inside the square roofed hall with 5 radial scalaria.
    const maxH_M = 5.4;
    const tiers: readonly (readonly [number, number, string])[] = [
      [1.0, 1.0, C.tuff],
      [0.82, 0.76, C.travertine],
      [0.64, 0.50, C.marble],
      [0.48, 0.26, C.marbleShade],
      [0.36, 0.08, C.marble],
    ];
    drawRadialCavea(w, m, sf, orgU, orgV, rMax, maxH_M, segs, tiers, [3, 5, 7, 9, 11]);

    // [excavated] Opus sectile marble orchestra with bronze donor inscription strip across the chord (M. Oculatius Verus).
    const [ox, oz] = sf.at(orgU, orgV);
    w.oval(m, ox, oz, rMax * 0.36 * M, rMax * 0.32 * M, C.marble, 0.08, 16);
    w.oval(m, ox, oz, rMax * 0.24 * M, rMax * 0.20 * M, C.pompeianRed, 0.11, 14);
    const [ix, iz] = sf.at(orgU, orgV - 0.55);
    w.box(m, ix, iz, rMax * 0.62 * M, 0.06, 0.36, sf.yaw, bronze, 0.12);

    // [excavated] Carved tuff kneeling telamones framing the cavea parapet + elevated flanking tribunalia boxes.
    for (const side of [-1, 1] as const) {
      const [kx, kz] = sf.at(orgU + side * (rMax * 0.42), orgV - 0.15);
      w.box(m, kx, kz, 0.95, 1.55, 0.95, sf.yaw, C.tuff);
      w.box(m, kx, kz, 1.05, 0.32, 1.05, sf.yaw, C.travertine, 1.55);
      const [tx, tz] = sf.at(orgU + side * (rMax * 0.62), orgV - 1.15);
      w.box(m, tx, tz, 3.2, 2.0, 2.8, sf.yaw, C.travertine);
      w.box(m, tx, tz, 1.1, 0.52, 0.65, sf.yaw, C.marble, 2.0);
    }

    // [excavated] Raised wooden pulpitum stage + five-door marble-veneered scaenae frons + postscaenium corridor.
    const stageLenM = sf.len * 0.84 * M;
    const [sx, sz] = sf.at(0, 2.55);
    w.box(m, sx, sz, stageLenM, 1.15, 3.4, sf.yaw, wood);
    const [fx, fz] = sf.at(0, 1.45);
    w.box(m, fx, fz, stageLenM, 4.4, 0.85, sf.yaw, C.marble);
    for (const off of [-3.1, -1.55, 0, 1.55, 3.1]) {
      const [dx, dz] = sf.at(off, 1.72);
      w.box(m, dx, dz, off === 0 ? 1.85 : 1.15, off === 0 ? 3.1 : 2.5, 0.45, sf.yaw, C.shade);
    }
    const [px, pz] = sf.at(0, 0.62);
    w.box(m, px, pz, 1.8, 0.68, 0.72, sf.yaw, timber);
    // Warm bronze stage lamps along the Odeon pulpitum for evening recitals.
    for (const off of [-2.4, 0, 2.4]) {
      const [lx, lz] = sf.at(off, 3.15);
      w.lathe(m, lx, lz, [[0.12, 1.15], [0.14, 1.42]], 8, bronze);
      w.oval(m, lx, lz, 0.1, 0.1, lampGlow, 1.45, 8);
    }

    const lbl = (name: string, su: number, sv: number, yM = 2.1) => ({ name, at: w.pt(sf.at(su, sv), yM) });
    return [{
      faces: m.faces,
      labels: [
        lbl("Roofed Cavea (Theatrum Tectum)", orgU, orgV + rMax * 0.62, 4.2),
        lbl("Opus Sectile Orchestra", orgU, orgV, 1.4),
        lbl("Tribunalia & Telamones", orgU + rMax * 0.52, orgV - 0.85, 2.8),
        lbl("Pulpitum & Scaenae Frons", 0, 2.25, 2.8),
        lbl("Postscaenium", 0, 0.62, 1.6),
      ],
    }];
  };
}

/**
 * AD 79 cutaway interior for Pompeii's Castellum Aquae (VI.16).
 * Source: Mau 1899 has no text on the Castellum. The three-way split (one pipe for fountains, one for baths, one for
 * private houses, from a tank in three compartments) is the distribution tank described in Vitruvius, De Architectura
 * VIII.6.1-2 (Morgan 1914 translation, public domain, Gutenberg 20239). The circular basin, the baffle walls, the
 * bronze screen, the sluice gates and the lead mains are RECONSTRUCTED and are labelled so.
 */
export function castellumAquaeCutaway(map: CityMap, b: MapBuilding): (frame: PlaceFrame) => FloorFixtures[] {
  const outer = b.rings[0] ?? [];
  const edges = edgesOf(outer);
  const south = edges.reduce((best, e) => (e.n[1] > best.n[1] ? e : best), edges[0]!);
  // u runs along the southern triple-arch facade; inN points north into the chamber toward the Aqua Augusta inlet.
  const u = south.u, inN: Point2 = [-south.n[0], -south.n[1]];
  const yaw = Math.atan2(u[1], u[0]);
  const mid: Point2 = [(south.a[0] + south.b[0]) * 0.5, (south.a[1] + south.b[1]) * 0.5];
  const atS = (su: number, sv: number): Point2 => [mid[0] + u[0] * su + inN[0] * sv, mid[1] + u[1] * su + inN[1] * sv];

  return (frame) => {
    const w = createWorkBridge(frame, map, b);
    const m = citySolids();
    m.tag("castellum-aquae/interior");
    w.pave(m, outer, C.travertine, 0.02, 0.95);

    // [excavated] Brick perimeter walls capped low (1.55 m, south outflow sill 0.75 m) so all 3 outflow channels remain visible.
    for (let i = 0; i < outer.length; i++) {
      const a = outer[i]!, c = outer[(i + 1) % outer.length]!;
      const isSouth = Math.hypot((a[0] + c[0]) * 0.5 - mid[0], (a[1] + c[1]) * 0.5 - mid[1]) < 0.8;
      w.wallRun(m, a, c, isSouth ? 0.75 : 1.55, 0.52, C.brick);
    }

    // [reconstructed] Circular pink cocciopesto basin (~4.4 m diameter) with aqueduct water.
    const basinCenter = atS(0, 1.62);
    w.lathe(m, basinCenter[0], basinCenter[1], [[2.15, 0], [2.15, 1.12], [1.82, 1.12], [1.82, 0.22]], 20, coccio);
    w.oval(m, basinCenter[0], basinCenter[1], 1.80, 1.80, C.water, 0.96, 20);

    // [reconstructed] North inlet channel with bronze debris screen (transenna) & lead weir.
    const [ix, iz] = atS(0, 2.45);
    w.box(m, ix, iz, 1.15, 1.28, 1.15, yaw, coccio);
    w.box(m, ix, iz, 0.72, 0.14, 1.12, yaw, C.water, 1.05);
    const [sx, sz] = atS(0, 2.1);
    w.box(m, sx, sz, 0.98, 0.95, 0.14, yaw, bronze, 0.45);

    // [Vitruvius VIII.6.1-2 three-way split; walls reconstructed] Two dividing walls forming THREE outflow channels.
    const [tkx, tkz] = atS(0, 0.62);
    w.box(m, tkx, tkz, 3.6, 0.42, 2.05, yaw, coccio, 0.02);
    for (const du of [-0.46, 0.46]) {
      const [wx, wz] = atS(du, 0.65);
      w.box(m, wx, wz, 0.26, 1.18, 2.15, yaw, lead, 0.15);
    }
    // [reconstructed] Three outflow channels + bronze sluice gates + lead mains exiting the south facade.
    for (const du of [-0.94, 0, 0.94]) {
      const [cx, cz] = atS(du, 0.62);
      w.box(m, cx, cz, 0.74, 0.14, 1.98, yaw, C.water, 0.88);
      const [gx, gz] = atS(du, 0.36);
      w.box(m, gx, gz, 0.78, 0.72, 0.14, yaw, bronze, 0.62);
      const [px, pz] = atS(du, 0.08);
      w.box(m, px, pz, 0.32, 0.32, 0.65, yaw, lead, 0.38);
    }
    // Warm oil-lamp lanterns flanking the inspection walkway for night legibility.
    for (const du of [-1.25, 1.25]) {
      const [lx, lz] = atS(du, 1.55);
      w.lathe(m, lx, lz, [[0.14, 0], [0.16, 1.25]], 8, bronze);
      w.oval(m, lx, lz, 0.12, 0.12, lampGlow, 1.28, 8);
    }

    const lbl = (name: string, at: Point2, yM = 1.8) => ({ name, at: w.pt(at, yM) });
    return [{
      faces: m.faces,
      labels: [
        lbl("Aqua Augusta Inlet (Reconstructed)", atS(0, 2.45), 2.0),
        lbl("Circular Basin (Reconstructed)", basinCenter, 1.8),
        lbl("Three Outflow Channels (Vitruvius VIII.6)", atS(0, 0.62), 1.8),
        lbl("Sluice Gates & Lead Mains (Reconstructed)", atS(0.94, 0.32), 1.6),
      ],
    }];
  };
}
