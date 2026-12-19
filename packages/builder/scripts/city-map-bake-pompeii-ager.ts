// Bakes attested AD 79 ager Pompeianus countryside features at their real WGS84 coordinates:
// - Extra-mural consular roads exiting all seven gates (Via dei Sepolcri, Via Vesuviana, Via Nolana,
//   Via Sarnensis, Via Nuceria, Via Stabiana to the Sarno port, Via Marina to the shore)
// - Funerary necropoleis lining Via dei Sepolcri (Porta di Ercolano) and the Nuceria gate road
// - Attested suburban and Vesuvian villas (Villa of Diomedes, Villa of the Mysteries, Villa of Cicero,
//   Boscoreale Villa Regina, Villa of P. Fannius Synistor, Villa della Pisanella, Numerius Popidius Florus,
//   Villa of Poppaea at Oplontis, Villa of Agrippa Postumus at Boscotrecase) plus villae rusticae farmsteads
// - Sarno River Port (Pagus Maritimus / Bottaro) with stone quays, timber jetties, horrea and river barges
// - Centuriated vineyard trellis rows, olive orchards and cypress windbreaks scaled by distance for low GPU cost
import { CITY_UNIT, type CityProjection } from "@noopolis/model";
import type { CityHorizonFeaturesFile } from "../src/worlds/engines/street/layout/city-map-format.ts";
import type { BakedBuilding, BakedWay, P } from "./city-map-bake-pompeii-data.ts";
import {
  POMPEII_GATE_SPECS, buildGateAlignedWayPoints, buildGateNecropolisBranches,
  findOutermostGateStreetVertex, inSurveyedTombZone,
} from "./city-map-bake-pompeii-gates.ts";

type LatLon = readonly [number, number];
type Pt = readonly [number, number];

// Item kinds matching city-backdrop-horizon-features.ts:
// 0=villa, 1=peristyle, 2=tomb, 3=port/horrea, 4=barge, 5=vine-row, 6=olive-tree, 7=cypress
const K_VILLA = 0, K_PERISTYLE = 1, K_TOMB = 2, K_PORT = 3, K_BARGE = 4, K_VINE = 5, K_OLIVE = 6, K_CYPRESS = 7;

const ROAD_LINES: readonly { gateId?: string; widthM: number; pts: readonly LatLon[] }[] = [
  // Via dei Sepolcri (Road of the Tombs): Porta di Ercolano NW past Diomedes & Mysteries toward Oplontis/Herculaneum.
  { gateId: "porta-ercolano", widthM: 7.0, pts: [[40.75183, 14.48111], [40.75215, 14.4796], [40.75275, 14.4780], [40.7539, 14.4762], [40.7565, 14.4685], [40.7595, 14.4585], [40.7640, 14.4480]] },
  // Via Vesuviana: Porta Vesuvio NNW toward Boscoreale villas and the Vesuvian foothills.
  { gateId: "porta-vesuvio", widthM: 6.5, pts: [[40.75338, 14.48410], [40.7565, 14.4832], [40.7615, 14.4818], [40.7675, 14.4795], [40.7735, 14.4780], [40.7810, 14.4740], [40.7890, 14.4680]] },
  // Via Nolana: Porta Nola NE across the northern ager toward Nola.
  { gateId: "porta-nola", widthM: 6.2, pts: [[40.75372, 14.49080], [40.7568, 14.4935], [40.7625, 14.4985], [40.7700, 14.5060], [40.7785, 14.5150]] },
  // Via Sarnensis: Porta Sarno E across the eastern plain.
  { gateId: "porta-sarno", widthM: 5.5, pts: [[40.75281, 14.49442], [40.7535, 14.5015], [40.7545, 14.5120], [40.7555, 14.5250]] },
  // Via Nuceria: Porta Nocera SE/E through the Nuceria Gate Necropolis toward Nuceria Alfaterna.
  { gateId: "porta-nocera", widthM: 6.5, pts: [[40.74951, 14.49344], [40.7486, 14.4965], [40.7472, 14.5030], [40.7455, 14.5140], [40.7435, 14.5280]] },
  // Via Stabiana south: Porta di Stabia S straight to the Sarno River Port (Bottaro) and Stabiae road.
  { gateId: "porta-stabia", widthM: 7.2, pts: [[40.74833, 14.48996], [40.7455, 14.4882], [40.7422, 14.4864], [40.7396, 14.4852]] },
  // Via Marina: Porta Marina SW down the volcanic escarpment toward the Bay of Naples shore & port branch.
  { gateId: "porta-marina", widthM: 6.0, pts: [[40.74851, 14.48308], [40.7468, 14.4805], [40.7448, 14.4775], [40.7425, 14.4762]] },
  // Cross-ager rural decumanus linking Villa of the Mysteries, Boscoreale (Villa Regina / Fannius Synistor) and Via Nolana.
  { widthM: 4.5, pts: [[40.7536, 14.4774], [40.7590, 14.4755], [40.7664, 14.4728], [40.7717, 14.4776], [40.7736, 14.4820], [40.7685, 14.4885], [40.7625, 14.4985]] },
  // Upper foothill trackway linking Boscotrecase (Agrippa Postumus) and Boscoreale villas.
  { widthM: 4.0, pts: [[40.7785, 14.4620], [40.7755, 14.4710], [40.7717, 14.4776], [40.7755, 14.4900]] },
];

