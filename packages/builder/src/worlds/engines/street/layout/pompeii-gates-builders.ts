// Bespoke AD 79 builders for Porta Vesuvio, Porta Nola, Porta Sarno, Porta Nocera and Porta di Stabia,
// plus unified MapLandmark dispatch covering all 7 attested Pompeii city gates.
// Sources: P-LOD/PBMP (CC BY), OpenStreetMap (ODbL), Mau 1899 Ch. XXXII & Pt IV (PD),
// van der Graaff 2019 & Poehler 2017 (facts only).
import { orientedBox, type CitySolids } from "../../../shared/layout/index.ts";
import { ancientFrame } from "./ancient-frame.ts";
import { barrelVault } from "./ancient-vault.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { drawNecropolisTomb, drawPortaErcolano } from "./pompeii-gate-ercolano.ts";
import {
  GATE_COLORS as G, NOCERA_TOMBS, POMPEII_GATE_SPECS,
  gateBounds, gateFrame, gateGrade, gateSkippedBuildings, gateSurveyedRings, withGateFinishes,
  type NecropolisTombSpec,
} from "./pompeii-gates-data.ts";
import { drawMarina } from "./pompeii-landmark-square.ts";
import { pompeiiWorkshopFinish } from "./skin-pompeii-landmarks.ts";
import type { StreetRoom } from "./street-scene.ts";

export const POMPEII_GATE_TOP = 4.5;

const AESQUILLIA_POLLA_SCHOLA: NecropolisTombSpec = {
  label: "Schola Tomb of Aesquillia Polla",
  centre: [88.13, -135.78],
  widthM: 5.4,
  depthM: 3.0,
  heightM: 1.75,
  yawDeg: -32,
  shape: "schola",
};

/** Draws a terrain-anchored ashlar wall segment between u=[u0,u1] and v=[v0,v1] in a gate frame. */
function wallBlock(
  m: CitySolids, map: CityMap, f: ReturnType<typeof gateFrame>,
  u0: number, u1: number, v0: number, v1: number, topM: number, stone: string,
  parapet?: { side: "u0" | "u1" | "v0" | "v1"; heightM: number; thickM: number; cap?: string },
): void {
  const uc = (u0 + u1) / 2, vc = (v0 + v1) / 2, w = u1 - u0, d = v1 - v0;
  const base = gateGrade(map, f.at(uc, vc));
  const { box } = ancientFrame(m, f.at(uc, vc), base, f.yaw);
  // Deep foundation (-3.2 m) guarantees zero floating even on steep Vesuvio/Nola embankments.
  box(0, 0, -3.2, w, d, topM + 3.2, stone);
  box(0, 0, topM, w + 0.14, d + 0.14, 0.18, G.travertine);
  if (!parapet) return;
  const t = parapet.thickM, ph = parapet.heightM, cap = parapet.cap ?? G.greyTuff, y = topM + 0.18;
  const [px, pz, pw, pd] = parapet.side === "u0" ? [-w / 2 + t / 2, 0, t, d]
    : parapet.side === "u1" ? [w / 2 - t / 2, 0, t, d]
    : parapet.side === "v0" ? [0, -d / 2 + t / 2, w, t]
    : [0, d / 2 - t / 2, w, t];
  box(px, pz, y, pw, pd, ph, cap);
  box(px, pz, y + ph, pw + 0.1, pd + 0.1, 0.14, G.travertine);
}

/**
 * Porta Vesuvio (AD 79): wide 4.65 m single vaulted opus incertum + grey-tuff gateway on a steep 22% northern slope,
 * flanked by the projecting 6.4 x 6.1 m west bastion (OSM way/193055556), east bastion, and stepped ashlar wall tie-ins.
 */
