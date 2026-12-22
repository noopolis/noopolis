// Buenos Aires Subte Linea A (Loria, Castro Barros, Rio de Janeiro) amber LED
// Proximo Tren countdown boards, celeste (A) boca-de-subte street totems and
// dark-navy directional station lightboxes.
import { drawSignLine, type CityMesh, type Material, type TrafficInstance } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { cityTransit } from "../layout/city-transit-data.ts";
import {
  computePlatformDepartures, type PlatformDepartureSpec, type StationDeparture,
} from "../layout/station-departures.ts";
import {
  addBirdSpikes, addGlassReflection, addRecessedBezel, addTwinHangers,
  bevelBox, calibrateBoardMesh, cityMesh, createScreenCache, drawFaceDisc, drawFaceRect,
  insideSolidBuilding, nearestRailGapMetres, roundPole, selfLit, simClockParts,
  toBoardInstance, type ScreenPlacementRecord, type StationScreenContext,
} from "./station-screens-kit.ts";

// Measured Buenos Aires Subte Linea A amber LED countdown bar proportions.
export const BUENOS_AIRES_SUBTE_METRICS = {
  widthM: 1.15,
  heightM: 0.30,
  depthM: 0.12,
  ledFaceHeightM: 0.24,
  rowTextHeightM: 0.064,
} as const;

const SUBTE_CASE = "#1a1e24";
const SUBTE_LED_BG = "#090b0d";
const SUBTE_CELESTE = "#00add8";
const SUBTE_NAVY = "#1e2740";
const SUBTE_AMBER = "#ffaa18";
const SUBTE_RED = "#ff5242";
const SUBTE_SALIDA_GREEN = "#1d8a3a";

const subteLedCache = createScreenCache(160);
const totemCache = new Map<string, CityMesh>();
const signCache = new Map<string, CityMesh>();

function drawSubteLedFace(
  mesh: CityMesh,
  departures: readonly StationDeparture[],
  simSecondsOfDay: number,
  dir: 1 | -1,
): void {
  const M = BUENOS_AIRES_SUBTE_METRICS;
  const hw = M.widthM / 2, hh = M.heightM / 2;
  const reverse = dir < 0;
  const xPos = (lx: number) => dir * lx;
  const faceZ = dir * (M.depthM / 2 - 0.010);
  const textZ = dir * (M.depthM / 2 - 0.005);

  // Recessed jet-black LED matrix inside slim matte-charcoal bezel.
  const sx0 = -hw + 0.024, sx1 = hw - 0.024;
  const sy0 = -hh + 0.028, sy1 = hh - 0.028;
  drawFaceRect(mesh, sx0, sx1, sy0, sy1, faceZ, selfLit(SUBTE_LED_BG), dir);
  addGlassReflection(mesh, sx0, sx1, sy0, sy1, faceZ + dir * 0.0015, dir, "#1c2026");

  // Left signature Linea A celeste circle badge (A).
  const bx = sx0 + 0.095;
  drawFaceDisc(mesh, bx, 0, faceZ + dir * 0.002, 0.068, 18, selfLit(SUBTE_CELESTE), dir);
  drawSignLine(mesh, "A", {
    x: xPos(bx), y: -0.044, z: textZ, height: 0.092, width: 0.082,
    depth: 0, face: selfLit("#ffffff"), reverse,
  });

  const clock = simClockParts(simSecondsOfDay);
  const first = departures[0];
  const second = departures[1];
  const ledX0 = sx0 + 0.195;
  const ledW = sx1 - ledX0 - 0.03;

  if (first) {
    const destLabel = `A ${first.destination.toUpperCase()}`;
    const minStr = first.status === "cancelled"
      ? "CANCELADO"
      : first.status === "delayed"
        ? `DEM +${Math.max(1, first.delayMinutes)}M`
        : first.atPlatform || first.remainingSeconds < 20
          ? "EN ANDÉN"
          : `${Math.max(1, first.minutes)} MIN`;
    const minCol: Material = first.status === "cancelled"
      ? selfLit(SUBTE_RED)
      : first.atPlatform
        ? selfLit("#ffd442")
        : selfLit(SUBTE_AMBER);
    drawSignLine(mesh, destLabel, {
      x: xPos(ledX0 + ledW * 0.32), y: 0.020, z: textZ, height: M.rowTextHeightM, width: ledW * 0.62,
      depth: 0, face: selfLit(SUBTE_AMBER), reverse,
    });
    drawSignLine(mesh, minStr, {
      x: xPos(sx1 - 0.165), y: 0.020, z: textZ, height: M.rowTextHeightM, width: 0.28,
      depth: 0, face: minCol, reverse,
    });
  } else {
    drawSignLine(mesh, "LÍNEA A  SERVICIO NORMAL", {
      x: xPos(ledX0 + ledW * 0.50), y: 0.020, z: textZ, height: M.rowTextHeightM * 0.90, width: ledW,
      depth: 0, face: selfLit(SUBTE_AMBER), reverse,
    });
  }

  // Bottom LED line: exact simulation digital clock (HH:MM:SS) + following train countdown.
  const nextTxt = second
    ? `SIG. ${second.atPlatform ? "EN ANDÉN" : `${Math.max(1, second.minutes)} MIN`}`
    : "SERVICIO NORMAL";
  drawSignLine(mesh, clock.hhmmss, {
    x: xPos(ledX0 + 0.13), y: -0.088, z: textZ, height: 0.048, width: 0.24,
    depth: 0, face: selfLit("#ffb840"), reverse,
  });
  drawSignLine(mesh, nextTxt, {
    x: xPos(sx1 - 0.24), y: -0.088, z: textZ, height: 0.048, width: 0.44,
    depth: 0, face: selfLit(SUBTE_AMBER), reverse,
  });
}