// Attested suburban & Boscoreale / Vesuvian villas at their real WGS84 locations.
const ATTESTED_VILLAS: readonly { lat: number; lon: number; wM: number; dM: number; hM: number; yawDeg: number; kind: number }[] = [
  // Immediate NW suburb along Via dei Sepolcri
  { lat: 40.75155, lon: 14.47935, wM: 32, dM: 24, hM: 7.2, yawDeg: -28, kind: K_PERISTYLE }, // Villa of Cicero
  { lat: 40.75235, lon: 14.47825, wM: 46, dM: 38, hM: 8.4, yawDeg: -34, kind: K_PERISTYLE }, // Villa of Diomedes
  { lat: 40.75365, lon: 14.47735, wM: 56, dM: 52, hM: 8.6, yawDeg: -16, kind: K_PERISTYLE }, // Villa of the Mysteries
  // Boscoreale & northern ager Pompeianus villas
  { lat: 40.76640, lon: 14.47280, wM: 38, dM: 30, hM: 7.5, yawDeg: 14, kind: K_PERISTYLE },  // Villa Regina (Boscoreale)
  { lat: 40.77170, lon: 14.47760, wM: 54, dM: 42, hM: 8.8, yawDeg: 12, kind: K_PERISTYLE },  // Villa of P. Fannius Synistor
  { lat: 40.77360, lon: 14.48200, wM: 44, dM: 34, hM: 8.0, yawDeg: 18, kind: K_PERISTYLE },  // Villa della Pisanella
  { lat: 40.76850, lon: 14.48850, wM: 36, dM: 28, hM: 7.4, yawDeg: -12, kind: K_PERISTYLE }, // Villa of Numerius Popidius Florus
  { lat: 40.75740, lon: 14.45220, wM: 64, dM: 42, hM: 9.0, yawDeg: -22, kind: K_PERISTYLE }, // Villa of Poppaea (Oplontis)
  { lat: 40.77850, lon: 14.46200, wM: 48, dM: 36, hM: 8.2, yawDeg: -15, kind: K_PERISTYLE }, // Villa of Agrippa Postumus (Boscotrecase)
  { lat: 40.76180, lon: 14.48650, wM: 34, dM: 26, hM: 7.2, yawDeg: 14, kind: K_PERISTYLE },  // Villa of Civita Giuliana / N ager
  { lat: 40.75680, lon: 14.47950, wM: 36, dM: 28, hM: 7.4, yawDeg: -18, kind: K_PERISTYLE }, // Villa of Civita Giuliana (chariot villa)
  { lat: 40.76420, lon: 14.49620, wM: 34, dM: 26, hM: 7.2, yawDeg: 22, kind: K_PERISTYLE },  // Villa rustica near Via Nolana
];

// Scattered villae rusticae farmsteads across the centuriated ager Pompeianus and lower Vesuvian foothills.
const FARMSTEADS: readonly LatLon[] = [
  [40.7562, 14.4862], [40.7585, 14.4820], [40.7595, 14.4910], [40.7608, 14.4745],
  [40.7625, 14.4690], [40.7638, 14.4790], [40.7652, 14.4848], [40.7668, 14.4935],
  [40.7695, 14.4685], [40.7705, 14.4840], [40.7725, 14.4915], [40.7748, 14.4730],
  [40.7765, 14.4855], [40.7795, 14.4765], [40.7815, 14.4680], [40.7830, 14.4825],
  [40.7845, 14.4715], [40.7860, 14.4615], [40.7765, 14.4550], [40.7680, 14.4605],
  [40.7620, 14.4615], [40.7580, 14.4645], [40.7548, 14.4985], [40.7585, 14.5025],
  [40.7515, 14.5020], [40.7490, 14.5045], [40.7455, 14.4955], [40.7445, 14.4810],
  [40.7555, 14.4715], [40.7605, 14.4840], [40.7688, 14.4755], [40.7755, 14.4655],
];