export function drawPortaVesuvio(m: CitySolids, map: CityMap): number {
  const spec = POMPEII_GATE_SPECS["Porta Vesuvio"]!;
  const f = gateFrame(spec.centre, spec.outDeg);
  // Anchor vault spring to the higher uphill end (v=+1.3 m) so clear roadway height stays >5.8 m across the slope.
  const archBase = gateGrade(map, f.at(0, 1.3));

  return withGateFinishes(m, () => {
    const { at, box } = ancientFrame(m, spec.centre, archBase, f.yaw);
    const halfSpan = spec.clearSpanM / 2; // 2.325 m (4.65 m clear carriageway)
    const spring = 3.6;
    const crown = 7.25;

    // Outer vaulted archway (v = +1.3..+5.1 m, depth 3.8 m) in opus incertum with grey-tuff ashlar quoins.
    for (const sign of [-1, 1] as const) {
      const pu = sign * (halfSpan + 1.3);
      box(pu, 3.2, -4.2, 2.6, 3.8, crown + 4.2, G.incertum);
      // Alternating tuff/travertine corner quoins on outer/inner pier jambs.
      for (let k = 0; k < 5; k++) {
        box(sign * (halfSpan + 0.32), 3.2, -0.5 + k * 0.85, 0.66, 3.84, 0.42, k % 2 === 0 ? G.greyTuff : G.sarno);
      }
      box(pu, 3.2, spring - 0.2, 2.74, 3.92, 0.22, G.travertine);
      box(sign * (halfSpan - 0.06), 1.85, -2.5, 0.12, 0.34, spring + 2.5, G.timber);
    }
    barrelVault(m, at(0, 3.2), f.yaw, archBase + spring / M, spec.clearSpanM, 3.8, archBase + crown / M, G.greyTuff);
    // Arch bridge cornice and smooth Roman parapet above the outer vault (no medieval merlons).
    box(0, 3.2, crown, spec.clearSpanM + 5.4, 4.04, 0.24, G.travertine);
    box(0, 3.2, crown + 0.24, spec.clearSpanM + 5.2, 3.8, 0.96, G.incertum);
    box(0, 3.2, crown + 1.2, spec.clearSpanM + 5.36, 3.96, 0.16, G.travertine);

    // West bastion (+u side, 6.4 x 6.1 m matching OSM way/193055556) and East bastion (-u side).
    wallBlock(m, map, f, halfSpan + 2.61, halfSpan + 6.42, -2.2, 3.9, 7.5, G.incertum,
      { side: "v1", heightM: 0.95, thickM: 0.68, cap: G.greyTuff });
    wallBlock(m, map, f, -(halfSpan + 5.25), -(halfSpan + 2.61), -3.8, 3.9, 7.5, G.incertum,
      { side: "v1", heightM: 0.95, thickM: 0.68, cap: G.greyTuff });

    // Stepped inner passage retaining flanks climbing toward Castellum Aquae (v = -5.1..+1.29 m).
    wallBlock(m, map, f, halfSpan + 0.02, halfSpan + 2.58, -5.1, 1.28, 5.4, G.sarno);
    wallBlock(m, map, f, -(halfSpan + 2.58), -(halfSpan + 0.02), -5.1, 1.28, 5.4, G.sarno);

    // Ashlar fortification curtain wall tie-ins meeting standing wall#1292 (+u) and wall#1293 (-u).
    wallBlock(m, map, f, halfSpan + 6.44, 13.0, -1.7, 1.7, 7.3, G.sarno,
      { side: "v1", heightM: 0.9, thickM: 0.64, cap: G.greyTuff });
    wallBlock(m, map, f, -16.5, -(halfSpan + 5.27), -4.2, -0.6, 7.8, G.sarno,
      { side: "v1", heightM: 0.9, thickM: 0.64, cap: G.greyTuff });

    return archBase + (crown + 1.36) / M;
  });
}

