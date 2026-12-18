// Porta di Ercolano (AD 79 triple-arched monumental gate) and reusable Pompeian necropolis tomb shapes.
// Sources: P-LOD/PBMP (CC BY), OSM way/674281901 & way/674281902 (ODbL), Mau 1899 Ch. XXXII & Pt IV (PD).
import type { CitySolids } from "../../../shared/layout/index.ts";
import { ancientFrame } from "./ancient-frame.ts";
import { ancientColumn, ancientPedimentRoof, subRect } from "./ancient-orders.ts";
import { barrelVault } from "./ancient-vault.ts";
import { landmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import {
  ERCOLANO_TOMBS, GATE_COLORS as G, POMPEII_GATE_SPECS,
  gateFrame, gateGrade, withGateFinishes, type NecropolisTombSpec,
} from "./pompeii-gates-data.ts";
import type { Point2 } from "./street-path-types.ts";

/** Draws a single surveyed necropolis tomb (shape-only exterior) anchored deeply into sloped terrain. */
export function drawNecropolisTomb(m: CitySolids, map: CityMap, tomb: NecropolisTombSpec): void {
  const base = gateGrade(map, tomb.centre);
  const yaw = (tomb.yawDeg * Math.PI) / 180;
  const { at, box } = ancientFrame(m, tomb.centre, base, yaw);
  const w = tomb.widthM, d = tomb.depthM, h = tomb.heightM;

  if (tomb.shape === "cippus") {
    box(0, 0, -1.2, w, d, 1.48, G.travertine);
    box(0, 0, 0.28, w * 0.72, d * 0.72, 0.24, G.sarno);
    box(0, 0, 0.52, w * 0.5, d * 0.3, h - 0.65, G.marble);
    box(0, 0, h - 0.13, w * 0.56, d * 0.36, 0.13, G.travertine);
    return;
  }

  if (tomb.shape === "schola") {
    // Semicircular Pompeian bench tomb (Aulus Veius, Mamia, HGN03, Aesquillia Polla) opening toward +v.
    box(0, 0, -1.5, w, d, 1.82, G.travertine);
    box(0, 0, 0.32, w * 0.94, d * 0.92, 0.14, G.sarno);
    const r = Math.min(w * 0.42, d * 0.72);
    const vC = d * 0.32;
    const segs = 7;
    const segLen = (Math.PI * r) / segs + 0.12;
    for (let i = 0; i < segs; i++) {
      const a = Math.PI + ((i + 0.5) / segs) * Math.PI;
      const segYaw = yaw + a + Math.PI / 2;
      const [sx, sz] = at(Math.cos(a) * r, vC + Math.sin(a) * r);
      m.box(sx, base + 0.46 / M, sz, segLen / M, 0.46 / M, 0.56 / M, G.travertine, segYaw);
      const [bx, bz] = at(Math.cos(a) * (r + 0.26), vC + Math.sin(a) * (r + 0.26));
      m.box(bx, base + 0.46 / M, bz, (segLen + 0.08) / M, (h - 0.56) / M, 0.32 / M, G.stucco, segYaw);
      m.box(bx, base + (h - 0.1) / M, bz, (segLen + 0.12) / M, 0.12 / M, 0.42 / M, G.travertine, segYaw);
    }
    for (const side of [-1, 1] as const) {
      box(side * (r + 0.12), vC, 0.46, 0.46, 0.62, 0.68, G.travertine);
    }
    box(0, vC - r * 0.25, 0.46, 0.72, 0.58, 0.64, G.marble);
    return;
  }

  if (tomb.shape === "niche") {
    // Vaulted funerary alcove (Tomb of M. Cerrinius Restitutus beside Porta di Ercolano SW pier).
    box(0, 0, -1.5, w, d, 1.72, G.incertum);
    const wallT = Math.min(0.68, w * 0.22);
    const span = w - wallT * 2;
    const spring = Math.max(1.4, h - span / 2 - 0.55);
    const crown = spring + span / 2 + 0.42;
    for (const side of [-1, 1] as const) {
      box(side * (w / 2 - wallT / 2), 0, 0.22, wallT, d, crown - 0.22, G.stucco);
    }
    box(0, -d / 2 + 0.28, 0.22, span, 0.56, crown - 0.22, G.stucco);
    box(0, -d / 2 + 0.72, 0.22, span - 0.1, 0.48, 0.52, G.travertine);
    barrelVault(m, at(0, 0.1), yaw, base + spring / M, span, d - 0.2, base + crown / M, G.stucco);
    box(0, 0, crown, w + 0.2, d + 0.2, 0.2, G.travertine);
    box(0, 0, crown + 0.2, w + 0.12, d + 0.12, 0.22, G.terracotta);
    return;
  }

  if (tomb.shape === "tholos") {
    // Tall square podium carrying a circular columnar tholos (Tomb of the Gens Istacidia, L. Ceius Serapio).
    const podH = h * 0.44;
    box(0, 0, -1.5, w, d, 1.5 + podH, G.sarno);
    box(0, 0, podH, w + 0.28, d + 0.28, 0.22, G.travertine);
    const rDrum = Math.min(w, d) * 0.34;
    const colH = h * 0.34;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const [cx, cz] = at(Math.cos(a) * rDrum, Math.sin(a) * rDrum);
      ancientColumn(m, cx, base + (podH + 0.22) / M, cz, 0.19 / M, colH / M, "doric", G.stucco, G.travertine, yaw);
    }
    box(0, 0, podH + 0.22, rDrum * 1.15, rDrum * 1.15, colH, G.stucco);
    const roofY = base + (podH + 0.22 + colH) / M;
    m.crown(tomb.centre[0], roofY, tomb.centre[1], (rDrum + 0.26) / M, (h - podH - colH - 0.22) / M, G.terracotta);
    return;
  }

  if (tomb.shape === "exedra") {
    // Monumental winged terrace exedra tomb (Tomb of Eumachia at Porta Nocera).
    const podH = Math.min(1.8, h * 0.32);
    box(0, 0, -1.5, w, d, 1.5 + podH, G.sarno);
    box(0, 0, podH, w + 0.32, d + 0.32, 0.24, G.travertine);
    const wallH = h - podH - 0.56;
    const wingW = w * 0.28;
    for (const side of [-1, 1] as const) {
      box(side * (w / 2 - wingW / 2), -d * 0.12, podH + 0.24, wingW, d * 0.66, wallH, G.stucco);
      box(side * (w / 2 - wingW / 2), -d * 0.12, podH + 0.24 + wallH, wingW + 0.22, d * 0.72, 0.26, G.travertine);
    }
    box(0, -d * 0.34, podH + 0.24, w * 0.48, d * 0.24, wallH * 0.92, G.stucco);
    box(0, -d * 0.34, podH + 0.24 + wallH * 0.92, w * 0.52, d * 0.32, 0.24, G.travertine);
    box(0, d * 0.08, podH + 0.24, 1.4, 1.1, 1.25, G.marble);
    return;
  }

  if (tomb.shape === "aedicula") {
    // Raised podium carrying a temple-front funerary aedicula with pediment roof.
    const podH = h * 0.36;
    const cellaH = h * 0.44;
    box(0, 0, -1.5, w, d, 1.5 + podH, G.sarno);
    box(0, 0, podH, w + 0.24, d + 0.24, 0.22, G.travertine);
    box(0, -d * 0.08, podH + 0.22, w * 0.84, d * 0.74, cellaH, G.stucco);
    box(0, d * 0.31, podH + 0.42, w * 0.48, 0.16, cellaH * 0.68, G.shade);
    for (const side of [-1, 1] as const) {
      const [cx, cz] = at(side * w * 0.36, d * 0.36);
      ancientColumn(m, cx, base + (podH + 0.22) / M, cz, 0.17 / M, cellaH / M, "doric", G.travertine, G.marble, yaw);
    }
    const eave = base + (podH + 0.22 + cellaH) / M;
    const ring: Point2[] = [at(-w * 0.46, -d * 0.46), at(w * 0.46, -d * 0.46), at(w * 0.46, d * 0.46), at(-w * 0.46, d * 0.46)];
    const lf = landmarkFrame(ring);
    ancientPedimentRoof(m, subRect(lf, -lf.halfU, lf.halfU, -lf.halfV, lf.halfV), eave, (h * 0.2) / M, {
      roof: G.terracotta, rib: G.terracottaDark, gable: G.stucco, tympanum: G.travertine,
    });
    return;
  }

  // Default "altar": stepped travertine podium, stuccoed ashlar die, inscribed marble tablet and bolsters.
  box(0, 0, -1.5, w, d, 1.85, G.travertine);
  box(0, 0, 0.35, w * 0.88, d * 0.88, 0.35, G.sarno);
  const dieH = Math.max(1.2, h - 1.45);
  box(0, 0, 0.7, w * 0.74, d * 0.74, dieH, G.stucco);
  box(0, d * 0.38, 0.95, w * 0.44, 0.08, Math.min(0.95, dieH * 0.52), G.marble);
  box(0, 0, 0.7 + dieH, w * 0.86, d * 0.86, 0.24, G.travertine);
  box(0, 0, 0.94 + dieH, w * 0.64, d * 0.56, 0.42, G.marble);
  for (const side of [-1, 1] as const) {
    box(side * w * 0.28, 0, 1.32 + dieH, 0.34, d * 0.62, 0.24, G.travertine);
  }
}

