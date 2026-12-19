// AD 79 P-LOD open-floor interiors for Pompeii public baths:
// Stabian Baths (VII.1.8), Forum Baths (VII.5.2), Central Baths (IX.4.5, unfinished in AD 79),
// and Palaestra Baths / Balneae et palaestra (VIII.2.23).
// Sources: P-LOD space.ttl (CC BY); Mau 1899 (PD) ch. XXVII-XXIX; forum-district-materials.json.
import {
  toPlan, type CitySolids, type FloorFixtures, type PlaceFrame, type Point2,
} from "../../../shared/layout/index.ts";
import { bathRoom, type BathRoom } from "./ancient-baths.ts";
import { ancientColumnRow, ancientPedimentRoof, subRect } from "./ancient-orders.ts";
import { landmarkBaseY, landmarkFrame, lathe, prism, retainingPlinth, type LandmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { forumPoint, forumYaw } from "./pompeii-forum-frame.ts";
import { inscribedRect } from "./pompeii-landmark-district.ts";
import {
  createWorkBridge, drawApodyteriumNiches, drawConstructionSupplies, drawHypocaustPilaeGrid,
  drawNatatioPool, drawPraefurniumCore, localAt, newSolids, type WorkBridge,
} from "./pompeii-work-leisure-kit.ts";
import { POMPEII_LM as C, POMPEII_LOOK as LOOK } from "./skin-pompeii-landmarks.ts";

export const STABIAN_BATH_YAW = -32.0 * Math.PI / 180;
const STABIAN_ROOM_YAW = STABIAN_BATH_YAW + Math.PI / 2;
const STABIAN_WEST_YAW = -107.2 * Math.PI / 180;
const CENTRAL_YAW = -34.5 * Math.PI / 180;
const PAL_BATH_YAW = -21.6 * Math.PI / 180;

// Attested P-LOD spaces for Stabian Baths (urn:p-lod:id:r7-i1-p8).
export const stabianBathSuite: readonly BathRoom[] = [
  { kind: "apodyterium", centre: [-26.75, 47.08], width: 6.0, length: 10.6, yaw: STABIAN_ROOM_YAW },
  { kind: "frigidarium", centre: [-31.86, 46.56], width: 6.2, length: 6.2, yaw: STABIAN_ROOM_YAW },
  { kind: "tepidarium", centre: [-28.39, 44.26], width: 6.4, length: 11.4, yaw: STABIAN_ROOM_YAW },
  { kind: "caldarium", centre: [-31.39, 42.14], width: 6.2, length: 14.8, yaw: STABIAN_ROOM_YAW },
  { kind: "caldarium", centre: [-30.65, 38.05], width: 4.2, length: 8.2, yaw: STABIAN_ROOM_YAW },
  { kind: "tepidarium", centre: [-34.60, 37.55], width: 4.2, length: 8.6, yaw: STABIAN_ROOM_YAW },
  { kind: "apodyterium", centre: [-40.49, 36.09], width: 4.8, length: 13.4, yaw: STABIAN_ROOM_YAW },
];

// Attested P-LOD spaces for Forum Baths (urn:p-lod:id:r7-i5-p2) men's suite (B-E) and women's suite (f, g, h/l).
export const forumMensRooms: readonly BathRoom[] = [
  { kind: "apodyterium", centre: forumPoint(-10, -126.85), width: 6.7, length: 11.35, yaw: forumYaw },
  { kind: "frigidarium", centre: forumPoint(-11.65, -117.7), width: 5.7, length: 5.7, yaw: forumYaw },
  { kind: "tepidarium", centre: forumPoint(-17.3, -126), width: 5.22, length: 9.84, yaw: forumYaw },
  { kind: "caldarium", centre: forumPoint(-23.6, -123.3), width: 5.48, length: 15.36, yaw: forumYaw - 0.037 },
];

const forumWomensRooms: readonly (BathRoom & { label: string })[] = [
  { kind: "caldarium", centre: forumPoint(-34.3, -132.5), width: 5.0, length: 9.2, yaw: forumYaw, label: "Women's Caldarium" },
  { kind: "tepidarium", centre: forumPoint(-37.0, -123.2), width: 5.4, length: 6.6, yaw: forumYaw, label: "Women's Tepidarium" },
  { kind: "apodyterium", centre: forumPoint(-40.4, -131.5), width: 3.9, length: 8.0, yaw: forumYaw, label: "Women's Apodyterium" },
];

const STABIAN_COURT: readonly Point2[] = [
  [-45.8, 44.1], [-39.9, 39.4], [-33.0, 50.8], [-41.3, 56.1], [-43.1, 51.7],
];

const STABIAN_PORTICO_RUNS: readonly [Point2, Point2, number][] = [
  [[-39.8, 39.4], [-32.9, 50.6], 12],
  [[-41.2, 56.1], [-32.9, 50.8], 9],
  [[-43.5, 41.3], [-39.9, 39.2], 5],
];

function drawSuiteRoom(
  br: WorkBridge, m: CitySolids, room: BathRoom, labels: FloorFixtures["labels"], label: string,
): void {
  const [px, , pz] = toPlan(br.frame, [room.centre[0], 0, room.centre[1]]);
  const centre: Point2 = [px - br.frame.x, pz - br.frame.z];
  bathRoom(m, { ...room, centre, yaw: room.yaw - br.frame.yaw }, br.yGround + 0.005, LOOK);
  if (room.kind === "apodyterium") {
    drawApodyteriumNiches(br, m, room.centre[0], room.centre[1], room.yaw, room.width, room.length);
  }
  labels.push({ name: label, at: [centre[0], br.yGround + 1.15, centre[1]] });
}

/** Stabian Baths (VII.1.8, r7-i1-p8): men's & women's suites, praefurnium/hypocaust, palaestra, natatio & hip baths. */
export function stabianBathCutaway(map: CityMap, b: MapBuilding): (frame: PlaceFrame) => FloorFixtures[] {
  const outer = b.rings[0] ?? [];
  return (frame) => {
    const m = newSolids(), labels: FloorFixtures["labels"] = [];
    const br = createWorkBridge(frame, map, b);
    br.pave(m, outer, C.travertine, 0);
    // [excavated] Open sandy palaestra court (space c), 3-sided Doric colonnade (space b) and open-air natatio (space d).
    br.pave(m, STABIAN_COURT, C.arenaSand, 0.04, 0.98);
    for (const [a, c, count] of STABIAN_PORTICO_RUNS) {
      br.colRow(m, a, c, count, 3.2, 0.28, "doric", C.limestone, C.marbleShade, 0.02);
    }
    drawNatatioPool(br, m, -45.60, 49.54, STABIAN_WEST_YAW, 13.4, 6.8, true);
    labels.push({ name: "Natatio", at: br.pt([-45.60, 49.54], 1.2) });
    labels.push({ name: "Palaestra", at: br.pt([-39.6, 47.4], 1.2) });

    // [excavated] West swimming-wing nymphaeum & dressing halls (spaces e/f, g) with stone benches and niches.
    for (const [wx, wz, ww, wl] of [[-43.6, 55.6, 10.0, 5.8], [-47.0, 45.65, 4.0, 5.2]] as const) {
      br.box(m, wx, wz, ww, 0.06, wl, STABIAN_WEST_YAW, C.marbleShade, 0.02);
      const [bx, bz] = localAt(wx, wz, STABIAN_WEST_YAW, 0, -wl * 0.38);
      br.box(m, bx, bz, ww * 0.72, 0.46, 0.52, STABIAN_WEST_YAW, C.marble, 0.06);
    }
    // [excavated] NW individual hip-bath cubicles (spaces n5/j/k; Mau 1899 ch. XXVII).
    for (let i = 0; i < 4; i++) {
      const [hx, hz] = localAt(-47.6, 38.4, STABIAN_BATH_YAW, -4.8 + i * 3.2, 0);
      br.box(m, hx, hz, 2.2, 0.62, 1.4, STABIAN_BATH_YAW, C.plaster, 0.04);
      br.box(m, hx, hz, 1.7, 0.12, 0.95, STABIAN_BATH_YAW, C.water, 0.56);
    }
    labels.push({ name: "Hip Baths (Destrictarium)", at: br.pt([-47.6, 38.4], 1.2) });

    // [excavated] Men's bath suite (spaces 2, 4, 3, 5) and women's bath suite (spaces 9, 10, 11).
    const suiteLabels = [
      "Apodyterium", "Frigidarium", "Tepidarium", "Caldarium",
      "Women's Caldarium", "Women's Tepidarium", "Women's Apodyterium",
    ] as const;
    stabianBathSuite.forEach((rm, idx) => drawSuiteRoom(br, m, rm, labels, suiteLabels[idx]!));

    // [excavated] Women's apodyterium cold immersion basin at west end of space 11 (Mau 1899 ch. XXVII).
    const [wcx, wcz] = localAt(-40.49, 36.09, STABIAN_ROOM_YAW, 0, 4.9);
    br.box(m, wcx, wcz, 3.6, 0.52, 2.1, STABIAN_ROOM_YAW, C.marble, 0.04);
    br.box(m, wcx, wcz, 3.0, 0.08, 1.55, STABIAN_ROOM_YAW, C.water, 0.48);

    // [excavated] Central Praefurnium & Hypocaust core (spaces 6, 7, 8) between men's & women's caldaria.
    const [px, pz] = [-33.6, 39.8];
    br.box(m, px, pz, 5.8, 0.06, 4.2, STABIAN_BATH_YAW, C.brickDark, 0.02);
    drawPraefurniumCore(br, m, px, pz, STABIAN_BATH_YAW, 5.2, 3.6, false);
    const [hx, hz] = localAt(px, pz, STABIAN_BATH_YAW, 3.2, -0.4);
    drawHypocaustPilaeGrid(br, m, hx, hz, STABIAN_BATH_YAW, 2.8, 2.8, 0.55);
    labels.push({ name: "Praefurnium & Hypocaust", at: br.pt([px, pz], 1.35) });

    // [excavated] Via dell'Abbondanza entrance vestibule (space a) with attendant bench & oil amphorae.
    br.box(m, -32.8, 54.2, 4.2, 0.06, 3.6, STABIAN_BATH_YAW, C.marble, 0.03);
    br.box(m, -33.4, 53.9, 1.8, 0.46, 0.5, STABIAN_BATH_YAW, C.travertine, 0.06);
    return [{ faces: m.faces, labels }];
  };
}

/** Forum Baths (VII.5.2, r7-i5-p2): men's suite (B-E) with telamones, palaestra G, praefurnium & women's suite. */
export function forumBathCutaway(map: CityMap, b: MapBuilding): (frame: PlaceFrame) => FloorFixtures[] {
  const outer = b.rings[0] ?? [];
  return (frame) => {
    const m = newSolids(), labels: FloorFixtures["labels"] = [];
    const br = createWorkBridge(frame, map, b);
    br.pave(m, outer, C.travertine, 0);

    // [excavated] Men's four vaulted halls (spaces B, C, D, E) at exact surveyed P-LOD positions.
    for (const rm of forumMensRooms) {
      drawSuiteRoom(br, m, rm, labels, rm.kind[0]!.toUpperCase() + rm.kind.slice(1));
    }

    // [excavated] Men's colonnaded Palaestra court G matching drawForumBaths exterior.
    const [gx, gz] = forumPoint(-17.4, -105.8);
    br.box(m, gx, gz, 14.0, 0.05, 11.0, forumYaw, C.arenaSand, 0.03);
    for (const side of [-1, 1] as const) {
      const a = forumPoint(-17.4 + side * 7.3, -105.8 - 7.0);
      const c = forumPoint(-17.4 + side * 7.3, -105.8 + 7.0);
      br.colRow(m, a, c, 6, 3.1, 0.28, "doric", C.limestone, C.marbleShade, 0.02);
      const [bx, bz] = forumPoint(-17.4 + side * 8.6, -105.8);
      br.box(m, bx, bz, 0.52, 0.44, 5.2, forumYaw, C.marble, 0.04);
    }
    br.colRow(m, forumPoint(-22.8, -101.0), forumPoint(-12.0, -101.0), 5, 3.1, 0.28, "doric", C.limestone, C.marbleShade, 0.02);
    labels.push({ name: "Palaestra", at: br.pt([gx, gz], 1.2) });

    // [excavated] Central Praefurnium & Hypocaust boiler chamber (spaces d/j/luppercase; Mau 1899 ch. XXVIII).
    const [px, pz] = forumPoint(-29.2, -122.4);
    br.box(m, px, pz, 4.2, 0.06, 6.0, forumYaw, C.brickDark, 0.02);
    drawPraefurniumCore(br, m, px, pz, forumYaw + Math.PI / 2, 4.8, 3.2, false);
    const [hpx, hpz] = forumPoint(-29.2, -126.8);
    drawHypocaustPilaeGrid(br, m, hpx, hpz, forumYaw, 2.4, 2.4, 0.55);
    labels.push({ name: "Praefurnium & Hypocaust", at: br.pt([px, pz], 1.35) });

    // [excavated] Women's bath suite (spaces f, g, h/l) along Via delle Terme.
    for (const rm of forumWomensRooms) {
      drawSuiteRoom(br, m, rm, labels, rm.label);
    }
    const [wpx, wpz] = forumPoint(-40.5, -135.2);
    br.box(m, wpx, wpz, 3.4, 0.52, 2.6, forumYaw, C.marble, 0.04);
    br.box(m, wpx, wpz, 2.8, 0.08, 2.0, forumYaw, C.water, 0.48);

    return [{ faces: m.faces, labels }];
  };
}

const boxAt = (m: CitySolids, f: LandmarkFrame, u: number, y: number, v: number, l: number, h: number, w: number, col: string): void => {
  const [x, z] = f.at(u, v);
  m.box(x, y, z, l, h, w, col, f.yaw);
};

/** Central Baths (IX.4.5, r9-i4-p5) exterior: shown UNFINISHED in AD 79 (bare brick, dry natatio, stacked drums). */
export function drawCentralBathsUnfinished(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  prism(m, outer, base, base + 0.12, C.tuff, C.travertine);
  const y = base + 0.12;
  const { cu, cv, len, wid } = inscribedRect(f, outer, 0.35);
  const eastSign = f.u[0] >= 0 ? 1 : -1;
  const palU = cu - eastSign * len * 0.2, palLen = len * 0.54, palW = wid * 0.72;
  // Unfinished construction yard & dry unlined natatio excavation pit (no water in AD 79; Mau 1899 ch. XXIX).
  boxAt(m, f, palU, y, cv, palLen, 0.04, palW, C.sandDark);
  boxAt(m, f, palU - eastSign * palLen * 0.06, y + 0.04, cv, palLen * 0.34, 0.14, palW * 0.38, C.tuffDark);
  boxAt(m, f, palU - eastSign * palLen * 0.06, y + 0.16, cv, palLen * 0.29, 0.03, palW * 0.32, C.arenaSand);
  // Stacked white marble column drums and travertine blocks awaiting assembly in the unfinished palaestra.
  for (let i = 0; i < 4; i++) {
    const [dx, dz] = f.at(palU + eastSign * (palLen * 0.18 + i * 0.62), cv - palW * 0.22);
    lathe(m, dx, dz, [[0.18, y + 0.04], [0.18, y + 0.38], [0, y + 0.38]], 10, C.marble);
  }
  boxAt(m, f, palU + eastSign * palLen * 0.22, y + 0.04, cv + palW * 0.22, 1.4, 0.3, 0.7, C.travertine);
  // Unfinished brick perimeter tabernae along Via Stabiana & flanks (bare opus latericium, partial portico columns).
  const tabD = Math.min(2.2, wid * 0.13), tabH = 2.15;
  boxAt(m, f, cu - eastSign * (len / 2 - tabD / 2), y, cv, tabD, tabH, wid * 0.94, C.brick);
  boxAt(m, f, cu - eastSign * (len / 2 - tabD / 2), y + tabH, cv, tabD + 0.08, 0.18, wid * 0.96, C.brickDark);
  const sideU0 = cu - eastSign * (len / 2), sideLen = Math.min(palLen + tabD, len * 0.62);
  const sideU = sideU0 + eastSign * (sideLen / 2);
  for (const side of [-1, 1] as const) {
    boxAt(m, f, sideU, y, cv + side * (wid / 2 - tabD / 2), sideLen, tabH, tabD, C.brick);
    ancientColumnRow(m, f.at(palU - palLen * 0.35, cv + side * (wid / 2 - tabD - 0.32)),
      f.at(palU + palLen * 0.05, cv + side * (wid / 2 - tabD - 0.32)), 4, y, tabH * 0.85, 0.14, "doric", C.travertine, C.marble, f.yaw);
  }
  // East bath wing in bare unplastered opus latericium brick: northern bay roofed, southern caldarium open with timber trusses.
  const bathU = cu + eastSign * len * 0.17, bathLen = len * 0.30, suiteH = 3.45;
  boxAt(m, f, bathU, y, cv, bathLen, 0.65, wid * 0.86, C.brickDark);
  boxAt(m, f, bathU, y + 0.65, cv, bathLen, suiteH - 0.65, wid * 0.86, C.brick);
  // Partial terracotta pitched roof over north half (leaving south caldarium visibly open/unfinished).
  const northV = cv - wid * 0.21, northW = wid * 0.44;
  const top = ancientPedimentRoof(m, subRect(f, bathU - bathLen / 2, bathU + bathLen / 2, northV - northW / 2, northV + northW / 2),
    y + suiteH, 0.85, { roof: C.terracotta, rib: C.terracottaDark, gable: C.brick, tympanum: C.brickDark });
  // Exposed timber roof rafters & scaffolding across the unroofed southern caldarium bay.
  for (let i = 0; i < 4; i++) {
    boxAt(m, f, bathU, y + suiteH - 0.08, cv + wid * (0.08 + i * 0.095), bathLen * 0.92, 0.14, 0.16, C.timber);
  }
  // Bare brick circular laconicum rotunda (space 11) in its own east bay clear of the gable roof.
  const lr = Math.min(1.4, wid * 0.09);
  const [lx, lz] = f.at(bathU + eastSign * (bathLen / 2 + lr + 0.32), cv - wid * 0.04);
  lathe(m, lx, lz, [[lr, y], [lr, y + 0.65]], 14, C.brickDark);
  lathe(m, lx, lz, [[lr, y + 0.65], [lr, y + 2.85]], 14, C.brick);
  lathe(m, lx, lz, [[lr * 1.04, y + 2.85], [lr * 0.9, y + 3.25], [lr * 0.52, y + 3.68], [0, y + 3.98]], 14, C.terracottaDark);
  boxAt(m, f, cu + eastSign * (len / 2 - 0.22), y, cv, 0.42, 2.1, wid * 0.9, C.brick);
  return Math.max(top, y + 4.1);
}

/** Central Baths (IX.4.5, r9-i4-p5) cutaway: unfinished AD 79 masonry, exposed hypocaust pilae & dry natatio. */
export function centralBathsCutaway(map: CityMap, b: MapBuilding): (frame: PlaceFrame) => FloorFixtures[] {
  const outer = b.rings[0] ?? [];
  return (frame) => {
    const m = newSolids(), labels: FloorFixtures["labels"] = [];
    const br = createWorkBridge(frame, map, b);
    br.pave(m, outer, C.sandDark, 0);

    // [excavated] Great Palaestra (space 2): dry excavated natatio pit, stacked marble column drums & scaffolding.
    drawNatatioPool(br, m, -66.5, -25.8, CENTRAL_YAW, 15.0, 8.6, false);
    drawConstructionSupplies(br, m, -63.0, -21.2, CENTRAL_YAW);
    drawConstructionSupplies(br, m, -67.8, -30.5, CENTRAL_YAW + Math.PI / 2);
    labels.push({ name: "Palaestra (Unfinished in AD 79)", at: br.pt([-64.6, -26.8], 1.2) });
    labels.push({ name: "Dry Natatio Pit (Unfinished)", at: br.pt([-66.5, -25.8], 1.1) });

    // [excavated] Unfinished Apodyterium (space 8) and Frigidarium (space 9): bare opus latericium brick walls & dry pool pit.
    const drawBrickShell = (cx: number, cz: number, wM: number, lM: number, yaw: number): void => {
      br.box(m, cx, cz, wM, 0.05, lM, yaw, C.tuff, 0.02);
      for (const s of [-1, 1] as const) {
        const [wx, wz] = localAt(cx, cz, yaw, s * (wM * 0.5 - 0.22), 0);
        br.box(m, wx, wz, 0.42, 1.85, lM - 1.8, yaw, C.brick, 0.04);
      }
    };
    drawBrickShell(-53.24, -22.82, 14.8, 7.6, CENTRAL_YAW);
    drawApodyteriumNiches(br, m, -53.24, -22.82, CENTRAL_YAW + Math.PI / 2, 7.4, 14.0);
    labels.push({ name: "Apodyterium (Unfinished)", at: br.pt([-53.24, -22.82], 1.3) });

    drawBrickShell(-56.44, -24.90, 16.2, 10.6, CENTRAL_YAW);
    drawNatatioPool(br, m, -56.44, -24.90, CENTRAL_YAW, 7.6, 5.4, false);
    labels.push({ name: "Frigidarium Basin (Unfinished)", at: br.pt([-56.44, -24.90], 1.3) });

    // [excavated] Unfinished Tepidarium (space 10): exposed brick hypocaust pilae pillars (suspensurae unlaid).
    drawBrickShell(-60.61, -27.72, 13.0, 7.4, CENTRAL_YAW);
    drawHypocaustPilaeGrid(br, m, -60.61, -27.72, CENTRAL_YAW, 11.4, 6.2, 0.65);
    labels.push({ name: "Tepidarium (Exposed Hypocaust)", at: br.pt([-60.61, -27.72], 1.3) });

    // [excavated] Circular Laconicum (space 11): bare brick rotunda with exposed hypocaust pilae.
    br.oval(m, -55.62, -30.76, 3.6, 3.6, C.brickDark, 0.04, 16);
    for (let i = 0; i < 12; i++) {
      if (i === 0 || i === 6) continue;
      const a = (i * Math.PI * 2) / 12;
      const [wx, wz] = localAt(-55.62, -30.76, 0, Math.cos(a) * 3.4, Math.sin(a) * 3.4);
      br.box(m, wx, wz, 0.42, 1.9, 1.4, a, C.brick, 0.04);
    }
    drawHypocaustPilaeGrid(br, m, -55.62, -30.76, CENTRAL_YAW, 4.4, 4.4, 0.65);
    labels.push({ name: "Laconicum (Unfinished)", at: br.pt([-55.62, -30.76], 1.35) });

    // [excavated] Grand Caldarium (space 12): bare brick walls, 3 dry recessed alveus bays & exposed hypocaust pilae.
    drawBrickShell(-62.79, -31.06, 16.8, 9.2, CENTRAL_YAW);
    drawHypocaustPilaeGrid(br, m, -62.79, -31.06, CENTRAL_YAW, 14.0, 6.6, 0.68);
    for (const uOff of [-5.2, 0, 5.2]) {
      const [ax, az] = localAt(-62.79, -31.06, CENTRAL_YAW, uOff, -3.5);
      br.box(m, ax, az, 3.6, 0.72, 1.9, CENTRAL_YAW, C.brickDark, 0.04);
    }
    labels.push({ name: "Caldarium (Exposed Hypocaust)", at: br.pt([-62.79, -31.06], 1.35) });

    // [excavated] Unfinished Praefurnium furnace hall (space 13) & brick/tile construction yard (space 20).
    drawPraefurniumCore(br, m, -65.07, -34.41, CENTRAL_YAW, 7.2, 5.4, true);
    labels.push({ name: "Praefurnium (Unfinished)", at: br.pt([-65.07, -34.41], 1.3) });
    drawConstructionSupplies(br, m, -53.63, -31.96, CENTRAL_YAW);

    return [{ faces: m.faces, labels }];
  };
}

/** Palaestra Baths / Balneae et palaestra (VIII.2.23, r8-i2-p23): P-LOD palaestra, bath suite & praefurnium. */
export function palaestraBathsCutaway(map: CityMap, b: MapBuilding): (frame: PlaceFrame) => FloorFixtures[] {
  const outer = b.rings[0] ?? [];
  return (frame) => {
    const m = newSolids(), labels: FloorFixtures["labels"] = [];
    const br = createWorkBridge(frame, map, b);
    br.pave(m, outer, C.travertine, 0);

    // [excavated] North colonnaded Palaestra court (spaces f, fprime).
    br.box(m, -90.6, 129.1, 10.6, 0.05, 8.2, PAL_BATH_YAW, C.arenaSand, 0.03);
    for (const side of [-1, 1] as const) {
      const a = localAt(-90.6, 129.1, PAL_BATH_YAW, -4.6, side * 4.4);
      const c = localAt(-90.6, 129.1, PAL_BATH_YAW, 4.6, side * 4.4);
      br.colRow(m, a, c, 5, 3.0, 0.26, "doric", C.limestone, C.marbleShade, 0.02);
    }
    labels.push({ name: "Palaestra", at: br.pt([-90.6, 129.1], 1.2) });

    // [excavated] Terraced southern bath suite (spaces c/b apodyterium, o frigidarium, n tepidarium, m caldarium).
    const rooms: readonly (BathRoom & { label: string })[] = [
      { kind: "apodyterium", centre: [-90.9, 125.1], width: 4.0, length: 6.4, yaw: PAL_BATH_YAW + Math.PI / 2, label: "Apodyterium" },
      { kind: "frigidarium", centre: [-91.37, 133.46], width: 5.4, length: 5.4, yaw: PAL_BATH_YAW, label: "Frigidarium" },
      { kind: "tepidarium", centre: [-87.45, 132.32], width: 4.8, length: 6.4, yaw: PAL_BATH_YAW + Math.PI / 2, label: "Tepidarium" },
      { kind: "caldarium", centre: [-84.43, 132.10], width: 5.2, length: 8.8, yaw: PAL_BATH_YAW + Math.PI / 2, label: "Caldarium" },
    ];
    for (const rm of rooms) drawSuiteRoom(br, m, rm, labels, rm.label);

    // [excavated] Praefurnium & hypocaust service core (spaces l, 5-8).
    drawPraefurniumCore(br, m, -86.54, 128.73, PAL_BATH_YAW, 4.2, 3.0, false);
    labels.push({ name: "Praefurnium & Hypocaust", at: br.pt([-86.54, 128.73], 1.3) });

    return [{ faces: m.faces, labels }];
  };
}