interface BastionGateConfig {
  readonly name: string;
  readonly springM: number;
  readonly crownM: number;
  readonly parapetH: number;
  readonly pierW: number;
  readonly pierStone: string;
  readonly vaultStone: string;
  readonly soffitStone?: string;
  readonly stuccoInterior: boolean;
  readonly yellowSocle?: boolean;
  readonly minervaKeystone?: boolean;
  readonly minervaNiche?: boolean;
  readonly southDrain?: boolean;
  readonly innerTrimPosU?: { vMax: number; maxU: number };
  readonly leftBastion: readonly [u0: number, u1: number, v0: number, v1: number, topM: number];
  readonly rightBastion: readonly [u0: number, u1: number, v0: number, v1: number, topM: number];
  readonly leftTie?: readonly [u0: number, u1: number, v0: number, v1: number, topM: number];
  readonly rightTie?: readonly [u0: number, u1: number, v0: number, v1: number, topM: number];
  readonly innerWings?: readonly [vMin: number, leftU1: number, rightU0: number, topM: number];
  readonly tombs?: readonly NecropolisTombSpec[];
}

/**
 * Shared Samnite bastion-funnel gate builder (Porta Nola, Porta Sarno, Porta Nocera, Porta di Stabia):
 * recessed inner vaulted gateway in Noceran tuff / Sarno limestone ashlar flanked by tall projecting
 * outer defensive bastion corridors tying seamlessly into the standing fortification walls.
 */