/** Builds a cached Buenos Aires Subte Linea A amber LED countdown board CityMesh. */
export function buildBuenosAiresSubteLedMesh(
  departures: readonly StationDeparture[],
  simSecondsOfDay: number,
  hangerMode: "suspended" | "totem" = "suspended",
): CityMesh {
  const sec = Math.floor(((simSecondsOfDay % 86400) + 86400) % 86400);
  const depKey = departures.map((d) =>
    `${d.destination}|${d.status}|${d.delayMinutes}|${d.atPlatform ? 0 : d.minutes}`,
  ).join(";");
  return subteLedCache.getOrBuild(`ba-subte::${hangerMode}::${sec}::${depKey}`, () => {
    const M = BUENOS_AIRES_SUBTE_METRICS;
    const hw = M.widthM / 2, hh = M.heightM / 2;
    const mesh = cityMesh();
    mesh.box(0, -hh, 0, M.widthM, M.heightM, M.depthM - 0.020, SUBTE_CASE);
    addRecessedBezel(mesh, 0, M.widthM, M.heightM, M.depthM, 0.024, 0.024, 0.024, 0.016, SUBTE_CASE);
    for (const dir of [1, -1] as const) drawSubteLedFace(mesh, departures, simSecondsOfDay, dir);
    if (hangerMode === "suspended") {
      addTwinHangers(mesh, 0.34, hh, 0.95, 0.016, "#464d54", true);
    } else {
      addTwinHangers(mesh, 0.36, hh, 0.24, 0.018, "#2a3038", false);
      addBirdSpikes(mesh, -hw + 0.04, hw - 0.04, hh, 10);
    }
    return calibrateBoardMesh(mesh, 1.45, 1.72, 1.06);
  });
}

/** Builds an authentic Av. Rivadavia Boca de Subte Linea A celeste-and-charcoal entrance totem. */
export function buildBuenosAiresBocaTotemMesh(stationName: string): CityMesh {
  const cached = totemCache.get(stationName);
  if (cached) return cached;
  const mesh = cityMesh();
  const w = 1.48, h = 0.42, d = 0.14;
  // Twin dark-charcoal cast-iron portal stanchions anchored cleanly at the stair mouth.
  for (const px of [-w / 2 - 0.04, w / 2 + 0.04]) {
    roundPole(mesh, px, -2.55, h / 2 + 0.06, 0.038, "#242930");
    bevelBox(mesh, px, -2.55, 0, 0.14, 0.10, 0.14, 0.015, "#191d22");
  }
  // Celeste-blue Linea A header lintel + dark charcoal lower trim.
  bevelBox(mesh, 0, -h / 2, 0, w, h, d, 0.012, SUBTE_NAVY);
  addBirdSpikes(mesh, -w / 2 + 0.04, w / 2 - 0.04, h / 2, 12);
  for (const dir of [1, -1] as const) {
    const fz = dir * (d / 2 + 0.002), tz = dir * (d / 2 + 0.007), rev = dir < 0;
    const xPos = (lx: number) => dir * lx;
    // Celeste Linea A top accent bar.
    drawFaceRect(mesh, -w / 2 + 0.01, w / 2 - 0.01, h / 2 - 0.075, h / 2 - 0.01, fz, selfLit(SUBTE_CELESTE), dir);
    // White circle with Linea A celeste ring + bold A.
    drawFaceDisc(mesh, -w / 2 + 0.21, -0.03, fz + dir * 0.002, 0.125, 18, selfLit(SUBTE_CELESTE), dir);
    drawSignLine(mesh, "A", {
      x: xPos(-w / 2 + 0.21), y: -0.105, z: tz, height: 0.16, width: 0.14,
      depth: 0, face: selfLit("#ffffff"), reverse: rev,
    });
    const nameH = Math.min(0.112, Math.max(0.072, 0.74 / Math.max(7, stationName.length * 0.64)));
    drawSignLine(mesh, "Subte", {
      x: xPos(0.02), y: 0.015, z: tz, height: 0.072, width: 0.65,
      depth: 0, face: selfLit("#b6e6f5"), reverse: rev,
    });
    drawSignLine(mesh, stationName, {
      x: xPos(0.02), y: -0.130, z: tz, height: nameH, width: 0.74,
      depth: 0, face: selfLit("#ffffff"), reverse: rev,
    });
    // Authentic green Subte "Salida" exit badge on right side of boca lintel.
    drawFaceRect(mesh, w / 2 - 0.30, w / 2 - 0.02, -h / 2 + 0.03, h / 2 - 0.085, fz + dir * 0.002, selfLit(SUBTE_SALIDA_GREEN), dir);
    drawSignLine(mesh, "Salida", {
      x: xPos(w / 2 - 0.16), y: -0.070, z: tz, height: 0.072, width: 0.24,
      depth: 0, face: selfLit("#ffffff"), reverse: rev,
    });
  }
  const built = calibrateBoardMesh(mesh, 2.85, 1.48, 1.06);
  totemCache.set(stationName, built);
  return built;
}

