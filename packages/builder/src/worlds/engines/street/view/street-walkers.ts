// View-only walker LOD and on-demand crowd assembly: outdoor named walkers, recorded cohort walkers and unrecorded or park
// crowd join one zero-allocation instanced DotDraw when far and culled 3D robot poses when close.
import { amsterdamRoad, cycleAppearance, personalLooks } from "./amsterdam-fleet.ts";
import { agentBody, type Society } from "@noopolis/model";
import {
  DOT_INSTANCE_FLOATS, projectEye, projectWalkerGroups, visibleGroundBounds, visibleGroundEdges, walkerGroupColor, walkerLod,
  writeDotInstance, writeFigureInstance, type GroupColorKey, type SceneCamera,
} from "../../../shared/layout/index.ts";
import { actOf, calmsCrowd, type Choice, type DotDraw, type Figure, type TrafficInstance, type TrafficItem, type TrafficPose } from "../../../shared/three/index.ts";
import {
  nearestWalkCorridor, visibleCrowdSteps, type CrowdGroupBand, type CrowdPlaceArea, type CrowdSnapshot, type CrowdWalkIndex,
} from "../layout/street-crowd-placement.ts";
import { showIsOn } from "../layout/rome-show-hours.ts";
import { crowdDistricts } from "../layout/street-crowd-districts.ts";
import { pavementRoom, resolvePeople } from "../layout/street-crowd-lives.ts";
import { chosenLook, finishSteps, renderLook, type LiveLooks, type WorkSteps } from "../../../core/index.ts";
import { crowdWalkIndexSteps } from "../layout/street-crowd-index.ts";
import { applyGroupFormations } from "../layout/street-group-formation.ts";
import { carriagewayBlock } from "../layout/street-square-life.ts";
import { drawScale, type StreetScene } from "../layout/street-scene.ts";
import { surveyChanges, surveyStep } from "../three/city-survey.ts";
import type { StreetPose } from "../three/street-movement.ts";
import { placeRiders } from "../layout/street-cycle-riders.ts";
import { ROAD_Y } from "../layout/city-map-levels.ts";
import type { StreetCut } from "./street-playback-types.ts";
import { nearbySquares } from "./street-square-preparation.ts";
import { crowdRoom, prepareCrowdGround, terrainGroundAt } from "./crowd-ground.ts";
import { ancientWallBlock, outdoorAreas, parkDog, withoutShowSeats } from "./park-activity.ts";
import { calmCrowdTone, crowdShare, cutawayArea, enamelOf, populationVisuals, sameCrowdTail, SquareFrame, walkerStamp, wornColours, type CrowdTail } from "./street-walker-visuals.ts";
import { bowlSpectators, colosseumStands } from "./bowl-spectators.ts";
import { venueCulled } from "./venue-shell-cull.ts";
import { keptWalkers, wideCrowd, type Marked, type WideCrowd } from "./wide-crowd.ts";
import { hashId, namedRiders, ridersShown, ROAD_DOT_MODES, roadDotGroup, roadVehicleLod, vehicleCabinHalfLength } from "./street-vehicle-dots.ts";
interface WalkerCounts {
  readonly dots: DotDraw | null;
  readonly drawnWalkers: number;
  readonly drawnDots: number;
  readonly drawnRobots: number;
  readonly coming?: boolean | undefined; // Some are still to come: the free ground of the streets is worked out a part a frame.
  // The crowd too small for bodies, where the library dresses it.
  readonly far?: readonly Figure[] | undefined;
}
export interface PreparedWalkers extends WalkerCounts {
  readonly robots: readonly TrafficPose[];
  readonly vehicles: readonly TrafficPose[];
}
export interface DrawnTraffic extends WalkerCounts {
  readonly items: TrafficInstance[];
  // People of a great crowd and their wares: drawn, but not picked, followed or counted one by one.
  readonly crowd: readonly TrafficItem[];
  // Where the library people are worn (scene-painter.ts PaintInput.people).
  readonly people?: { readonly unit: number; readonly far: readonly Figure[] } | undefined;
}
export interface WalkerFrameInput {
  readonly camera: SceneCamera;
  readonly walkers: readonly StreetPose[];
  readonly vehicles?: readonly TrafficPose[] | undefined;
  readonly crowd: CrowdSnapshot | undefined;
  /** Walkers per walk link from the live frame, so the crowd follows its real routes. */
  readonly walkLinks?: ArrayLike<number> | undefined;
  /** Riders per cycle link from the live frame (`LiveFrame.cycleLinks`). */
  readonly cycleLinks?: ArrayLike<number> | undefined;
  readonly progress?: number;
  readonly tickSeconds?: number | undefined;
  /** Minute of the day, for the hours of a show and how full the streets are. */
  readonly minute?: number | undefined;
  readonly recordedCohortMoving: number;
  readonly renderTick: number;
  readonly overlay: StreetCut | undefined;
  readonly selectedId: string | null | undefined;
  /** Where the library dresses the crowd: world units a metre and whom it dresses. */
  readonly library?: { readonly unit: number; readonly of?: unknown; wears(id: string): boolean; readonly dress?: ((id: string, child?: boolean) => Choice | undefined) | undefined } | undefined;
  readonly looks?: LiveLooks | undefined; // What the crowd of an old city wears gives their dots a colour.
  readonly hidden?: ((id: string, x: number, z: number) => boolean) | undefined;
}
export interface StreetWalkers {
  prepareCrowd(): WorkSteps<void>;
  prepareSquares(camera: SceneCamera): WorkSteps<void>;
  prepare(input: WalkerFrameInput): PreparedWalkers;
  prepareSteps(input: WalkerFrameInput, pavementMs?: number): WorkSteps<PreparedWalkers>;
}
const MAX_CROWD_DRAW = 20_000;
// One walker's x, y, z, heading and stride, as pushWalker takes them.
const spotPose = new Float64Array(5);
const spot = (x: number, y: number, z: number, heading: number, stride: number): Float64Array => {
  spotPose[0] = x; spotPose[1] = y; spotPose[2] = z; spotPose[3] = heading; spotPose[4] = stride;
  return spotPose;
};
const INITIAL_DOT_CAPACITY = 128;
// Under this height on the canvas (CSS pixels) the library draws the crowd without a pose of its own; over it as a body.
const SMALL_PX = 10, BODY = { dotAlpha: 0, robotAlpha: 1 } as const;
function sceneCrowdIndex(city: StreetScene, outdoor: readonly CrowdPlaceArea[], groupCycle: readonly GroupColorKey[], groupBands?: readonly CrowdGroupBand[]): WorkSteps<CrowdWalkIndex> {
  const activity = city.mapCity
    ? [...outdoor.map(area => [area.x, area.y, area.z]), ...Array.from(city.transit?.hubs?.values() ?? [], hub => hub.at)]
    : [];
  return crowdWalkIndexSteps(city.streetPaths?.walk.edges ?? [], outdoor, groupCycle, groupBands, activity, crowdDistricts(city));
}
/** The crowd walk index this view draws street crowds from, for audits that must match what is drawn. */
export function streetCrowdIndex(city: StreetScene, project: Society): CrowdWalkIndex {
  const { groupCycle, groupBands } = populationVisuals(project);
  return finishSteps(sceneCrowdIndex(city, outdoorAreas(city), groupCycle, groupBands));
}
export function createStreetWalkers(city: StreetScene, project: Society): StreetWalkers {
  const namedGroups = projectWalkerGroups(project), speakers = new Set((project.people ?? []).filter(person => agentBody(project, person) === "llm").map(person => person.id));
  const { seed, groupCycle, groupBands } = populationVisuals(project);
  // Bodies draw at the scene's body scale; the crowd keeps the street's pace and spacing.
  const scale = drawScale(city), street = city.residentScale ?? 1;
  const outdoor = outdoorAreas(city), noShow = withoutShowSeats(outdoor), squares = new SquareFrame();
  const roads = city.carriageways?.length ? city.carriageways
    : city.streetPaths?.roads.length ? city.streetPaths.roads
    : city.streetPaths?.road.edges.map(edge => ({ points: [edge.from, edge.to], halfWidth: 2.4 })) ?? [];
  const wallBlocked = ancientWallBlock(city), walkRoom = crowdRoom(city), groundAt = terrainGroundAt(city);
  let room: ReturnType<typeof pavementRoom> | undefined, roadBlock: ReturnType<typeof carriagewayBlock> | undefined;
  const offCarriageway = (x: number, z: number): boolean => (roadBlock ??= carriagewayBlock(roads))(x, z);
  const dotIds: string[] = [];
  let crowdIndex: CrowdWalkIndex | null = null, dotCapacity = INITIAL_DOT_CAPACITY, dotBuffer = new Float32Array(dotCapacity * DOT_INSTANCE_FLOATS);
  let prior: CrowdTail | undefined, kept: WideCrowd | null = null, crowded = 0;
  const ensureDotCapacity = (needed: number): void => {
    if (needed <= dotCapacity) return;
    dotCapacity = 2 ** Math.ceil(Math.log2(Math.max(INITIAL_DOT_CAPACITY, needed)));
    const grown = new Float32Array(dotCapacity * DOT_INSTANCE_FLOATS);
    grown.set(dotBuffer);
    dotBuffer = grown;
  };
  const getCrowdIndex = (needStreets: boolean): CrowdWalkIndex => {
    if (crowdIndex) return crowdIndex;
    if (!needStreets) {
      return { polylines: [], totalWeight: 0, outdoorPlaces: outdoor, groupCycle, ...(groupBands ? { groupBands } : {}) };
    }
    crowdIndex = finishSteps(sceneCrowdIndex(city, outdoor, groupCycle, groupBands));
    return crowdIndex;
  };

  const outdoorIds = new Set(outdoor.map(area => area.id)), local = city.mapCity === "amsterdam", vehicleLooks = personalLooks(project, local);

  return {
    prepareSquares: camera => nearbySquares(city, outdoor, camera, seed, street, offCarriageway),
    *prepareCrowd() {
      if (!crowdIndex && city.mapCity && (project.population || project.populationSettings))
        crowdIndex = yield* sceneCrowdIndex(city, outdoor, groupCycle, groupBands);
    },
    prepare(input) { return finishSteps(this.prepareSteps(input)); },
    *prepareSteps({ camera, walkers, vehicles, crowd, progress = 1, tickSeconds, walkLinks, cycleLinks, recordedCohortMoving, renderTick, overlay, selectedId, library, looks, hidden, minute }, pavementMs) {
      // How tall a body or a car stands on the canvas picks how it draws. A parallel view sees everything at one size; a
      // real eye sees each at its own depth, so near bodies keep their detail while the far end of the street is dots.
      const cached = prior; prior = undefined; // A cancelled placement may already have overwritten the dot buffer.
      const eye = camera.perspective, robotPx = 1.2 * scale * camera.scale;
      const pixelsAt = (size: number, depth: number): number =>
        eye && Number.isFinite(depth) ? size * scale * eye.focal / Math.max(eye.near, -depth) : size * scale * camera.scale;
      const namedLod = walkerLod(robotPx), crowdLod = walkerLod(robotPx, true);
      const groupFades = eye && city.mapCity === "rome" && renderLook() === "detailed";
      const viewVehicleLod = roadVehicleLod(2.3 * scale * camera.scale), dotLift = 0.55 * scale;
      const margin = Math.max(8, robotPx * 1.4), keepHeads = eye && (eye.walkingTo || renderLook() === "detailed");
      const calmCrowd = !library && calmsCrowd(city.mapCity);
      const robots: TrafficPose[] = [], keptVehicles: TrafficPose[] = [], far: Figure[] = [], worn = looks && wornColours(city.mapCity, looks);
      const ids = Number.isFinite(pavementMs) && !eye ? dotIds : undefined;
      let dotCount = 0, drawnWalkers = 0, coming = false, beyond = false; // Beyond the canvas too, for the next views.
      const [rx, ry, rz] = camera.right, [dx, dy, dz] = camera.down;
      const { ox, oy, scale: pixelsPerUnit, w, h } = camera;

      // Scratch for each walker's screen point and detail, which thousands of walkers a frame would otherwise allocate.
      const eyeView = eye && { ...camera, perspective: eye }, screen = { x: 0, y: 0, depth: 0 }, lod = { dotAlpha: 0, robotAlpha: 0 };
      // `at` holds x, y, z, heading and stride: numbers handed over one by one would each be a heap number.
      const pushWalker = (at: ArrayLike<number>, group: GroupColorKey, id: string, named: boolean, moving: boolean,
        existing?: StreetPose, groupSize = 1, guide = false, child = false, activity?: string, dog = false): void => {
        const x = at[0]!, y = at[1]!, z = at[2]!;
        if (id === eye?.viewer || hidden?.(id, x, z)) return;
        const perspective = eyeView ? projectEye(eyeView, x, y, z, screen) : undefined;
        const screenX = perspective ? perspective.x : ox + (x * rx + y * ry + z * rz) * pixelsPerUnit;
        // At arm's length the feet can leave the bottom edge while the face still fills the frame.
        const tall = perspective ? pixelsAt(1.2, perspective.depth) : robotPx;
        const cyclePad = library && existing?.mode === "cycle" ? Math.max(margin, tall * 1.2) : margin;
        const sidePad = eye?.walkingTo ? Math.max(margin, tall) : keepHeads ? Math.max(cyclePad, tall * .45) : cyclePad;
        if (!beyond && (screenX < -sidePad || screenX > w + sidePad)) return;
        const screenY = perspective ? perspective.y : oy + (x * dx + y * dy + z * dz) * pixelsPerUnit;
        const bottomPad = keepHeads ? Math.max(cyclePad, tall) : cyclePad;
        if (!beyond && (screenY < -cyclePad || screenY > h + bottomPad) || venueCulled(existing, tall, eye?.eye, x, y, z, overlay)) return;
        drawnWalkers++;
        // In a city of one period, who has no finished dress keeps their mark and figure.
        const marked = named || guide || id === selectedId, wears = library?.dress?.(id, child), dresses = library && (!library.dress || wears && (!child || moving && !existing?.inside)), small = dresses && !marked && (!child || moving && !existing?.inside) && tall < SMALL_PX && library.wears(id);
        if (small) return void far.push({ id, x, y, z, ahead: Math.cos(at[3]!), across: Math.sin(at[3]!), unit: library.unit, child, wears, stride: at[4]!, room: existing?.windowLit ? 1 : 0,
            act: actOf(moving, activity, existing?.posture === "seated" || existing?.["mode"] === "cycle") });
        let { dotAlpha, robotAlpha } = dresses && !marked ? BODY : perspective ? walkerLod(tall, !named, lod, existing?.unfading === true) : named ? namedLod : crowdLod;
        const distant = groupFades && !marked && robotAlpha > 0 && dotAlpha > 0;
        if (distant) { robotAlpha = (Math.floor(robotAlpha * 32) + .5) / 32; dotAlpha = 1 - robotAlpha; }
        if (dotAlpha > 0) {
          const tFade = calmCrowd && !marked && !perspective ? Math.max(0, Math.min(1, (tall - .8) / 2.2)) : 1;
          const aerialFade = tFade * tFade * (3 - 2 * tFade);
          if (aerialFade <= 0) return;
          ensureDotCapacity(dotCount + 1);
          const at = dotCount * DOT_INSTANCE_FLOATS;
          // Seen by a real eye, someone in the crowd too small for a body is a figure of its body's size and colour, so the
          // crowd shrinks down the street as the bodies it stands in for do; the people a map marks keep their marks.
          const colour = marked ? undefined : worn?.(id);
          if (perspective && !marked) writeFigureInstance(dotBuffer, at, x, y + dotLift, z, colour?.lit ?? (calmCrowd ? calmCrowdTone(id) : enamelOf(id)), dotAlpha, tall);
          else if (calmCrowd && !marked) writeFigureInstance(dotBuffer, at, x, y + dotLift, z, calmCrowdTone(id), dotAlpha * .5 * aerialFade, Math.min(Math.max(tall * 1.5, 1.8), 5));
          else writeDotInstance(dotBuffer, at, x, y + dotLift, z, group, dotAlpha, named, id === selectedId, groupSize, guide, true);
          if (colour && !perspective) dotBuffer.set(colour.shaded, at + 4);
          if (ids) ids[dotCount] = id;
          dotCount++;
        }
        if (robotAlpha > 0) {
          if (dog) robots.push(parkDog(id, at, scale, robotAlpha, groundAt));
          if (existing) {
            const baseAlpha = typeof existing.alpha === "number" ? existing.alpha : 1;
            robots.push(robotAlpha < 1 ? { ...existing, alpha: baseAlpha * robotAlpha, distant } : existing);
          } else {
            robots.push({
              id, mode: "walk", at: [x, y, z], heading: at[3]!, scale, moving, stride: at[4]!,
              ...(child && { child: true }), ...(guide && { guide: true }),
              ...(activity && { activity }), ...(activity === "sitting" && { posture: "seated" }),
              ...(robotAlpha < 1 && { alpha: robotAlpha, distant }),
            });
          }
        }
      };
      const hasGrouped = walkers.some((w) => w.group && w.moving);
      const corridorLookup = hasGrouped && city.streetPaths?.walk.edges.length
        ? (x: number, z: number) => nearestWalkCorridor(getCrowdIndex(true), x, z)
        : undefined;
      yield;
      const formedWalkers = applyGroupFormations(walkers, street, corridorLookup, groundAt);
      const staying = new Map<string, StreetPose>();
      const reserved: { x: number; y?: number; z: number }[] = [], spots = new Set<number>();
      for (const pose of formedWalkers) {
        if (!pose.moving && !pose.inside && typeof pose["siteId"] === "string" && outdoorIds.has(pose["siteId"])) staying.set(pose.id, pose);
      }
      const squareBounds = visibleGroundBounds(camera, outdoor[0]?.y ?? 0.33, 12);
      const stamp = city.mapCity && !overlay && !hidden && !library && !crowd?.detail && !chosenLook()
        ? walkerStamp(camera, surveyChanges(), renderTick, minute, crowd?.at, eye ? 1 : crowdShare(robotPx, project.id, selectedId)) : null;
      const wide = kept = city.mapCity && library?.of && !overlay && !hidden && !crowd?.detail && !chosenLook() && camera.scale > crowded
        ? wideCrowd(kept, camera, renderTick, street, outdoor[0]?.y ?? 0.33, [library.of, looks, selectedId, surveyChanges(), crowd?.at, walkLinks, recordedCohortMoving, minute && Math.floor(minute)]) : null;
      if (city.mapCity && Number.isFinite(pavementMs) && outdoor.some(a => a.obstructed && !a.walled && (staying.size || crowd?.at?.[a.id]))) yield* prepareCrowdGround(city, city.mapCity);
      yield* squares.draw(stamp ?? wide?.stamp ?? null, !colosseumStands(city.mapCity) && (minute === undefined || showIsOn(minute)) ? outdoor : noShow, staying, crowd?.detail ? undefined : crowd?.at, seed, wide?.tick ?? renderTick, street, wide?.bounds ?? squareBounds, (square, existing) => {
        reserved.push(square);
        if (crowd?.detail) {
          if (!speakers.has(square.id) && (square.activity === "talking" || square.activity === "listening")) square = { ...square, activity: "browsing" };
        }
        const group = existing ? walkerGroupColor(square.id, namedGroups) : (groupCycle[hashId(square.id) % groupCycle.length] ?? "blue");
        const pose = existing && { ...existing, at: [square.x, square.y, square.z], heading: square.heading, moving: square.moving,
          stride: square.stride, step: undefined, ...(square.activity === "sitting" && { posture: "seated" }), activity: square.activity };
        pushWalker(spot(square.x, square.y, square.z, square.heading, square.stride), group, square.id, !square.id.includes("."), square.moving, pose,
          square.groupSize, false, false, square.activity, square.dog);
      }, offCarriageway);
      if (city.bleachers && !crowd?.detail && !colosseumStands(city.mapCity)) bowlSpectators(city.bleachers, camera, !overlay?.amount, minute, (seat, i, sitting) =>
        pushWalker(spot(seat.x, seat.y, seat.z, seat.heading ?? 0, sitting ? 0 : 0.55), groupCycle[i % groupCycle.length] ?? "coral", `bowl.${i}`, false, !sitting, undefined, 1, false, false, sitting ? "sitting" : "walking"));
      yield;
      for (const pose of formedWalkers) {
        if (staying.has(pose.id)) continue;
        const at = pose.at;
        if (!at || at.length < 3) continue;
        const x = at[0]!, y = at[1]!, z = at[2]!;
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
        const named = !pose.id.includes("."), here = Math.round(x * 20) * 1e6 + Math.round(z * 20);
        // Of several unnamed people the run puts on one spot of a real street, one is drawn.
        if (city.mapCity && !named && !pose.inside && spots.has(here)) continue;
        if (!pose.inside && pose["mode"] !== "cycle" && !hidden?.(pose.id, x, z)) { reserved.push({ x, y, z }); spots.add(here); }
        const group = walkerGroupColor(pose.id, namedGroups);
        pushWalker(spot(x, y, z, pose.heading ?? 0, pose.stride ?? 0), group, pose.id, named, Boolean(pose.moving), pose,
          pose.groupSize ?? 1, Boolean(pose.guide), Boolean(pose.child));
      }

      yield;
      const { dotAlpha } = namedLod;
      const { models, mixCars } = vehicleLooks();
      // Crossfade road vehicles (cars, vans, taxis) to far dots when zoomed out, and draw far dots for transit riders.
      if (vehicles?.length) {
        for (const vehicle of vehicles) {
          const isRoad = vehicle.mode !== undefined && ROAD_DOT_MODES.has(vehicle.mode);
          const at = vehicle.at;
          if (!isRoad) {
            const key = vehicle.rideId || vehicle.id;
            keptVehicles.push(local && key && vehicle.mode === "cycle" && !vehicle.vehicleModel && !vehicle.parked && !vehicle.child
              ? { ...vehicle, ...cycleAppearance(key, 0, models[0], true) } : vehicle);
          } else if (!vehicle.offstage && at && at.length >= 3 && Number.isFinite(at[0]) && Number.isFinite(at[1]) && Number.isFinite(at[2])) {
            const p = camera.project([at[0]!, at[1]!, at[2]!]);
            const inView = p.x >= -margin - 16 && p.x <= camera.w + margin + 16 && p.y >= -margin - 16 && p.y <= camera.h + margin + 16;
            const { dotAlpha: vDotAlpha, meshAlpha: vMeshAlpha } = inView && eye ? roadVehicleLod(pixelsAt(2.3, p.depth)) : viewVehicleLod;
            if (inView && vDotAlpha > 0 && !vehicle.parked) {
              ensureDotCapacity(dotCount + 1);
              const group = roadDotGroup(vehicle.mode, String(vehicle.id ?? ""));
              writeDotInstance(dotBuffer, dotCount * DOT_INSTANCE_FLOATS, at[0]!, at[1]! + 0.6 * scale, at[2]!, group, vDotAlpha, true, vehicle.id === selectedId);
              if (ids) ids[dotCount] = vehicle.id ?? "";
              dotCount++;
              drawnWalkers++;
            }
            if (vMeshAlpha > 0) {
              const baseAlpha = typeof vehicle.alpha === "number" ? vehicle.alpha : 1;
              const visible = mixCars ? amsterdamRoad(vehicle) : vehicle;
              keptVehicles.push(vMeshAlpha < 1 ? { ...visible, alpha: baseAlpha * vMeshAlpha } : visible);
            }
          }
          if (dotAlpha <= 0 || isRoad || vehicle.offstage || vehicle.parked) continue;
          if (!at || at.length < 3) continue;
          const vx = at[0]!, vy = at[1]!, vz = at[2]!;
          if (!Number.isFinite(vx) || !Number.isFinite(vy) || !Number.isFinite(vz)) continue;
          const p = camera.project([vx, vy, vz]);
          if (p.x < -margin - 16 || p.x > camera.w + margin + 16 || p.y < -margin - 16 || p.y > camera.h + margin + 16) continue;
          const riders = namedRiders(vehicle), totalRiders = ridersShown(vehicle, riders.length);
          if (totalRiders <= 0) continue;
          const vScale = typeof vehicle.scale === "number" && vehicle.scale > 0 ? vehicle.scale : scale;
          const halfLen = vehicleCabinHalfLength(vehicle.mode) * vScale;
          const heading = typeof vehicle.heading === "number" && Number.isFinite(vehicle.heading) ? vehicle.heading : 0;
          const cos = Math.cos(heading), sin = Math.sin(heading);
          const riderY = vy + 0.95 * vScale;
          for (let i = 0; i < totalRiders; i++) {
            const riderId = riders[i];
            const named = riderId !== undefined && !riderId.includes(".");
            if ((library || calmCrowd) && !named) continue; // Under a roof: only the people a map marks show through it.
            const group = riderId !== undefined
              ? walkerGroupColor(riderId, namedGroups)
              : (groupCycle[i % groupCycle.length] ?? "coral");
            const along = totalRiders === 1 ? 0 : ((i / (totalRiders - 1)) * 2 - 1) * halfLen;
            const across = totalRiders > 2 ? (i % 2 === 0 ? 0.22 : -0.22) * vScale : 0;
            const rx = vx + cos * along - sin * across;
            const rz = vz + sin * along + cos * across;
            ensureDotCapacity(dotCount + 1);
            writeDotInstance(dotBuffer, dotCount * DOT_INSTANCE_FLOATS, rx, riderY, rz, group, dotAlpha, named, riderId === selectedId);
            if (ids) ids[dotCount] = riderId ?? String(vehicle.id) + "/" + i;
            dotCount++;
            drawnWalkers++;
          }
        }
      }

      yield;
      const openArea = cutawayArea(city, overlay);
      const byProfile = crowd && "byProfile" in crowd ? (crowd as { byProfile?: Readonly<Record<string, number>> }).byProfile : undefined;
      // Riders draw along their cycle links as people on bikes, and leave the walking crowd.
      const riders = cycleLinks ? placeRiders({ rows: cycleLinks, bounds: visibleGroundBounds(camera, ROAD_Y, 12), clock: renderTick, residentScale: street,
        y: ROAD_Y, library: !!library, maxTotal: MAX_CROWD_DRAW - drawnWalkers }, (at, moving, id, slot) => pushWalker(at, "green", id, false, moving,
        // The ridden bike only draws close up; a far rider is a dot and needs no pose.
        eye || crowdLod.robotAlpha > 0 ? { id, mode: "cycle", at: [at[0]!, at[1]!, at[2]!], heading: at[3]!, stride: at[4]!, scale, moving, driver: id, ...cycleAppearance(id, slot, models[slot], local) } : undefined)) : 0;
      const drivingCrowd = (byProfile?.["car"] ?? 0) + (byProfile?.["van"] ?? 0) + (byProfile?.["taxi"] ?? 0) + riders;
      const walkCrowd = crowd ? { ...crowd, travelling: Math.max(0, crowd.travelling - drivingCrowd) } : undefined;
      const needStreets = Boolean(walkCrowd && walkCrowd.travelling > recordedCohortMoving);

      if (crowd?.detail) {
        const areas = openArea && !outdoorIds.has(openArea.id) ? [...outdoor, openArea] : outdoor;
        const platformRiders = new Set(walkers.filter(walker => walker.platformFlow).map(walker => walker.id));
        resolvePeople(crowd.detail, progress, squareBounds, areas, person => {
          const { id, x, y, z, heading, moving, activity } = person;
          if (platformRiders.has(id)) return;
          const group = groupCycle[hashId(id) % groupCycle.length] ?? "blue";
          const [dx, dz] = person.stride === undefined ? [0, 0] : surveyStep(city.mapCity ?? "", "walkShift", x, z);
          pushWalker(spot(x + dx, y, z + dz, heading, person.stride ?? 0), group, id, false, moving, undefined, 1, false, false, activity);
        }, offCarriageway, tickSeconds, reserved, crowd.at, room ??= pavementRoom(city.streetPaths?.walkways ?? []), wallBlocked, groundAt);
      } else if (walkCrowd && (needStreets || (openArea && !outdoorIds.has(openArea.id) && (walkCrowd.at[openArea.id] ?? 0) > 0))) {
        const idx = getCrowdIndex(needStreets);
        const groundY = idx.polylines[0]?.points[1] ?? openArea?.y ?? 0.33;
        const bounds = visibleGroundBounds(camera, groundY, 12);
        // A real eye's box round the ground it sees holds as much ground again beside it: skip that before placing.
        const view = visibleGroundEdges(camera, groundY, 12);
        // Anonymous dots are last in the buffer. A redraw of the same instant can reuse that untouched tail.
        const start = dotCount, total = drawnWalkers, body = robots.length;
        const person = ([at, group, id, moving, size, guide, child]: Marked): void =>
          pushWalker(at, group, id, false, moving, undefined, size, guide, child, moving ? undefined : size > 1 ? "talking" : "browsing");
        const same = keptWalkers(wide, walkCrowd.travelling, MAX_CROWD_DRAW - total, reserved, camera.scale);
        if (same) {
          for (const figure of same.far) far.push(figure);
          drawnWalkers += same.far.length; same.marked.forEach(person);
        } else if (sameCrowdTail(cached, stamp, walkCrowd.travelling, recordedCohortMoving, selectedId, start, total, walkLinks, reserved)) {
          drawnWalkers += cached.count; dotCount += cached.dots; robots.push(...cached.bodies);
        } else {
          const first = far.length, ways = walkRoom(idx), place = function* (wide: WideCrowd | null): WorkSteps<Marked[]> {
            const marked: Marked[] = [];
            beyond = !!wide;
            yield* visibleCrowdSteps({
              index: idx, share: stamp?.share, bounds: wide?.bounds ?? bounds, wallBlocked, room: ways, others: reserved, minute, eye: eye?.eye, view: wide?.edges ?? view,
              crowd: walkCrowd, walkLinks, recordedMoving: recordedCohortMoving, seed, renderTick: wide?.tick ?? renderTick,
              residentScale: street, openCutaway: openArea, maxTotal: Math.max(0, MAX_CROWD_DRAW - drawnWalkers),
              emit: (at, group, id, moving, size = 1, guide = false, child = false) => {
                const before = far.length;
                person([at, group, id, moving, size, guide, child]);
                if (wide && far.length === before) marked.push([Float64Array.from(at), group, id, moving, size, guide, child]);
              },
            }, pavementMs);
            beyond = false;
            return marked;
          };
          const marked = yield* place(wide);
          if (wide && drawnWalkers < MAX_CROWD_DRAW) wide.walkers = !ways?.settled ? undefined : { far: far.slice(first), marked, travelling: walkCrowd.travelling, reserved };
          else if (wide) {
            // The crowd beyond the canvas would take the places of those on it.
            kept = null; crowded = camera.scale;
            far.length = first; robots.length = body; dotCount = start; drawnWalkers = total;
            yield* place(null);
          }
          coming = !!ways && !ways.settled;
        }
        if (stamp && !coming) prior = { stamp, travelling: walkCrowd.travelling, recorded: recordedCohortMoving, selected: selectedId, start, total, links: walkLinks, count: drawnWalkers - total, dots: dotCount - start, bodies: robots.slice(body), reserved };
      }

      return { dots: dotCount > 0 ? { data: dotBuffer, count: dotCount, ids } : null,
        robots, far, vehicles: keptVehicles, coming, drawnWalkers, drawnDots: dotCount, drawnRobots: robots.length,
      };
    },
  };
}