function drawBastionGate(m: CitySolids, map: CityMap, cfg: BastionGateConfig): number {
  const spec = POMPEII_GATE_SPECS[cfg.name]!;
  const f = gateFrame(spec.centre, spec.outDeg);
  const base = gateGrade(map, spec.centre);

  return withGateFinishes(m, () => {
    const { at, box } = ancientFrame(m, spec.centre, base, f.yaw);
    const halfSpan = spec.clearSpanM / 2;
    const halfD = spec.depthM / 2;

    // 1. Recessed inner vaulted archway piers (deeply founded; zero slab across roadway).
    for (const sign of [-1, 1] as const) {
      const innerFaceU = sign * halfSpan;
      const trim = sign > 0 ? cfg.innerTrimPosU : undefined;
      const drawPierSegment = (v0: number, v1: number, width: number) => {
        const uc = sign * (halfSpan + width / 2), vc = (v0 + v1) / 2, len = v1 - v0;
        box(uc, vc, -2.6, width, len, cfg.crownM + 2.6, cfg.pierStone);
        // Ashlar plinth course + impost moulding at arch spring.
        box(uc, vc, -0.35, width + 0.08, len + 0.04, 0.72, G.sarno);
        box(uc, vc, cfg.springM - 0.22, width + 0.14, len + 0.08, 0.22, G.travertine);
      };
      if (trim) {
        const narrowW = Math.max(1.2, trim.maxU - halfSpan);
        drawPierSegment(-halfD, trim.vMax, narrowW);
        drawPierSegment(trim.vMax + 0.01, halfD, cfg.pierW);
      } else {
        drawPierSegment(-halfD, halfD, cfg.pierW);
      }

      // First Style stucco inner wall lining (+ optional yellow ochre socle at Porta di Stabia).
      if (cfg.stuccoInterior) {
        const panelU = innerFaceU + sign * 0.03;
        if (cfg.yellowSocle) {
          box(panelU, 0, -0.4, 0.06, spec.depthM - 0.12, 1.85, G.ochre);
          box(panelU, 0, 1.45, 0.06, spec.depthM - 0.12, cfg.springM - 1.65, G.stucco);
        } else {
          box(panelU, 0, -0.4, 0.06, spec.depthM - 0.12, cfg.springM + 0.18, G.stucco);
        }
      }
      // Heavy inner timber door jambs where the double oak gate leaves hung.
      box(innerFaceU - sign * 0.05, -halfD + 0.62, -1.0, 0.1, 0.34, cfg.springM + 0.9, G.timber);
    }

    // 2. Intact AD 79 semicircular barrel vault (dressed stone exterior spandrel, plastered soffit) + parapet.
    barrelVault(m, at(0, 0), f.yaw, base + cfg.springM / M, spec.clearSpanM, spec.depthM, base + cfg.crownM / M,
      cfg.vaultStone, cfg.soffitStone ?? cfg.vaultStone);
    const bridgeU0 = -(halfSpan + cfg.pierW);
    const bridgeU1 = cfg.innerTrimPosU ? cfg.innerTrimPosU.maxU : halfSpan + cfg.pierW;
    const bridgeW = bridgeU1 - bridgeU0, bridgeUc = (bridgeU0 + bridgeU1) / 2;
    box(bridgeUc, 0, cfg.crownM, bridgeW + 0.26, spec.depthM + 0.3, 0.24, G.travertine);
    box(bridgeUc, 0, cfg.crownM + 0.24, bridgeW, spec.depthM, cfg.parapetH, cfg.pierStone);
    box(bridgeUc, 0, cfg.crownM + 0.24 + cfg.parapetH, bridgeW + 0.2, spec.depthM + 0.22, 0.16, G.travertine);

    // 3. Bespoke attested details per gate.
    if (cfg.minervaKeystone) {
      // Carved Noceran tuff head of Minerva on the city-facing (-v) keystone of Porta Nola (Mau p. 235).
      const keyY = cfg.springM + halfSpan - 0.12;
      box(0, -halfD - 0.18, keyY, 0.62, 0.36, 0.72, G.greyTuff);
      box(0, -halfD - 0.28, keyY + 0.12, 0.38, 0.18, 0.44, G.travertine);
    }
    if (cfg.minervaNiche) {
      // Recessed votive shrine niche inside Porta di Stabia's west (-u) pier.
      box(-(halfSpan + 0.02), 0.35, 1.55, 0.14, 0.86, 1.28, G.shade);
      box(-(halfSpan + 0.02), 0.35, 2.83, 0.18, 1.02, 0.14, G.travertine);
    }
    if (cfg.southDrain) {
      // Low basalt water-drain kerb hugging the south (-u) pier of Porta Sarno without narrowing the carriageway.
      box(-(halfSpan - 0.11), 3.0, -0.5, 0.22, 12.0, 0.62, G.basalt);
    }

    // 4. Outer projecting Samnite ashlar defensive bastions flanking the approach corridor.
    const [lu0, lu1, lv0, lv1, lTop] = cfg.leftBastion;
    const [ru0, ru1, rv0, rv1, rTop] = cfg.rightBastion;
    wallBlock(m, map, f, lu0, lu1, lv0, lv1, lTop, G.sarno, { side: "u0", heightM: 0.92, thickM: 0.62, cap: G.greyTuff });
    wallBlock(m, map, f, ru0, ru1, rv0, rv1, rTop, G.sarno, { side: "u1", heightM: 0.92, thickM: 0.62, cap: G.greyTuff });

    // 5. Lateral fortification curtain tie-ins meeting the standing baked city wall segments.
    if (cfg.leftTie) {
      const [u0, u1, v0, v1, topM] = cfg.leftTie;
      wallBlock(m, map, f, u0, u1, v0, v1, topM, G.sarno, { side: "v1", heightM: 0.9, thickM: 0.62, cap: G.greyTuff });
    }
    if (cfg.rightTie) {
      const [u0, u1, v0, v1, topM] = cfg.rightTie;
      wallBlock(m, map, f, u0, u1, v0, v1, topM, G.sarno, { side: "v1", heightM: 0.9, thickM: 0.62, cap: G.greyTuff });
    }

    // 6. Optional inner agger retaining walls stepping down inside the city.
    if (cfg.innerWings) {
      const [vMin, lU1, rU0, topM] = cfg.innerWings;
      wallBlock(m, map, f, halfSpan + 0.02, lU1, vMin, -halfD - 0.02, topM, G.greyTuff);
      wallBlock(m, map, f, rU0, -(halfSpan + 0.02), vMin, -halfD - 0.02, topM, G.greyTuff);
    }

    // 7. Immediate attested approach tombs (Porta Nola schola, Porta Nocera necropolis).
    if (cfg.tombs) {
      for (const tomb of cfg.tombs) drawNecropolisTomb(m, map, tomb);
    }

    return base + (cfg.crownM + cfg.parapetH + 0.4) / M;
  });
}