/** Builds a dark-navy Subte Linea A overhead directional lightbox ("a San Pedrito" + green Salida). */
export function buildBuenosAiresDirectionSignMesh(stationName: string): CityMesh {
  const cached = signCache.get(stationName);
  if (cached) return cached;
  const mesh = cityMesh();
  const w = 1.60, h = 0.36, d = 0.12;
  bevelBox(mesh, 0, -h / 2, 0, w, h, d, 0.010, SUBTE_NAVY);
  for (const hx of [-0.52, 0.52]) roundPole(mesh, hx, h / 2, h / 2 + 0.95, 0.016, "#464d54");
  for (const dir of [1, -1] as const) {
    const fz = dir * (d / 2 + 0.002), tz = dir * (d / 2 + 0.007), rev = dir < 0;
    const xPos = (lx: number) => dir * lx;
    drawFaceDisc(mesh, -w / 2 + 0.17, 0, fz + dir * 0.002, 0.10, 18, selfLit(SUBTE_CELESTE), dir);
    drawSignLine(mesh, "A", { x: xPos(-w / 2 + 0.17), y: -0.062, z: tz, height: 0.125, width: 0.11, depth: 0, face: selfLit("#ffffff"), reverse: rev });
    drawSignLine(mesh, stationName, { x: xPos(-0.08), y: 0.02, z: tz, height: 0.095, width: 0.78, depth: 0, face: selfLit("#ffffff"), reverse: rev });
    drawSignLine(mesh, "a San Pedrito", { x: xPos(-0.08), y: -0.10, z: tz, height: 0.072, width: 0.78, depth: 0, face: selfLit("#cfe6f5"), reverse: rev });
    // Green Salida badge on right edge.
    drawFaceRect(mesh, w / 2 - 0.34, w / 2 - 0.02, -h / 2 + 0.03, h / 2 - 0.03, fz + dir * 0.002, selfLit(SUBTE_SALIDA_GREEN), dir);
    drawSignLine(mesh, "Salida", { x: xPos(w / 2 - 0.18), y: -0.045, z: tz, height: 0.078, width: 0.28, depth: 0, face: selfLit("#ffffff"), reverse: rev });
  }
  const built = calibrateBoardMesh(mesh, 1.75, 1.45, 1.06);
  signCache.set(stationName, built);
  return built;
}

interface SubtePortalMount {
  readonly id: string;
  readonly stationName: string;
  readonly spec: PlatformDepartureSpec;
  readonly at: readonly [number, number, number];
  readonly heading: number;
  readonly postPoints: readonly (readonly [number, number])[];
}

const baLayoutCache = new WeakMap<CityMap, readonly SubtePortalMount[]>();