function hash01(i: number): number {
  const s = Math.sin(i * 91.37 + 17.13) * 43758.5453;
  return s - Math.floor(s);
}

export function bakePompeiiAgerFeatures(
  proj: CityProjection,
  isBuildableLand: (x: number, z: number) => boolean,
): CityHorizonFeaturesFile {
  const roads: number[][] = [];
  const parcels: number[] = [];
  const items: number[] = [];

  const pushItem = (x: number, z: number, wM: number, dM: number, hM: number, yawRad: number, kind: number): void => {
    items.push(
      Math.round(x),
      Math.round(z),
      Math.max(4, Math.round((wM / CITY_UNIT) * 10)),
      Math.max(4, Math.round((dM / CITY_UNIT) * 10)),
      Math.max(4, Math.round((hM / CITY_UNIT) * 10)),
      Math.round(yawRad * 100),
      kind,
    );
  };

  // 1. Extra-mural consular roads & rural trackways.
  for (const road of ROAD_LINES) {
    const line: number[] = [Math.round((road.widthM / CITY_UNIT) * 10)];
    for (const [lat, lon] of road.pts) {
      const [x, z] = proj.project(lat, lon);
      line.push(Math.round(x), Math.round(z));
    }
    roads.push(line);
  }

  // Helper to line a road segment with funerary tombs and columnar cypresses on both sides.
  const lineNecropolis = (aLL: LatLon, bLL: LatLon, count: number, offsetM: number, seed: number): void => {
    const [ax, az] = proj.project(aLL[0], aLL[1]);
    const [bx, bz] = proj.project(bLL[0], bLL[1]);
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1;
    const yaw = Math.atan2(dz, dx);
    const nx = -dz / len, nz = dx / len;
    const offU = offsetM / CITY_UNIT;
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const side = i % 2 === 0 ? 1 : -1;
      const tx = ax + dx * t + nx * offU * side;
      const tz = az + dz * t + nz * offU * side;
      const r = hash01(seed + i * 7);
      pushItem(tx, tz, 4.4 + r * 2.6, 3.8 + r * 2.2, 3.6 + r * 2.6, yaw, K_TOMB);
      if (i % 2 === 0) {
        const cx = tx + nx * (3.2 / CITY_UNIT) * side + (dx / len) * (3.0 / CITY_UNIT);
        const cz = tz + nz * (3.2 / CITY_UNIT) * side + (dz / len) * (3.0 / CITY_UNIT);
        pushItem(cx, cz, 2.2, 2.2, 9.2 + r * 3.0, 0, K_CYPRESS);
      }
    }
  };

  // 2. Via dei Sepolcri (Porta di Ercolano NW past Villa of Cicero to Villa of Diomedes) & Nuceria Gate Necropolis.
  lineNecropolis([40.75190, 14.48075], [40.75270, 14.47815], 24, 7.2, 101);
  lineNecropolis([40.74940, 14.49380], [40.74785, 14.49980], 22, 7.5, 211);
  // Smaller tomb clusters outside Porta Vesuvio and Porta di Stabia.
  lineNecropolis([40.75365, 14.48400], [40.75560, 14.48345], 10, 7.0, 307);
  lineNecropolis([40.74800, 14.48975], [40.74620, 14.48865], 8, 7.2, 401);

  // 3. Attested suburban & Boscoreale / Oplontis / Boscotrecase villas (each with flanking cypresses).
  for (let i = 0; i < ATTESTED_VILLAS.length; i++) {
    const v = ATTESTED_VILLAS[i]!;
    const [x, z] = proj.project(v.lat, v.lon);
    const yaw = (v.yawDeg * Math.PI) / 180;
    pushItem(x, z, v.wM, v.dM, v.hM, yaw, v.kind);
    // Outbuilding / wine-press wing beside larger estate villas.
    const ox = x + Math.cos(yaw) * ((v.wM * 0.58) / CITY_UNIT);
    const oz = z + Math.sin(yaw) * ((v.wM * 0.58) / CITY_UNIT);
    pushItem(ox, oz, v.wM * 0.36, v.dM * 0.34, v.hM * 0.72, yaw, K_VILLA);
    // Cypress avenue/grove flanking each estate villa.
    for (let k = -1; k <= 1; k++) {
      const cx = x - Math.sin(yaw) * ((v.dM * 0.7) / CITY_UNIT) + Math.cos(yaw) * (k * 6.5 / CITY_UNIT);
      const cz = z + Math.cos(yaw) * ((v.dM * 0.7) / CITY_UNIT) + Math.sin(yaw) * (k * 6.5 / CITY_UNIT);
      pushItem(cx, cz, 2.4, 2.4, 10.5 + (i % 3) * 1.2, 0, K_CYPRESS);
    }
  }

  // 4. Scattered villae rusticae farmsteads across the fertile ager Pompeianus.
  for (let i = 0; i < FARMSTEADS.length; i++) {
    const [lat, lon] = FARMSTEADS[i]!;
    const [x, z] = proj.project(lat, lon);
    if (!isBuildableLand(x, z)) continue;
    const r = hash01(503 + i * 13);
    const yaw = 0.24 + (r - 0.5) * 0.3;
    const kind = i % 3 === 0 ? K_PERISTYLE : K_VILLA;
    pushItem(x, z, 18 + r * 14, 14 + r * 10, 5.8 + r * 2.2, yaw, kind);
    pushItem(x + 9, z + 6, 2.2, 2.2, 9.5, 0, K_CYPRESS);
    pushItem(x - 8, z + 5, 5.5, 5.5, 5.2, 0, K_OLIVE);
  }

  // 5. Sarno River Port (Pagus Maritimus / Bottaro) right on the north bank of the AD 79 Sarno River (~40.7396 N, 14.4852 E).
  const [portX, portZ] = proj.project(40.7396, 14.4852);
  const portYaw = 0.06;
  // Stone quay embankment along north bank of the Sarno channel.
  pushItem(portX, portZ - 4, 175, 18, 2.2, portYaw, K_PORT);
  // Three projecting timber jetties jutting into the blue Sarno channel.
  for (const dxM of [-50, 0, 54]) {
    pushItem(portX + dxM / CITY_UNIT, portZ + 8, 6.5, 34, 1.5, portYaw, K_PORT);
  }
  // Five terracotta-roofed port horrea warehouses along the quay plaza.
  for (let i = 0; i < 5; i++) {
    const hx = portX + (-68 + i * 34) / CITY_UNIT;
    const hz = portZ - 17 - (i % 2) * 3;
    pushItem(hx, hz, 24, 14, 7.6 + (i % 2) * 1.0, portYaw, K_PORT);
  }
  // Six moored Roman merchant river barges / lighters floating in the Sarno channel.
  for (let i = 0; i < 6; i++) {
    const bx = portX + (-74 + i * 30) / CITY_UNIT;
    const bz = portZ + 17 + (i % 2) * 5;
    pushItem(bx, bz, 17 + (i % 3) * 3, 5.8, 3.2, portYaw + (i % 2 === 0 ? 0.08 : -0.12), K_BARGE);
  }

  // 6. Detail-by-distance centuriated vineyard trellis rows & olive orchards across the ager Pompeianus
  //    (dense crisp 3D rows from outside the walls out to ~4.5 km N/NW toward Vesuvius; parcel colors continue to ~9.5 km).
  const ca = Math.cos(0.24), sa = Math.sin(0.24);
  const toWorld = (u: number, v: number): Pt => [u * ca - v * sa, u * sa + v * ca];
  let seed = 700;
  for (let gu = -1550; gu <= 1150; gu += 175) {
    for (let gv = -1900; gv <= 520; gv += 155) {
      seed++;
      const [px, pz] = toWorld(gu, gv);
      const distU = Math.hypot(px, pz);
      if (distU < 285 || distU > 2200) continue; // keep inside city walls clean; taper beyond ~5.3 km
      if (!isBuildableLand(px, pz)) continue;
      // Avoid overlapping the immediate city rectangle.
      if (px > -295 && px < 295 && pz > -180 && pz < 180) continue;
      const r = hash01(seed * 19);
      const crop = r < 0.58 ? 0 : r < 0.86 ? 1 : 2; // 58% vineyards, 28% olive orchards, 14% grain
      parcels.push(Math.round(px), Math.round(pz), 165, 140, 24, crop);

      const nearFactor = distU < 1250 ? 1 : 0.55; // denser rows closer to Pompeii & Boscoreale
      if (crop === 0) {
        // Parallel 3D vineyard trellis rows aligned along the centuriated parcel.
        const rowCount = nearFactor > 0.8 ? 5 : 3;
        const rowLenM = nearFactor > 0.8 ? 95 : 120;
        const spacingU = (nearFactor > 0.8 ? 20 : 32) / CITY_UNIT;
        for (let k = 0; k < rowCount; k++) {
          const offset = (k - (rowCount - 1) / 2) * spacingU;
          const [rx, rz] = toWorld(gu, gv + offset);
          if (!isBuildableLand(rx, rz)) continue;
          pushItem(rx, rz, rowLenM, 3.6, 2.3, 0.24, K_VINE);
        }
      } else if (crop === 1) {
        // Olive orchard trees planted in a clean quincunx / grid.
        const cols = nearFactor > 0.8 ? 3 : 2;
        const rows = 2;
        for (let c = 0; c < cols; c++) {
          for (let rw = 0; rw < rows; rw++) {
            const [ox, oz] = toWorld(gu + (c - (cols - 1) / 2) * 30, gv + (rw - 0.5) * 30);
            if (!isBuildableLand(ox, oz)) continue;
            pushItem(ox, oz, 7.2, 7.2, 6.2, 0, K_OLIVE);
          }
        }
      }
      // Cypress windbreak along every third parcel edge.
      if (seed % 3 === 0) {
        for (let k = -1; k <= 1; k++) {
          const [cx, cz] = toWorld(gu - 68, gv + k * 22);
          if (!isBuildableLand(cx, cz)) continue;
          pushItem(cx, cz, 2.4, 2.4, 10.5, 0, K_CYPRESS);
        }
      }
    }
  }

  return { roads, parcels, items };
}

