// View-only walker LOD and on-demand crowd assembly for the street engine:
// combines outdoor named walkers, recorded cohort walkers and unrecorded/park crowd into a
// single zero-allocation instanced DotDraw when far and culled 3D robot poses when close.
import { projectPopulation, resolvePopulationGroups, type Society } from "@noopolis/model";
import { populations } from "../../../contract/populations.ts";
import type { SceneCamera } from "../../../shared/layout/scene-camera.ts";
import {
  DOT_INSTANCE_FLOATS, cohortGroupColor, projectWalkerGroups, visibleGroundBounds,
  walkerGroupColor, walkerLod, writeDotInstance, type GroupColorKey,
} from "../../../shared/layout/walker-markers.ts";
import type { DotDraw } from "../../../shared/three/scene-frame.ts";
import type { TrafficPose } from "../../../shared/three/traffic-models.ts";
import {
  buildCrowdWalkIndex, placeVisibleCrowd,
  type CrowdPlaceArea, type CrowdSnapshot, type CrowdWalkIndex,
} from "../layout/street-crowd-placement.ts";
import type { StreetScene } from "../layout/street-scene.ts";
import type { StreetPose } from "../three/street-movement.ts";
import type { StreetCut } from "./street-playback-types.ts";

export interface PreparedWalkers {
  readonly dots: DotDraw | null;
  readonly robots: readonly TrafficPose[];
  readonly drawnWalkers: number;
  readonly drawnDots: number;
  readonly drawnRobots: number;
}

export interface WalkerFrameInput {
  readonly camera: SceneCamera;
  readonly walkers: readonly StreetPose[];
  readonly vehicles?: readonly TrafficPose[] | undefined;
  readonly crowd: CrowdSnapshot | undefined;
  readonly recordedCohortMoving: number;
  readonly renderTick: number;
  readonly overlay: StreetCut | undefined;
  readonly selectedId: string | null | undefined;
}

export interface StreetWalkers {
  prepare(input: WalkerFrameInput): PreparedWalkers;
}

const MAX_CROWD_DRAW = 5000;
const INITIAL_DOT_CAPACITY = 128;

function populationVisuals(project: Society): { seed: string; groupCycle: GroupColorKey[] } {
  const settings = projectPopulation(project, populations.preset);
  if (!settings) return { seed: project.id, groupCycle: ["coral", "coral", "gold", "green", "blue"] };
  const leaves = resolvePopulationGroups(settings);
  const total = leaves.reduce((sum, leaf) => sum + leaf.count, 0);
  const cycle: GroupColorKey[] = [];
  if (total > 0) {
    for (const leaf of leaves) {
      const slots = Math.max(1, Math.round((leaf.count / total) * 20));
      const color = cohortGroupColor(leaf.id);
      for (let i = 0; i < slots; i++) cycle.push(color);
    }
  }
  return {
    seed: settings.seed ?? project.id,
    groupCycle: cycle.length ? cycle : ["coral", "gold", "green", "blue"],
  };
}

function outdoorAreas(city: StreetScene): CrowdPlaceArea[] {
  const areas: CrowdPlaceArea[] = [];
  for (const building of city.buildings.values()) {
    if (building.kind !== "park") continue;
    const y = building.stay?.[1] ?? building.entrance[1] ?? 0.33;
    areas.push({
      id: building.id,
      x: building.x,
      y,
      z: building.z,
      halfW: Math.max(2, building.shell.width * 0.42),
      halfD: Math.max(2, building.shell.depth * 0.42),
    });
  }
  return areas;
}

function cutawayArea(city: StreetScene, overlay: StreetCut | undefined): CrowdPlaceArea | undefined {
  if (!overlay || (overlay.amount ?? 0) <= 0.5 || !overlay.id) return undefined;
  const building = city.buildings.get(overlay.id);
  if (!building) return undefined;
  return {
    id: building.id,
    x: building.x,
    y: overlay.focus?.floor ?? building.shell.base,
    z: building.z,
    halfW: Math.max(1.5, building.shell.width * 0.36),
    halfD: Math.max(1.5, building.shell.depth * 0.36),
  };
}