function resolveBuenosAiresPortals(map: CityMap): readonly SubtePortalMount[] {
  const cached = baLayoutCache.get(map);
  if (cached) return cached;

  const transit = cityTransit("buenos-aires-almagro");
  const subteA = transit?.lines.find((l) => l.id === "subte-a");
  const entrances = transit?.entrances ?? [];
  const unit = 1 / CITY_UNIT;
  const out: SubtePortalMount[] = [];

  for (const ent of entrances) {
    const matchStop = subteA?.stops.find((s) => !s.edge && Math.hypot(s.at[0] - ent.at[0], s.at[1] - ent.at[1]) < 35);
    const stopId = matchStop?.id ?? ent.id.replace(/^entrance-/, "");
    // Place directly on the mapped Av. Rivadavia stair entrance (never blocking shop fronts or rails).
    if (insideSolidBuilding(map, ent.at) || nearestRailGapMetres(map, ent.at) < 2.2) continue;
    const heading = 0.08;
    const ax = Math.cos(heading), az = Math.sin(heading);
    const halfSpan = 0.78 * unit;
    const posts: readonly (readonly [number, number])[] = [
      [ent.at[0] + ax * halfSpan, ent.at[1] + az * halfSpan],
      [ent.at[0] - ax * halfSpan, ent.at[1] - az * halfSpan],
    ];
    if (posts.some((pt) => insideSolidBuilding(map, pt) || nearestRailGapMetres(map, pt) < 2.2)) continue;
    const displayName = ent.name === "Rio de Janeiro" ? "Río de Janeiro" : ent.name;
    out.push({
      id: `ba-${ent.id}`,
      stationName: displayName,
      spec: {
        stationId: `buenos-aires-${stopId}`,
        platformLabel: ent.name,
        stopIds: [stopId, `${stopId}-r`],
        services: ["line-subte-a"],
        formatService: (_svc, sid) => ({
          line: "A",
          destination: sid.endsWith("-r") ? "Plaza de Mayo" : "San Pedrito",
        }),
      },
      at: [ent.at[0], GROUND_Y + 2.55 * unit, ent.at[1]],
      heading,
      postPoints: posts,
    });
  }

  baLayoutCache.set(map, out);
  return out;
}

/** Returns inspectable placement metadata for Buenos Aires Subte Linea A portals and LED boards. */
export function buenosAiresStationPlacements(map: CityMap): ScreenPlacementRecord[] {
  const portals = resolveBuenosAiresPortals(map);
  const M = BUENOS_AIRES_SUBTE_METRICS;
  return portals.flatMap((p): ScreenPlacementRecord[] => [
    {
      id: `${p.id}-led`,
      cityId: "buenos-aires-almagro",
      kind: "screen",
      at: [p.at[0], p.at[1] - 0.38 / CITY_UNIT, p.at[2]],
      heading: p.heading,
      widthMetres: M.widthM,
      heightMetres: M.heightM,
      textHeightMetres: M.rowTextHeightM,
      surface: "portal",
      postPoints: p.postPoints,
      mountMode: "portal",
      deckY: GROUND_Y,
    },
    {
      id: `${p.id}-totem`,
      cityId: "buenos-aires-almagro",
      kind: "sign",
      at: p.at,
      heading: p.heading,
      widthMetres: 1.48,
      heightMetres: 0.42,
      surface: "portal",
      postPoints: p.postPoints,
      mountMode: "portal",
      deckY: GROUND_Y,
      signTexts: [
        { text: "Subte", maxWidthM: 0.65, heightM: 0.072 },
        { text: p.stationName, maxWidthM: 0.74, heightM: Math.min(0.112, Math.max(0.072, 0.74 / Math.max(7, p.stationName.length * 0.64))) },
        { text: "Salida", maxWidthM: 0.24, heightM: 0.072 },
      ],
    },
  ]);
}

/** Builds all live TrafficInstance meshes for Buenos Aires Subte Linea A entrances. */
export function buenosAiresStationScreenInstances(ctx: StationScreenContext): TrafficInstance[] {
  const portals = resolveBuenosAiresPortals(ctx.map);
  const unit = 1 / CITY_UNIT;
  const out: TrafficInstance[] = [];
  for (const p of portals) {
    const departures = computePlatformDepartures(
      p.spec, ctx.services, ctx.vehicles, ctx.renderTick, ctx.tickSeconds, 2,
    );
    out.push(toBoardInstance(`station-sign/${p.id}-totem`, p.at, p.heading, buildBuenosAiresBocaTotemMesh(p.stationName)));
    out.push(toBoardInstance(
      `station-screen/${p.id}-led`,
      [p.at[0], p.at[1] - 0.38 * unit, p.at[2]],
      p.heading,
      buildBuenosAiresSubteLedMesh(departures, ctx.simSecondsOfDay, "totem"),
    ));
  }
  return out;
}