/**
 * Porta di Ercolano (AD 79): 12.8 x 18.3 m triple-arched monumental Augustan gate in opus vittatum mixtum
 * and white stucco, with central 4.45 m unroofed vantage court, flanking 1.37 m vaulted pedestrian footways,
 * NE fortification curtain tie-in + inner rampart stair, and immediate Via dei Sepolcri approach tombs.
 */
export function drawPortaErcolano(m: CitySolids, map: CityMap): number {
  const spec = POMPEII_GATE_SPECS["Porta di Ercolano"]!;
  const f = gateFrame(spec.centre, spec.outDeg);
  const base = gateGrade(map, spec.centre);

  return withGateFinishes(m, () => {
    const { at, box } = ancientFrame(m, spec.centre, base, f.yaw);
    const halfD = 9.15;
    const bayD = 3.5; // Outer (v=+5.65..+9.15) and inner (v=-9.15..-5.65) central vaulted bays.
    const cartHalf = 2.225; // 4.45 m clear central carriage passage (Mau: 14 ft 7 in).
    const pierW = 0.955; // Intermediate piers separating central cartway from side footways.
    const footW = 1.37; // 1.37 m clear vaulted pedestrian passages.
    const wingW = 1.75; // Full outer flank wall width matching OSM way/674281901 & 674281902.
    const pierU = cartHalf + pierW / 2; // 2.7025 m
    const footU = cartHalf + pierW + footW / 2; // 3.865 m
    const wingU = cartHalf + pierW + footW + wingW / 2; // 5.425 m
    const mainSpring = 3.7;
    const footSpring = 2.95;
    const crossSpring = 2.35;
    const crown = 6.95;
    const corniceTop = 7.22;
    const atticTop = 8.25;

    // 1. Intermediate piers flanking central cartway: solid at outer/inner arch bays, arcaded in central court.
    const pierSpans: readonly (readonly [number, number])[] = [
      [-halfD, -4.15], [-1.15, 1.15], [4.15, halfD],
    ];
    for (const sign of [-1, 1] as const) {
      for (const [v0, v1] of pierSpans) {
        const vc = (v0 + v1) / 2, len = v1 - v0;
        // Opus vittatum mixtum base courses (alternating yellow tuff and Roman brick) to impost height.
        box(sign * pierU, vc, -2.0, pierW, len, 2.55, G.incertum);
        for (let k = 0; k < 5; k++) {
          const y = 0.55 + k * 0.56;
          box(sign * pierU, vc, y, pierW, len, 0.38, k % 2 === 0 ? G.yellowTuff : G.greyTuff);
          box(sign * pierU, vc, y + 0.38, pierW, len, 0.18, G.brick);
        }
        box(sign * pierU, vc, 3.35, pierW + 0.12, len + 0.04, 0.22, G.travertine);
        box(sign * pierU, vc, 3.57, pierW, len, crown - 3.57, G.stucco);
      }
      // Two arched cross-openings per side connecting the open central court to the vaulted footways.
      for (const cv of [-2.65, 2.65]) {
        barrelVault(m, at(sign * pierU, cv), f.yaw + Math.PI / 2, base + crossSpring / M,
          3.0, pierW, base + crown / M, G.stucco);
      }
    }

    // 2. Outer flank walls: full 1.75 m SW wing; NE wing thins on inner half (v < -1.0) to stay clear of VI.1.1 (b#310).
    const flankBox = (u: number, vc: number, w: number, len: number, overhang: number) => {
      box(u, vc, -2.0, w, len, 2.55, G.incertum);
      for (let k = 0; k < 4; k++) {
        const y = 0.55 + k * 0.56;
        box(u, vc, y, w, len, 0.38, k % 2 === 0 ? G.yellowTuff : G.greyTuff);
        box(u, vc, y + 0.38, w, len, 0.18, G.brick);
      }
      box(u, vc, 2.79, w + overhang, len, 0.18, G.travertine);
      box(u, vc, 2.97, w, len, crown - 2.97, G.stucco);
    };
    flankBox(wingU, 0, wingW, halfD * 2, 0.08);
    flankBox(-wingU, 4.075, wingW, 10.15, 0.08); // NE outer half v = -1.0..+9.15
    flankBox(-4.63, -5.08, 0.16, 8.14, 0); // NE inner half v = -9.15..-1.01 strictly clear of b#310

    // 3. Four barrel vaults: outer & inner central carriage arches + two continuous side pedestrian footways.
    barrelVault(m, at(0, 7.4), f.yaw, base + mainSpring / M, 4.45, bayD, base + crown / M, G.stucco);
    barrelVault(m, at(0, -7.4), f.yaw, base + mainSpring / M, 4.45, bayD, base + crown / M, G.stucco);
    barrelVault(m, at(footU, 0), f.yaw, base + footSpring / M, footW, halfD * 2, base + crown / M, G.stucco);
    barrelVault(m, at(-footU, 0), f.yaw, base + footSpring / M, footW, halfD * 2, base + crown / M, G.stucco);

    // 4. Raised basalt pedestrian footway paving (following local slope; central cartway stays open).
    for (const sign of [-1, 1] as const) {
      for (let i = 0; i < 4; i++) {
        const v0 = -halfD + (i * halfD) / 2, vc = v0 + halfD / 4;
        const dh = (gateGrade(map, at(sign * footU, vc)) - base) * M;
        box(sign * footU, vc, dh - 1.2, footW - 0.04, halfD / 2 - 0.02, 1.38, G.basalt);
      }
    }

    // 5. Portcullis stone groove frames (outer bay) and dark timber door rebates (inner bay).
    for (const sign of [-1, 1] as const) {
      box(sign * (cartHalf - 0.06), 7.75, -1.2, 0.12, 0.34, mainSpring + 1.2, G.travertine);
      box(sign * (cartHalf - 0.06), -6.15, -1.2, 0.12, 0.36, mainSpring + 1.1, G.timber);
      // Facade pilasters articulating outer (v=+9.15) and inner (v=-9.15) triple-bay fronts.
      box(sign * pierU, halfD + 0.09, -1.2, 0.56, 0.16, crown + 1.2, G.stucco);
      box(sign * pierU, -halfD - 0.09, -1.2, 0.56, 0.16, crown + 1.2, G.stucco);
    }
    box(wingU, halfD + 0.09, -1.2, 0.72, 0.16, crown + 1.2, G.stucco);
    box(-wingU, halfD + 0.09, -1.2, 0.72, 0.16, crown + 1.2, G.stucco);
    box(wingU, -halfD - 0.09, -1.2, 0.72, 0.16, crown + 1.2, G.stucco);

    // 6. Cornice, stuccoed civic attic and parapets (leaving central 4.45 x 11.30 m court open to sky).
    const bridgeAttic = (u0: number, u1: number, vc: number, d: number, faceSign: number, padNegU: number) => {
      const uc = (u0 + u1) / 2, w = u1 - u0;
      const cU0 = u0 - padNegU, cU1 = u1 + 0.15;
      box((cU0 + cU1) / 2, vc, crown, cU1 - cU0, d + 0.3, corniceTop - crown, G.travertine);
      box(uc, vc, corniceTop, w, d, atticTop - corniceTop, G.stucco);
      const tU0 = u0 - Math.min(padNegU, 0.12), tU1 = u1 + 0.12;
      box((tU0 + tU1) / 2, vc, atticTop, tU1 - tU0, d + 0.24, 0.18, G.travertine);
      // Subtle recessed attic inscription/frieze band on the outward/inward facade.
      box(uc, vc + faceSign * (d / 2 + 0.05), corniceTop + 0.22, w * 0.52, 0.08, 0.56, G.plaster);
    };
    bridgeAttic(-6.3, 6.3, 7.4, bayD, 1, 0.15);
    bridgeAttic(-4.71, 6.3, -7.4, bayD, -1, 0);

    // Side walkway decks & inner/outer parapets flanking the open central court (clear of bridge cornices).
    const deckCap = (u0: number, u1: number, v0: number, v1: number, outerParapet: boolean) => {
      const uc = (u0 + u1) / 2, w = u1 - u0, vc = (v0 + v1) / 2, d = v1 - v0;
      box(uc, vc, crown, w, d, 0.22, G.travertine);
      const innerU = u0 > 0 ? u0 + 0.28 : u1 - 0.28;
      box(innerU, vc, crown + 0.22, 0.56, d, 0.92, G.stucco);
      box(innerU, vc, crown + 1.14, 0.64, d, 0.14, G.travertine);
      if (outerParapet) {
        const outU = u0 > 0 ? u1 - 0.34 : u0 + 0.34;
        box(outU, vc, crown + 0.22, 0.68, d, 1.02, G.stucco);
        box(outU, vc, crown + 1.24, 0.78, d, 0.14, G.travertine);
      }
    };
    deckCap(cartHalf, 6.3, -5.49, 5.49, true);
    deckCap(-6.3, -cartHalf, -1.0, 5.49, true);
    deckCap(-4.71, -cartHalf, -5.49, -1.01, false);

    // 7. NE fortification curtain wall tie-in (bridging to standing wall#1267) + inner rampart stair (Mau Fig. 108).
    const wallTop = 7.5;
    box(-10.96, 3.4, -2.0, 9.28, 3.8, 2.0 + wallTop, G.sarno);
    box(-10.96, 5.05, wallTop, 9.28, 0.68, 0.95, G.greyTuff);
    box(-10.96, 5.05, wallTop + 0.95, 9.38, 0.78, 0.16, G.travertine);
    // Stepped masonry rampart stairway on inner side (strictly v >= -0.7, clear of b#310 at v <= -1.1).
    for (let s = 0; s < 13; s++) {
      const uStep = -6.62 - s * 0.54;
      const hStep = 0.55 + s * 0.54;
      box(uStep, 0.45, -1.5, 0.52, 2.1, 1.5 + hStep, s % 2 === 0 ? G.sarno : G.travertine);
    }

    // 8. SW outer retaining wing shoulder tying gate corner toward Tomb of M. Cerrinius Restitutus (clear of b#408).
    box(7.82, 10.67, -2.0, 2.96, 3.0, 6.4, G.incertum);
    box(7.82, 10.67, 4.4, 3.1, 3.14, 0.22, G.travertine);

    // 9. Immediate Via dei Sepolcri approach tombs (shape only, registered OSM footprints).
    for (const tomb of ERCOLANO_TOMBS) drawNecropolisTomb(m, map, tomb);

    return base + (atticTop + 0.18) / M;
  });
}