export function drawPortaNola(m: CitySolids, map: CityMap): number {
  return drawBastionGate(m, map, {
    name: "Porta Nola",
    springM: 3.7,
    crownM: 6.95,
    parapetH: 0.95,
    pierW: 3.1, // Stays clear of b#200 at u <= -5.2 (halfSpan 1.75 + 3.1 = 4.85 m).
    pierStone: G.greyTuff,
    vaultStone: G.greyTuff,
    soffitStone: G.stucco,
    stuccoInterior: true,
    minervaKeystone: true,
    // Reversed Porta Scea: short 14.8 m NW (+u) bastion tying to wall#1120; long 32.8 m SE (-u) bastion tying to wall#1125.
    leftBastion: [1.75, 5.05, 2.72, 17.6, 6.8],
    rightBastion: [-5.05, -1.75, 2.72, 35.6, 6.9],
    leftTie: [4.85, 7.4, 15.0, 19.6, 6.8],
    rightTie: [-6.4, -5.07, 34.4, 38.6, 6.8],
    innerWings: [-6.4, 4.75, -4.75, 4.2],
    tombs: [AESQUILLIA_POLLA_SCHOLA],
  });
}

export function drawPortaSarno(m: CitySolids, map: CityMap): number {
  return drawBastionGate(m, map, {
    name: "Porta Sarno",
    springM: 3.75,
    crownM: 7.2,
    parapetH: 0.95,
    pierW: 3.4,
    pierStone: G.greyTuff,
    vaultStone: G.greyTuff,
    soffitStone: G.stucco,
    stuccoInterior: true,
    southDrain: true,
    leftBastion: [1.8, 5.4, 2.92, 20.2, 7.2],
    rightBastion: [-5.4, -1.8, 2.92, 22.2, 7.1],
    rightTie: [-11.4, -5.42, 18.6, 22.4, 7.0],
    innerWings: [-7.0, 4.8, -4.8, 4.3],
  });
}

export function drawPortaNocera(m: CitySolids, map: CityMap): number {
  return drawBastionGate(m, map, {
    name: "Porta Nocera",
    springM: 4.15, // Distinctive tall grey-tuff piers seen at Porta Nocera.
    crownM: 7.4,
    parapetH: 0.98,
    pierW: 3.3,
    pierStone: G.greyTuff,
    vaultStone: G.greyTuff,
    soffitStone: G.stucco,
    stuccoInterior: true,
    // East (+u) tie stops strictly at u=+7.2 m meeting wall#1209; never touches amphitheatre SE wall.
    leftBastion: [1.85, 5.3, 2.97, 15.0, 7.2],
    rightBastion: [-5.3, -1.85, 2.97, 15.2, 7.2],
    leftTie: [5.32, 7.2, 11.0, 15.0, 7.2],
    rightTie: [-9.8, -5.32, 11.6, 15.2, 7.2],
    innerWings: [-6.0, 4.6, -4.6, 4.2],
    tombs: NOCERA_TOMBS,
  });
}

export function drawPortaStabia(m: CitySolids, map: CityMap): number {
  const top = drawBastionGate(m, map, {
    name: "Porta di Stabia",
    springM: 3.9,
    crownM: 7.35,
    parapetH: 0.95,
    pierW: 3.4,
    pierStone: G.sarno,
    vaultStone: G.sarno,
    soffitStone: G.stucco,
    stuccoInterior: true,
    yellowSocle: true,
    minervaNiche: true,
    innerTrimPosU: { vMax: -2.05, maxU: 3.8 }, // Clears adjacent inner shop b#5 (u >= +3.9, v <= -2.3).
    leftBastion: [1.85, 5.4, 3.02, 21.6, 7.3],
    rightBastion: [-5.4, -1.85, 3.02, 13.2, 7.3],
    leftTie: [5.42, 7.7, 16.4, 21.6, 7.3],
    rightTie: [-8.8, -5.42, 7.8, 13.2, 7.3],
  });
  // Inner west rampart stair + Gorgon wellhead curb (Mau Fig. 111), strictly clear of b#5 & b#934.
  const spec = POMPEII_GATE_SPECS["Porta di Stabia"]!;
  const f = gateFrame(spec.centre, spec.outDeg);
  const base = gateGrade(map, spec.centre);
  withGateFinishes(m, () => {
    const { box } = ancientFrame(m, spec.centre, base, f.yaw);
    for (let s = 0; s < 10; s++) {
      box(-5.7 - s * 0.54, 5.8, -1.6, 0.52, 2.2, 1.6 + 0.62 + s * 0.64, s % 2 === 0 ? G.sarno : G.travertine);
    }
    // Travertine public wellhead (puteal) inside west gate jamb.
    box(-3.55, -5.0, -1.2, 1.38, 1.38, 1.45, G.travertine);
    box(-3.55, -5.0, 0.25, 1.05, 1.05, 0.85, G.sarno);
    box(-3.55, -5.0, 1.1, 1.18, 1.18, 0.14, G.travertine);
  });
  return top;
}