function vehicleCabinHalfLength(mode: string | undefined): number {
  if (mode === "train" || mode === "rail") return 2.4;
  if (mode === "tram" || mode === "bus") return 1.65;
  if (mode === "drive" || mode === "car") return 0.55;
  return 0.4;
}

const MAX_VEHICLE_DOTS = 24;

export function createStreetWalkers(city: StreetScene, project: Society): StreetWalkers {
  const namedGroups = projectWalkerGroups(project);
  const { seed, groupCycle } = populationVisuals(project);
  const scale = city.residentScale ?? 1;
  let crowdIndex: CrowdWalkIndex | null = null;
  let dotCapacity = INITIAL_DOT_CAPACITY;
  let dotBuffer = new Float32Array(dotCapacity * DOT_INSTANCE_FLOATS);

  const ensureDotCapacity = (needed: number): void => {
    if (needed <= dotCapacity) return;
    dotCapacity = 2 ** Math.ceil(Math.log2(Math.max(INITIAL_DOT_CAPACITY, needed)));
    const grown = new Float32Array(dotCapacity * DOT_INSTANCE_FLOATS);
    grown.set(dotBuffer);
    dotBuffer = grown;
  };

  const getCrowdIndex = (): CrowdWalkIndex => {
    if (!crowdIndex) {
      crowdIndex = buildCrowdWalkIndex(city.streetPaths?.walk.edges ?? [], outdoorAreas(city), groupCycle);
    }
    return crowdIndex;
  };

  const hasVisibleCrowdWork = (crowd: CrowdSnapshot | undefined, recordedCohortMoving: number, openArea: CrowdPlaceArea | undefined): boolean => {
    if (!crowd) return false;
    if (crowd.travelling > recordedCohortMoving) return true;
    if (openArea && (crowd.at[openArea.id] ?? 0) > 0) return true;
    for (const building of city.buildings.values()) {
      if (building.kind === "park" && (crowd.at[building.id] ?? 0) > 0) return true;
    }
    return false;
  };

  return {
    prepare({ camera, walkers, vehicles, crowd, recordedCohortMoving, renderTick, overlay, selectedId }) {
      const robotPx = 1.2 * scale * camera.scale;
      const { dotAlpha, robotAlpha } = walkerLod(robotPx);
      const margin = Math.max(8, robotPx * 1.4);
      const dotLift = 0.55 * scale;
      const robots: TrafficPose[] = [];
      let dotCount = 0;
      let drawnWalkers = 0;

      const pushWalker = (
        x: number,
        y: number,
        z: number,
        heading: number,
        stride: number,
        group: GroupColorKey,
        id: string,
        named: boolean,
        moving: boolean,
        existing?: StreetPose,
      ): void => {
        const p = camera.project([x, y, z]);
        if (p.x < -margin || p.x > camera.w + margin || p.y < -margin || p.y > camera.h + margin) return;
        drawnWalkers++;
        if (dotAlpha > 0) {
          ensureDotCapacity(dotCount + 1);
          writeDotInstance(dotBuffer, dotCount * DOT_INSTANCE_FLOATS, x, y + dotLift, z, group, dotAlpha, named, id === selectedId);
          dotCount++;
        }
        if (robotAlpha > 0) {
          if (existing) {
            const baseAlpha = typeof existing.alpha === "number" ? existing.alpha : 1;
            robots.push(robotAlpha < 1 ? { ...existing, alpha: baseAlpha * robotAlpha } : existing);
          } else {
            robots.push({
              id,
              mode: "walk",
              at: [x, y, z],
              heading,
              scale,
              moving,
              stride,
              ...(robotAlpha < 1 && { alpha: robotAlpha }),
            });
          }
        }
      };

      for (const pose of walkers) {
        const at = pose.at;
        if (!at || at.length < 3) continue;
        const x = at[0]!, y = at[1]!, z = at[2]!;
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
        const named = !pose.id.includes(".");
        const group = walkerGroupColor(pose.id, namedGroups);
        pushWalker(x, y, z, pose.heading ?? 0, pose.stride ?? 0, group, pose.id, named, Boolean(pose.moving), pose);
      }

      // Draw far dots for riders inside vehicles (trains, trams, buses, moving cars) when zoomed out.
      if (dotAlpha > 0 && vehicles?.length) {
        for (const vehicle of vehicles) {
          if (vehicle.offstage || vehicle.parked) continue;
          const at = vehicle.at;
          if (!at || at.length < 3) continue;
          const vx = at[0]!, vy = at[1]!, vz = at[2]!;
          if (!Number.isFinite(vx) || !Number.isFinite(vy) || !Number.isFinite(vz)) continue;
          const p = camera.project([vx, vy, vz]);
          if (p.x < -margin - 16 || p.x > camera.w + margin + 16 || p.y < -margin - 16 || p.y > camera.h + margin + 16) continue;
          const riders: string[] = [];
          if (typeof vehicle.driver === "string" && vehicle.driver) riders.push(vehicle.driver);
          if (Array.isArray(vehicle.passengers)) {
            for (const r of vehicle.passengers) if (typeof r === "string" && r && !riders.includes(r)) riders.push(r);
          }
          const reported = typeof vehicle.riderCount === "number" && Number.isFinite(vehicle.riderCount) ? Math.round(vehicle.riderCount)
            : typeof vehicle.crowdRiders === "number" && Number.isFinite(vehicle.crowdRiders) ? Math.round(vehicle.crowdRiders) : 0;
          const totalRiders = Math.min(MAX_VEHICLE_DOTS, Math.max(riders.length, reported));
          if (totalRiders <= 0) continue;
          const vScale = typeof vehicle.scale === "number" && vehicle.scale > 0 ? vehicle.scale : scale;
          const halfLen = vehicleCabinHalfLength(vehicle.mode) * vScale;
          const heading = typeof vehicle.heading === "number" && Number.isFinite(vehicle.heading) ? vehicle.heading : 0;
          const cos = Math.cos(heading), sin = Math.sin(heading);
          const riderY = vy + 0.95 * vScale;
          for (let i = 0; i < totalRiders; i++) {
            const riderId = riders[i];
            const named = riderId !== undefined && !riderId.includes(".");
            const group = riderId !== undefined
              ? walkerGroupColor(riderId, namedGroups)
              : (groupCycle[i % groupCycle.length] ?? "coral");
            const along = totalRiders === 1 ? 0 : ((i / (totalRiders - 1)) * 2 - 1) * halfLen;
            const across = totalRiders > 2 ? (i % 2 === 0 ? 0.22 : -0.22) * vScale : 0;
            const rx = vx + cos * along - sin * across;
            const rz = vz + sin * along + cos * across;
            ensureDotCapacity(dotCount + 1);
            writeDotInstance(dotBuffer, dotCount * DOT_INSTANCE_FLOATS, rx, riderY, rz, group, dotAlpha, named, riderId === selectedId);
            dotCount++;
            drawnWalkers++;
          }
        }
      }

      const openArea = cutawayArea(city, overlay);
      if (crowd && hasVisibleCrowdWork(crowd, recordedCohortMoving, openArea)) {
        const idx = getCrowdIndex();
        const groundY = idx.polylines[0]?.points[1] ?? openArea?.y ?? 0.33;
        const bounds = visibleGroundBounds(camera, groundY, 12);
        placeVisibleCrowd({
          index: idx,
          bounds,
          crowd,
          recordedMoving: recordedCohortMoving,
          seed,
          renderTick,
          residentScale: scale,
          openCutaway: openArea,
          maxTotal: Math.max(0, MAX_CROWD_DRAW - drawnWalkers),
          emit: (x, y, z, heading, stride, group, id, moving) => {
            pushWalker(x, y, z, heading, stride, group, id, false, moving);
          },
        });
      }

      return {
        dots: dotCount > 0 ? { data: dotBuffer, count: dotCount } : null,
        robots,
        drawnWalkers,
        drawnDots: dotCount,
        drawnRobots: robots.length,
      };
    },
  };
}
