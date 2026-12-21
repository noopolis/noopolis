// Compute inspection positions from the actual sanctuary floors, placements and sculpture heights.
import type { Society } from "@noopolis/model";
import { floorInWorld, isFramed, type MeshFace } from "../../../shared/layout/index.ts";
import { landmarkBaseY, landmarkFrame } from "./city-landmark-kit.ts";
import { cityMap } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { ISIS_YAW, isisPoint } from "./pompeii-landmark-isis-plan.ts";
import { ISIS_CELLA_BASE_M, ISIS_PLACEMENTS } from "./pompeii-landmark-isis-statues.ts";
import { statueModels } from "./pompeii-statues.ts";

type V3 = readonly [number, number, number];

interface ShotSpec {
  name: string;
  cutaway: "temple-of-jupiter" | "temple-of-isis";
  kind: "full" | "face";
  period: "day" | "evening";
  tick: number;
  yaw: number;
  tilt: number;
  zoom: number;
  anchor: V3;
  guardPoints: readonly V3[];
  statueBox: { min: V3; max: V3 };
  faceRef: V3;
}

const DAY_TICK = 570;     // 11:00 (startMinute 375 = 06:15, 30s/tick)
const EVENING_TICK = 1710; // 20:30

export function pompeiiStatueShots(project: Society): { shots: ShotSpec[]; facesByCutaway: Record<ShotSpec["cutaway"], readonly MeshFace[]> } {
  const map = cityMap("pompeii");
  const scene = cityMapScene(project, false, false);

  // 1. Temple of Jupiter (Capitolium VII.8.1) exact statue coordinates from the live layout.
  const jupMap = map.buildings.find((b) => !b.hidden && !b.outline && b.name === "Temple of Jupiter");
  const jupHit = [...scene.buildings.values()].find((b) => b.name === "Temple of Jupiter");
  if (!jupMap || !jupHit || !isFramed(jupHit)) throw Error("Temple of Jupiter not found in Pompeii scene");
  const jupFloor = floorInWorld(jupHit, 0);
  const jf = landmarkFrame(jupMap.rings[0]!);
  const south = jf.u[1] >= 0 ? 1 : -1;
  const lenM = jf.halfU * 1.96 * M;
  const cellaU = lenM * 0.49;
  const cellaC = -south * lenM * 0.19;
  const triadU = cellaC - south * cellaU * 0.31;
  const podM = Math.max(2.6, (landmarkBaseY(map, jupMap) + 1.28 - jupFloor.base) * M);
  const jFootY = jupFloor.base + (podM + 0.06 + 0.38 + 1.35) / M;
  const jH = (statueModels["capitolium-triad-jupiter"]?.heightM ?? 3.0) / M;
  const [jx, jz] = jf.at(triadU / M, 0);
  // Facing direction along the central cella nave (zero Ionic columns on axis!).
  const jFx = jf.u[0] * south, jFz = jf.u[1] * south;
  const jYaw = Math.atan2(jFx, jFz);
  const jBox = {
    min: [jx - 1.1 / M, jFootY - 0.1 / M, jz - 1.1 / M] as V3,
    max: [jx + 1.1 / M, jFootY + jH + 0.12 / M, jz + 1.1 / M] as V3,
  };
  const jFullGuards: V3[] = [
    [jx, jFootY + 0.08 / M, jz],
    [jx, jFootY + jH * 0.50, jz],
    [jx, jFootY + jH * 0.99, jz],
    [jx + jf.v[0] * 0.72 / M, jFootY + jH * 0.62, jz + jf.v[1] * 0.72 / M],
    [jx - jf.v[0] * 0.72 / M, jFootY + jH * 0.62, jz - jf.v[1] * 0.72 / M],
  ];
  const jFaceGuards: V3[] = [
    [jx, jFootY + jH * 0.74, jz],
    [jx, jFootY + jH * 0.90, jz],
    [jx, jFootY + jH * 1.00, jz],
    [jx + jf.v[0] * 0.24 / M, jFootY + jH * 0.89, jz + jf.v[1] * 0.24 / M],
    [jx - jf.v[0] * 0.24 / M, jFootY + jH * 0.89, jz - jf.v[1] * 0.24 / M],
  ];

  // 2. Temple of Isis (VIII.7.28) exact cult statue coordinates from the live layout.
  const isisHit = [...scene.buildings.values()].find((b) => b.name === "Temple of Isis");
  if (!isisHit || !isFramed(isisHit)) throw Error("Temple of Isis not found in Pompeii scene");
  const isisFloor = floorInWorld(isisHit, 0);
  const isisPlace = ISIS_PLACEMENTS.find((p) => p.id === "isis-cella-isis-reconstructed")!;
  const [ix, iz] = isisPoint(isisPlace.u, isisPlace.v);
  const iFootY = isisFloor.base + 0.14 + (2.15 + ISIS_CELLA_BASE_M + (isisPlace.baseM ?? 0.35)) / M;
  const iH = (statueModels["isis-cella-isis-reconstructed"]?.heightM ?? 1.28) / M;
  const iFx = Math.cos(ISIS_YAW), iFz = Math.sin(ISIS_YAW);
  const iVx = -Math.sin(ISIS_YAW), iVz = Math.cos(ISIS_YAW);
  const iYaw = Math.atan2(iFx, iFz);
  const iBox = {
    min: [ix - 0.45 / M, iFootY - 0.08 / M, iz - 0.45 / M] as V3,
    max: [ix + 0.45 / M, iFootY + iH + 0.08 / M, iz + 0.45 / M] as V3,
  };
  const iFullGuards: V3[] = [
    [ix, iFootY + 0.04 / M, iz],
    [ix, iFootY + iH * 0.52, iz],
    [ix, iFootY + iH * 0.99, iz],
    [ix + iVx * 0.26 / M, iFootY + iH * 0.62, iz + iVz * 0.26 / M],
    [ix - iVx * 0.26 / M, iFootY + iH * 0.62, iz - iVz * 0.26 / M],
  ];
  const iFaceGuards: V3[] = [
    [ix, iFootY + iH * 0.72, iz],
    [ix, iFootY + iH * 0.87, iz],
    [ix, iFootY + iH * 0.99, iz],
    [ix + iVx * 0.12 / M, iFootY + iH * 0.86, iz + iVz * 0.12 / M],
    [ix - iVx * 0.12 / M, iFootY + iH * 0.86, iz - iVz * 0.12 / M],
  ];

  const pair = (base: Omit<ShotSpec, "name" | "period" | "tick">, prefix: string): ShotSpec[] => [
    { ...base, name: `${prefix}-day`, period: "day", tick: DAY_TICK },
    { ...base, name: `${prefix}-evening`, period: "evening", tick: EVENING_TICK },
  ];

  const shots: ShotSpec[] = [
    ...pair({
      cutaway: "temple-of-jupiter", kind: "full", yaw: jYaw, tilt: 0.145, zoom: 7.2,
      anchor: [jx, jFootY + jH * 0.48, jz], guardPoints: jFullGuards, statueBox: jBox,
      faceRef: [jx + jFx * 0.24 / M, jFootY + jH * 0.90, jz + jFz * 0.24 / M],
    }, "jupiter-full"),
    ...pair({
      cutaway: "temple-of-jupiter", kind: "face", yaw: jYaw, tilt: 0.145, zoom: 17.5,
      anchor: [jx, jFootY + jH * 0.86, jz], guardPoints: jFaceGuards, statueBox: jBox,
      faceRef: [jx + jFx * 0.24 / M, jFootY + jH * 0.90, jz + jFz * 0.24 / M],
    }, "jupiter-face"),
    ...pair({
      cutaway: "temple-of-isis", kind: "full", yaw: iYaw - 0.14, tilt: 0.15, zoom: 13.5,
      anchor: [ix, iFootY + iH * 0.49, iz], guardPoints: iFullGuards, statueBox: iBox,
      faceRef: [ix + iFx * 0.10 / M, iFootY + iH * 0.86, iz + iFz * 0.10 / M],
    }, "isis-full"),
    ...pair({
      cutaway: "temple-of-isis", kind: "face", yaw: iYaw - 0.10, tilt: 0.15, zoom: 38.0,
      anchor: [ix, iFootY + iH * 0.84, iz], guardPoints: iFaceGuards, statueBox: iBox,
      faceRef: [ix + iFx * 0.10 / M, iFootY + iH * 0.86, iz + iFz * 0.10 / M],
    }, "isis-face"),
  ];

  return { shots, facesByCutaway: { "temple-of-jupiter": jupFloor.faces, "temple-of-isis": isisFloor.faces } };
}