const GATE_DESCRIPTIONS: Readonly<Record<string, string>> = {
  "Porta di Ercolano": "Porta di Ercolano: triple-arched monumental Roman gate opening onto the Via dei Sepolcri",
  "Porta Marina": "Porta Marina: double-portal barrel-vaulted sea gate with stepped footway and steep cart ramp",
  "Porta Vesuvio": "Porta Vesuvio: wide northern vaulted gate with flanking tuff bastions below the Castellum Aquae",
  "Porta Nola": "Porta Nola: recessed Samnite ashlar bastion gate with Minerva keystone and reversed Porta Scea approach",
  "Porta Sarno": "Porta Sarno: eastern Samnite ashlar bastion gate closing the Via dell'Abbondanza",
  "Porta Nocera": "Porta Nocera: southern Samnite tuff bastion gate opening onto the Via Nocera necropolis",
  "Porta di Stabia": "Porta di Stabia: ancient Samnite ashlar bastion gate with First Style stucco and inner rampart stair",
};

const spareRooms = [
  ["storage", "Guard Chamber"],
  ["passage", "Rampart Walk"],
] as const;

export const pompeiiGateLandmark: MapLandmark = {
  draw(m, map, b) {
    switch (b.name) {
      case "Porta Marina": return drawMarina(m, map, b);
      case "Porta di Ercolano": return drawPortaErcolano(m, map);
      case "Porta Vesuvio": return drawPortaVesuvio(m, map);
      case "Porta Nola": return drawPortaNola(m, map);
      case "Porta Sarno": return drawPortaSarno(m, map);
      case "Porta Nocera": return drawPortaNocera(m, map);
      case "Porta di Stabia": return drawPortaStabia(m, map);
      default: return drawPortaStabia(m, map);
    }
  },
  skip: gateSkippedBuildings,
  bounds: (_map, b) => gateBounds(b),
  rings: (_map, b) => gateSurveyedRings(b),
  top: POMPEII_GATE_TOP,
  noRoofName: true,
  plan(_map, b, own) {
    const spec = b.name ? POMPEII_GATE_SPECS[b.name] : undefined;
    const f = spec ? gateFrame(spec.centre, spec.outDeg) : undefined;
    const { u, lo, hi } = orientedBox(b.rings[0] ?? []);
    const axis = f ? f.vAxis : u;
    const through = spec ? spec.centre : b.centre;
    const width = spec ? spec.clearSpanM / M : Math.max(2, hi[1] - lo[1]) * 0.5;
    const spare = (_floor: number, slot: number): StreetRoom => {
      const [kind, label] = spareRooms[slot % spareRooms.length]!;
      return room(kind, label);
    };
    return {
      floors: [[room("passage", "Vaulted Gate Passage"), room("reception", "Toll & Watch Bastion"), ...own.flat()]],
      spare,
      storeys: 1,
      eave: 3.6,
      axis,
      hall: { width: Math.min(4, width), through },
      finish: pompeiiWorkshopFinish,
      what: (b.name && GATE_DESCRIPTIONS[b.name]) ?? "Fortified Pompeian city gate with vaulted passage and watch bastions",
      fixtures: () => [],
    };
  },
};
