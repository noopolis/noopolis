// Excavated P-LOD space layouts (space.ttl, CC BY 4.0) for Pompeii's 8 multi-room map civic parcels,
// plus open single-space plans for 0/1-room and unexcavated civic parcels (zero generic filler grids).
// Matched dynamically by world position (never by hard-coded map building index).
import { inFootprint, type FloorFixtures, type PlaceFrame } from "../../../shared/layout/index.ts";
import { landmarkFrame } from "./city-landmark-kit.ts";
import type { MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import {
  MAT, createPlanBridge, drawBronzeBrazier, drawMarketStall, type MetreFrame,
} from "./pompeii-sacred-civic-kit.ts";
import type { Point2 } from "./street-path-types.ts";

type SpaceRole = "court" | "gladiator-court" | "garden" | "hall" | "armory" | "corridor" | "cell" | "taberna";
export type PlodSpace = readonly [id: string, role: SpaceRole, u0: number, v0: number, u1: number, v1: number];

export interface PlodCivicSpec {
  readonly urn: string;
  readonly name: string;
  readonly what: string;
  readonly at: Point2;
  readonly yaw: number;
  readonly spaces: readonly PlodSpace[];
}

const PLOD_CIVIC_SPECS: readonly PlodCivicSpec[] = [
  {
    urn: "urn:p-lod:id:r3-i3-p6", name: "Armamentarium (III.3.6)",
    what: "Schola Armaturarum (III.3.6): excavated 5-space P-LOD plan with front hall, rear court and three armory chambers",
    at: [105.9, -32.2], yaw: 1.0085,
    spaces: [
      ["a", "armory", 0.2, -4.1, 9.7, 4.0],
      ["b", "court", -10.2, -3.8, -0.1, 1.1],
      ["c", "cell", -2.7, 1.3, -0.2, 3.9],
      ["d", "cell", -7.3, 1.2, -3.2, 3.8],
      ["e", "cell", -9.5, 0.2, -7.6, 3.7],
    ],
  },
  {
    urn: "urn:p-lod:id:r5-i5-p3", name: "House of the Gladiators (V.5.3)",
    what: "House of the Gladiators (V.5.3): excavated 20-space P-LOD plan with peristyle training yard and flanking gladiator cells",
    at: [-6.17, -87.42], yaw: 1.07,
    spaces: [
      ["b", "gladiator-court", -16.1, -12.7, 12.4, 6.9],
      ["a", "corridor", 12.7, -3.8, 17.0, -2.4],
      ["e", "hall", 12.9, -1.6, 16.9, 6.6],
      ["f", "cell", 12.7, -8.2, 16.7, -4.4],
      ["g", "cell", 12.4, -12.1, 16.7, -8.6],
      ["q", "hall", -16.8, 7.5, -9.4, 15.9],
      ["s", "hall", -8.6, 7.5, -4.4, 15.6],
      ["u", "cell", -4.1, 7.3, -1.7, 10.9],
      ["t", "cell", -3.9, 11.6, -1.9, 15.6],
      ["n", "cell", -16.1, -15.6, -9.4, -13.1],
      ["m", "cell", -8.5, -15.6, -5.6, -13.1],
      ["l", "cell", -5.0, -15.6, -3.0, -13.1],
      ["k", "cell", -2.2, -15.6, 1.5, -13.5],
      ["c", "cell", 3.3, -15.6, 5.9, -13.2],
      ["h", "cell", 6.6, -15.6, 8.7, -13.3],
    ],
  },
  {
    urn: "urn:p-lod:id:r6-i1-p13", name: "Circolo d'equitazione (VI.1.13)",
    what: "Circolo d'equitazione (VI.1.13): excavated 4-space P-LOD plan with front hall, rear court and corner chambers",
    at: [-230.91, -23.1], yaw: 2.5737,
    spaces: [
      ["1", "hall", -1.0, -4.4, 10.6, 4.6],
      ["2", "court", -10.0, -4.3, -1.2, 1.4],
      ["3", "cell", -10.2, 1.6, -5.6, 4.4],
      ["4", "cell", -4.9, 1.9, -2.5, 4.6],
    ],
  },
  {
    urn: "urn:p-lod:id:r6-i16-p22", name: "Civic Annex (VI.16.22)",
    what: "Civic Annex (VI.16.22): excavated 4-space P-LOD plan with twin halls and side chambers",
    at: [-150.9, -96.32], yaw: 0.8176,
    spaces: [
      ["c", "hall", -2.6, -5.2, 3.8, 4.8],
      ["d", "hall", -5.6, -5.4, -2.9, 4.0],
      ["b", "cell", 4.0, -2.8, 5.2, 0.4],
      ["a", "cell", 2.2, -5.8, 5.6, -3.1],
    ],
  },
  {
    urn: "urn:p-lod:id:r6-i17-p36", name: "Bottega di Vatia (VI.17.36)",
    what: "Bottega di Vatia (VI.17.36): excavated 25-space P-LOD peristyle complex with inner garden court and perimeter tabernae",
    at: [-209.69, 21.39], yaw: -2.1705,
    spaces: [
      ["8", "court", -16.1, -18.2, 11.7, 7.9],
      ["9", "garden", -13.4, -15.4, 9.0, 5.2],
      ["2", "hall", -9.4, 8.5, -0.2, 16.5],
      ["17", "hall", 7.2, 8.3, 13.8, 16.2],
      ["11", "hall", 12.2, -1.0, 17.3, 7.6],
      ["10", "hall", 12.0, -6.1, 19.4, -1.8],
      ["22", "hall", -17.8, 8.4, -13.4, 14.4],
      ["21", "taberna", -19.5, -5.1, -16.6, -1.9],
      ["b", "taberna", -19.5, -1.2, -16.6, 1.4],
      ["a", "taberna", -19.5, 2.1, -16.9, 5.0],
      ["18", "taberna", -19.5, 5.5, -16.7, 7.9],
      ["6", "cell", -12.4, 8.4, -9.7, 11.3],
      ["7", "cell", -12.4, 12.0, -9.7, 14.4],
      ["5", "cell", 0.2, 8.3, 2.5, 11.5],
      ["4", "cell", 0.2, 12.2, 2.5, 14.5],
      ["12", "taberna", 17.8, -1.1, 19.8, 0.9],
      ["13", "taberna", 17.5, 1.4, 19.8, 4.3],
      ["14", "taberna", 17.5, 5.2, 19.8, 7.7],
    ],
  },
  {
    urn: "urn:p-lod:id:r7-i1-p38", name: "Sodalicium of the Puteani (VII.1.38)",
    what: "Sodalicium of the Puteani (VII.1.38): excavated 10-space P-LOD plan with front hall, corridor and flanking rooms",
    at: [-61.87, 18.36], yaw: -2.2655,
    spaces: [
      ["a", "hall", 3.8, -3.1, 8.9, 2.8],
      ["j", "corridor", -5.2, 0.7, 3.4, 2.7],
      ["b", "cell", -0.3, -3.1, 3.4, 0.4],
      ["c", "cell", -2.6, -3.0, -0.7, 0.3],
      ["e", "cell", -5.5, -2.9, -3.1, -0.8],
      ["g", "cell", -8.8, -1.6, -6.2, 0.1],
      ["h", "cell", -8.7, 0.7, -5.6, 2.4],
      ["i", "cell", -8.8, -3.1, -7.1, -1.9],
    ],
  },
  {
    urn: "urn:p-lod:id:r7-i12-p14", name: "Ludus of LL. Cornelii (VII.12.14)",
    what: "Ludus of LL. Cornelii (VII.12.14): excavated 6-space P-LOD plan with twin courts and flanking chambers",
    at: [-74.17, 25.86], yaw: 1.0549,
    spaces: [
      ["e", "court", -0.4, -3.8, 10.0, 2.7],
      ["a", "court", -10.0, -3.8, -3.1, 2.5],
      ["b", "hall", -3.6, -3.8, 1.4, 0.6],
      ["d", "cell", -5.1, 0.2, -0.6, 3.9],
      ["c", "cell", 0.3, -2.8, 4.2, 0.9],
      ["f", "cell", 2.0, -3.8, 4.9, -2.5],
    ],
  },
  {
    urn: "urn:p-lod:id:r7-i4-p2", name: "Area Privata of M. Tullius (VII.4.2)",
    what: "Area Privata of M. Tullius (VII.4.2): excavated 6-space P-LOD plan with side portico and rear chambers",
    at: [-144.0, 15.54], yaw: -0.5524,
    spaces: [
      ["1", "corridor", -9.8, -4.9, 9.6, -1.5],
      ["3", "hall", 1.8, -1.2, 6.4, 4.8],
      ["6", "cell", -1.5, -1.7, 2.3, 0.6],
      ["2", "cell", -6.4, -2.2, -2.0, -0.3],
      ["4", "cell", 6.7, -1.1, 9.2, 1.0],
      ["5", "cell", 5.4, -2.9, 9.5, -1.4],
    ],
  },
];

/** Matches any Pompeii civic map building to its excavated P-LOD multi-room plan by world position (no hard-coded index). */
export function matchPlodCivicSpec(b: MapBuilding): PlodCivicSpec | undefined {
  for (const spec of PLOD_CIVIC_SPECS) {
    if (inFootprint(spec.at, b.rings) || Math.hypot(b.centre[0] - spec.at[0], b.centre[1] - spec.at[1]) < 4.2) {
      return spec;
    }
  }
  return undefined;
}

function drawSpaceWalls(f: MetreFrame, u0: number, v0: number, u1: number, v1: number, openCourt: boolean): void {
  const w = u1 - u0, d = v1 - v0, uc = (u0 + u1) / 2, vc = (v0 + v1) / 2;
  if (openCourt || w < 1.6 || d < 1.6) return;
  const h = 1.15, t = 0.24, door = Math.min(1.25, Math.min(w, d) * 0.42);
  // Draw interior dividing walls strictly inside the footprint (perimeter edges belong to the building shell).
  const wall = (wu: number, wv: number, lw: number, wd: number): void => {
    if (f.inside(wu, wv)) f.box(wu, wv, 0.04, lw, wd, h, MAT.tuff);
  };
  wall(uc, v0, w, t);
  wall(u0, vc, t, d);
  wall(u1, vc, t, d);
  const seg = (w - door) / 2;
  if (seg > 0.35) {
    wall(u0 + seg / 2, v1, seg, t);
    wall(u1 - seg / 2, v1, seg, t);
  }
}

// Slides a span of `size` into [lo, hi]; when the footprint is narrower than the room, centres it so the room keeps its size.
const clampInto = (lo: number, hi: number, size: number, raw: number): number =>
  hi - lo >= size ? Math.min(Math.max(raw, lo), hi - size) : (lo + hi - size) / 2;

/** Fits an excavated space into the footprint by sliding it, never by shrinking it: the real P-LOD size is kept. */
export function fitPlodSpace(f: MetreFrame, space: PlodSpace): readonly [u0: number, v0: number, u1: number, v1: number] {
  const [, , rawU0, rawV0, rawU1, rawV1] = space;
  const w = rawU1 - rawU0, d = rawV1 - rawV0;
  const su = f.spanU((rawV0 + rawV1) / 2, 0.25), sv = f.spanV((rawU0 + rawU1) / 2, 0.25);
  const u0 = su ? clampInto(su[0], su[1], w, rawU0) : rawU0, v0 = sv ? clampInto(sv[0], sv[1], d, rawV0) : rawV0;
  return [u0, v0, u0 + w, v0 + d];
}

function furnishPlodSpace(f: MetreFrame, space: PlodSpace): void {
  const [id, role] = space;
  const [u0, v0, u1, v1] = fitPlodSpace(f, space);
  const uc = (u0 + u1) / 2, vc = (v0 + v1) / 2, w = u1 - u0, d = v1 - v0;
  const floorMat = role === "gladiator-court"
    ? MAT.ochre
    : role === "garden"
      ? MAT.travertine
      : role === "court" || role === "corridor" || role === "hall"
        ? MAT.travertine
        : MAT.cocciopesto;
  f.box(uc, vc, 0.01, Math.max(0.8, w - 0.15), Math.max(0.8, d - 0.15), 0.04, floorMat);
  drawSpaceWalls(f, u0, v0, u1, v1, role === "court" || role === "gladiator-court" || role === "garden" || role === "corridor");

  if (role === "gladiator-court") {
    // [excavated] Peristyle colonnade framing packed-sand training yard + [reconstructed] wooden training posts (pali).
    const pu0 = u0 + 2.4, pu1 = u1 - 2.4, pv0 = v0 + 2.4, pv1 = v1 - 2.4;
    if (pu1 - pu0 > 6 && pv1 - pv0 > 6) {
      f.colRow(pu0, pv0, pu1, pv0, 8, 0.05, 0.28, 2.8, "doric", MAT.limestone);
      f.colRow(pu0, pv1, pu1, pv1, 8, 0.05, 0.28, 2.8, "doric", MAT.limestone);
      f.colRow(pu0, pv0 + 2.5, pu0, pv1 - 2.5, 5, 0.05, 0.28, 2.8, "doric", MAT.limestone);
      f.colRow(pu1, pv0 + 2.5, pu1, pv1 - 2.5, 5, 0.05, 0.28, 2.8, "doric", MAT.limestone);
    }
    for (const pu of [uc - 3.6, uc + 3.6]) f.box(pu, vc, 0.05, 0.28, 0.28, 1.75, MAT.timber);
    f.label(`Training Courtyard (Space ${id})`, uc, vc, 1.8);
  } else if (role === "garden") {
    const pu0 = u0 + 1.4, pu1 = u1 - 1.4, pv0 = v0 + 1.4, pv1 = v1 - 1.4;
    f.colRow(pu0, pv0, pu1, pv0, 7, 0.05, 0.26, 2.7, "doric", MAT.marble);
    f.colRow(pu0, pv1, pu1, pv1, 7, 0.05, 0.26, 2.7, "doric", MAT.marble);
    f.box(uc, vc, 0.05, 2.6, 2.6, 0.34, MAT.marble);
    f.box(uc, vc, 0.39, 2.0, 2.0, 0.06, MAT.water);
    f.label(`Peristyle Court (Space ${id})`, uc, vc, 1.8);
  } else if (role === "armory") {
    // [reconstructed] Timber weapon racks & assembly benches for Schola Armaturarum.
    for (const sign of [-1, 1] as const) {
      f.box(uc, vc + sign * Math.min(2.6, d * 0.34), 0.05, Math.min(4.8, w * 0.6), 0.55, 1.25, MAT.timber);
    }
    drawBronzeBrazier(f, uc, vc, 0.05);
    f.label(`Armory Hall (Space ${id})`, uc, vc, 1.7);
  } else if (role === "hall") {
    // [reconstructed] Timber guild/civic table and stone benches.
    if (w >= 3.2 && d >= 3.2) {
      f.box(uc, vc, 0.05, Math.min(2.4, w * 0.38), Math.min(1.1, d * 0.24), 0.74, MAT.wood);
      f.box(uc, vc - Math.min(1.4, d * 0.32), 0.05, Math.min(2.6, w * 0.48), 0.48, 0.44, MAT.travertine);
    }
    if (w * d >= 28) f.label(`Civic Hall (Space ${id})`, uc, vc, 1.5);
  } else if (role === "taberna") {
    drawMarketStall(f, uc, vc, 0.05, Math.min(2.0, w * 0.62), Math.min(0.75, d * 0.42), false);
  } else if (role === "cell") {
    // [reconstructed] Wooden barracks cot / storage arca and terracotta amphora.
    if (w >= 2.0 && d >= 2.0) {
      f.box(uc, vc - d * 0.14, 0.05, Math.min(1.6, w * 0.52), Math.min(0.85, d * 0.34), 0.44, MAT.wood);
      f.oval(uc + w * 0.25, vc + d * 0.2, 0.38, 0.18, 0.18, MAT.terracotta, 8);
    }
  } else if (role === "corridor" || role === "court") {
    if (w >= 4.0) f.box(uc, vc, 0.05, Math.min(2.6, w * 0.32), 0.5, 0.44, MAT.travertine);
    if (w * d >= 24) f.label(`${role === "court" ? "Courtyard" : "Portico"} (Space ${id})`, uc, vc, 1.5);
  }
}

/** Renders the excavated P-LOD space layout for one of Pompeii's 8 multi-room civic map parcels. */
export function plodCivicFixtures(spec: PlodCivicSpec, b: MapBuilding): (frame: PlaceFrame) => FloorFixtures[] {
  return (frame) => {
    const br = createPlanBridge(frame, undefined, b);
    br.paveFootprint(MAT.cocciopesto);
    const f = br.metreFrame(spec.at, br.yGround, spec.yaw);
    for (const space of spec.spaces) furnishPlodSpace(f, space);
    return br.finish();
  };
}

/** Single open space for 0/1-room or unexcavated Pompeii civic parcels (zero filler partitions; labelled reconstructed). */
export function openReconstructedCivicFixtures(b: MapBuilding, unexcavatedPrecinct: boolean): (frame: PlaceFrame) => FloorFixtures[] {
  return (frame) => {
    const br = createPlanBridge(frame, undefined, b);
    br.paveFootprint(unexcavatedPrecinct ? MAT.tuff : MAT.travertine);
    const lf = landmarkFrame(b.rings[0] ?? []);
    const f = br.metreFrame([lf.cx, lf.cz], br.yGround, lf.yaw);
    const uSpan = f.spanU(0, 0.7) ?? [-Math.max(1.2, lf.halfU * M - 0.8), Math.max(1.2, lf.halfU * M - 0.8)];
    const vSpan = f.spanV(0, 0.7) ?? [-Math.max(1.2, lf.halfV * M - 0.8), Math.max(1.2, lf.halfV * M - 0.8)];
    const uMid = (uSpan[0] + uSpan[1]) / 2, vMid = (vSpan[0] + vSpan[1]) / 2;
    const len = uSpan[1] - uSpan[0], wid = vSpan[1] - vSpan[0];
    if (unexcavatedPrecinct) {
      // [reconstructed] Open unexcavated precinct enclosure with simple stone bench and boundary marker (zero grid walls).
      if (len >= 4.0) f.box(uMid, vMid - Math.min(3.5, wid * 0.2), 0.04, Math.min(4.2, len * 0.25), 0.65, 0.48, MAT.travertine);
      f.box(uMid, vMid, 0.04, 1.1, 1.1, 0.85, MAT.limestone);
    } else {
      // [reconstructed] Open single-room civic hall with stone bench, timber table and bronze brazier (zero filler walls).
      if (len >= 2.2 && wid >= 2.2) {
        f.box(uMid, vMid - Math.min(1.2, wid * 0.24), 0.04, Math.min(2.4, len * 0.42), 0.52, 0.44, MAT.travertine);
        f.box(uMid, vMid + Math.min(0.9, wid * 0.18), 0.04, Math.min(1.8, len * 0.34), 0.78, 0.74, MAT.wood);
      }
      drawBronzeBrazier(f, uMid - Math.min(1.4, len * 0.26), vMid, 0.04);
    }
    return br.finish();
  };
}