// Clip a segment [a, b] starting inside `bounds` to the point where it crosses `bounds`.
function clipSegmentToBounds(a: Pt, b: Pt, [l, r, n, f]: readonly [number, number, number, number]): Pt {
  let tMax = 1;
  const dx = b[0] - a[0], dz = b[1] - a[1];
  if (dx < -1e-6) tMax = Math.min(tMax, (l - a[0]) / dx);
  else if (dx > 1e-6) tMax = Math.min(tMax, (r - a[0]) / dx);
  if (dz < -1e-6) tMax = Math.min(tMax, (n - a[1]) / dz);
  else if (dz > 1e-6) tMax = Math.min(tMax, (f - a[1]) / dz);
  tMax = Math.max(0, Math.min(1, tMax));
  return [a[0] + dx * tMax, a[1] + dz * tMax];
}

/**
 * Adds short extra-mural consular road stubs from the city gates to `bounds` (so there is zero gap where the
 * detailed city DEM meets the far horizon) plus the near-gate tombs and cypresses of Via dei Sepolcri and the
 * Nuceria Gate Necropolis that lie inside `bounds` outside the city walls.
 */
export function appendSuburbanGateWays(
  proj: CityProjection,
  bounds: readonly [number, number, number, number],
  insideWall: (p: Pt) => boolean,
  ways: BakedWay[],
  buildings: BakedBuilding[],
  trees: P[],
  mapGatePoint?: (p: P) => P,
  viaMarinaWestEnd?: P,
): void {
  const [l, r, n, f] = bounds;
  const inBox = (p: Pt): boolean => p[0] > l + 4 && p[0] < r - 4 && p[1] > n + 4 && p[1] < f - 4;
  const gateById = new Map(POMPEII_GATE_SPECS.map((g) => [g.id, g]));
  // First 7 ROAD_LINES are the 7 gate exits: trace the outermost existing street terminal and align along the gate axis.
  for (let i = 0; i < 7; i++) {
    const road = ROAD_LINES[i]!;
    const spec = road.gateId ? gateById.get(road.gateId) : undefined;
    const rawPts = road.pts.map(([lat, lon], idx) => {
      const p: P = proj.project(lat, lon);
      if (spec?.id === "porta-marina" && idx === 0 && viaMarinaWestEnd) return viaMarinaWestEnd;
      return mapGatePoint ? mapGatePoint(p) : p;
    });
    const terminal = spec?.centre ? findOutermostGateStreetVertex(spec, ways) : null;
    const pts = spec?.centre && terminal
      ? buildGateAlignedWayPoints(spec, terminal.pt, rawPts.slice(1))
      : rawPts;
    const seg: P[] = [];
    for (let k = 0; k + 1 < pts.length; k++) {
      const a = pts[k]!, b = pts[k + 1]!;
      const aIn = a[0] >= l && a[0] <= r && a[1] >= n && a[1] <= f;
      const bIn = b[0] >= l && b[0] <= r && b[1] >= n && b[1] <= f;
      if (!aIn) break;
      if (seg.length === 0) seg.push([a[0], a[1]]);
      if (bIn) seg.push([b[0], b[1]]);
      else { const c = clipSegmentToBounds(a, b, bounds); seg.push([c[0], c[1]]); break; }
    }
    if (seg.length >= 2) {
      const widthM = spec?.centre && (spec.outerBastionM[0] > 0 || spec.outerBastionM[1] > 0)
        ? Math.min(road.widthM, Math.max(3.2, spec.clearSpanM - 0.1))
        : road.widthM;
      ways.push({ kind: "street", flags: 0, layer: 0, widthDm: Math.round(widthM * 10), lanes: 2, points: seg });
    }
    if (spec) {
      for (const branch of buildGateNecropolisBranches(spec)) ways.push(branch);
    }
  }
  // Place near-gate tombs & cypresses along Via dei Sepolcri (ROAD_LINES[0]) and Nuceria Gate Necropolis (ROAD_LINES[4]).
  const addNearTombs = (roadIdx: number, count: number, seed: number): void => {
    const pts = ROAD_LINES[roadIdx]!.pts.slice(0, 3).map(([lat, lon]): P => {
      const p: P = proj.project(lat, lon);
      return mapGatePoint ? mapGatePoint(p) : p;
    });
    const segs = pts.slice(0, -1).map((a, i) => ({ a, b: pts[i + 1]!, len: Math.hypot(pts[i + 1]![0] - a[0], pts[i + 1]![1] - a[1]) }));
    const total = segs.reduce((s, g) => s + g.len, 0) || 1;
    for (let i = 0; i < count; i++) {
      let dist = ((i + 0.6) / count) * total;
      const seg = segs.find((g) => { if (dist <= g.len) return true; dist -= g.len; return false; }) ?? segs.at(-1)!;
      const t = seg.len > 1e-4 ? Math.min(1, dist / seg.len) : 0;
      const ux = (seg.b[0] - seg.a[0]) / (seg.len || 1), uz = (seg.b[1] - seg.a[1]) / (seg.len || 1);
      const nx = -uz, nz = ux, side = i % 2 === 0 ? 1 : -1;
      const cx = seg.a[0] + (seg.b[0] - seg.a[0]) * t + nx * (7.8 / CITY_UNIT) * side;
      const cz = seg.a[1] + (seg.b[1] - seg.a[1]) * t + nz * (7.8 / CITY_UNIT) * side;
      if (!inBox([cx, cz]) || insideWall([cx, cz]) || inSurveyedTombZone([cx, cz])) continue;
      const rv = hash01(seed + i * 11);
      const hw = (2.1 + rv * 1.1) / CITY_UNIT, hd = (1.9 + rv * 0.9) / CITY_UNIT;
      const ring: P[] = [
        [cx - ux * hw - nx * hd, cz - uz * hw - nz * hd],
        [cx + ux * hw - nx * hd, cz + uz * hw - nz * hd],
        [cx + ux * hw + nx * hd, cz + uz * hw + nz * hd],
        [cx - ux * hw + nx * hd, cz - uz * hw + nz * hd],
      ];
      buildings.push({ rings: [ring], use: "civic", roof: "flat", heightDm: Math.round((3.4 + rv * 2.2) * 10), baseDm: 0, year: 79 });
      if (i % 2 === 0) {
        const tx = cx + nx * (3.2 / CITY_UNIT) * side, tz = cz + nz * (3.2 / CITY_UNIT) * side;
        if (inBox([tx, tz]) && !insideWall([tx, tz])) trees.push([tx, tz]);
      }
    }
  };
  addNearTombs(0, 16, 811);
  addNearTombs(4, 18, 919);
}
