// Distance-matched walking gait calibration (foot-lock stride sync).
// All model dimensions come from robot-body-chassis.ts (metres, +X forward, Y up):
// hip height = 0.44, boot sole = 0.012. Each foot swings +/-walkLegSwing in model space,
// so one half-cycle (one step) spans 2 * walkLegSwing and one full left+right stride cycle
// spans 4 * walkLegSwing = 1.00 model units (exact zero net ground slip over stance).

const tau = 2 * Math.PI;
const minDisplacement = 1e-4;
const teleportStrideMultiplier = 8;

// Hip height of a standing robot in model units.
export const robotLegLength = 0.44;
// Peak forward/backward foot displacement in model units (+/-0.25 -> ~29.6 deg leg swing).
export const walkLegSwing = 0.25;
// Peak opposite arm swing in model units.
export const walkArmSwing = 0.16;
// Peak vertical lift on the forward-swinging foot in model units.
export const walkFootLift = 0.075;
// Subtle vertical upper-body bob at 2x stride frequency (0 when stationary).
export const walkStepBob = 0.024;
// Full left+right stride cycle length in model units: 4 * walkLegSwing = 1.00.
export const walkStrideModelUnits = 4 * walkLegSwing;
// Maximum gait phase advance per frame (radians) so 10x/60x playback stays smooth without aliasing.
export const maxWalkPhasePerFrame = 0.9;

export interface WalkGaitPose {
  mode?: string | undefined;
  at?: readonly number[] | undefined;
  scale?: number | undefined;
  child?: boolean | undefined;
  posture?: string | undefined;
  offstage?: boolean | undefined;
  moving?: boolean | undefined;
  stride?: number | undefined;
  stage?: string | undefined;
  footFlow?: string | undefined;
}

interface GaitEntry {
  x: number;
  z: number;
  phase: number;
  distance: number;
  blend: number;
  lastTick: number | undefined;
  lastStride: number | undefined;
}

export interface WalkGaitTracker {
  sample(id: string, pose: WalkGaitPose, tick?: number): number;
  distanceOf(id: string): number;
  phaseOf(id: string): number;
  passingOf(id: string): number;
  prune(activeIds: { has(id: string): boolean }): void;
  reset(): void;
}

export function walkStrideLength(scale = 1): number {
  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
  return walkStrideModelUnits * safeScale;
}

export function walkPhaseFromDistance(distance: number, scale = 1): number {
  if (!Number.isFinite(distance)) return 0;
  const cycles = distance / walkStrideLength(scale);
  const wrapped = ((cycles % 1) + 1) % 1;
  return wrapped * tau;
}

export function walkStepFromDistance(distance: number, scale = 1): number {
  if (!Number.isFinite(distance)) return 0;
  return Math.sin(walkPhaseFromDistance(distance, scale));
}

// The scale a walker's stride is measured at: its own, a child's shorter.
export function walkGaitScale(pose: WalkGaitPose): number {
  const base = typeof pose.scale === "number" && Number.isFinite(pose.scale) && pose.scale > 0 ? pose.scale : 1;
  return base * (pose.child && pose.posture !== "sleeping" ? 0.77 : 1);
}

export function createWalkGaitTracker(): WalkGaitTracker {
  const entries = new Map<string, GaitEntry>();

  function sample(id: string, pose: WalkGaitPose, tick?: number): number {
    const at = pose.at;
    if (pose.mode !== "walk" || pose.offstage || pose.posture === "sleeping" || !at || at.length < 3 || !at.every(Number.isFinite)) {
      entries.delete(id);
      return 0;
    }
    const x = at[0] ?? 0;
    const z = at[2] ?? 0;
    const scale = walkGaitScale(pose);
    const strideLen = walkStrideLength(scale);
    const waiting = !pose.moving || pose.stage === "waiting" || pose.footFlow === "waiting";
    const stride = typeof pose.stride === "number" && Number.isFinite(pose.stride) && pose.stride > 0 ? pose.stride : undefined;
    const seeded = !waiting && stride !== undefined;
    const prev = entries.get(id);

    if (!prev) {
      const phase = seeded ? walkPhaseFromDistance(stride, scale) : 0;
      const blend = seeded ? 1 : 0;
      entries.set(id, { x, z, phase, distance: seeded ? stride : 0, blend, lastTick: tick, lastStride: seeded ? stride : undefined });
      return Math.sin(phase) * blend;
    }

    const paused = tick !== undefined && prev.lastTick !== undefined && tick === prev.lastTick;
    const dist = Math.hypot(x - prev.x, z - prev.z);
    const teleported = dist > strideLen * teleportStrideMultiplier ||
      (tick !== undefined && prev.lastTick !== undefined && tick < prev.lastTick);
    const strideChanged = seeded && prev.lastStride !== stride;

    if (teleported) {
      prev.distance = seeded ? stride : 0;
      prev.phase = seeded ? walkPhaseFromDistance(stride, scale) : 0;
      prev.blend = seeded ? 1 : 0;
    } else if (strideChanged) {
      prev.distance = stride;
      prev.phase = walkPhaseFromDistance(stride, scale);
      prev.blend = 1;
    } else if (paused && dist < minDisplacement) {
      // Hold pose on a paused frame so inspection keeps the exact stride.
    } else if (!waiting && dist >= minDisplacement) {
      prev.distance += dist;
      const rawDelta = (dist / strideLen) * tau;
      const deltaPhase = Math.min(rawDelta, maxWalkPhasePerFrame);
      prev.phase = (prev.phase + deltaPhase) % tau;
      prev.blend = Math.min(1, prev.blend + 0.35);
    } else {
      // Stationary or waiting: freeze phase and ease smoothly back to neutral standing pose.
      prev.blend = Math.max(0, prev.blend - 0.25);
    }

    prev.x = x;
    prev.z = z;
    prev.lastTick = tick;
    if (seeded || stride === undefined) prev.lastStride = stride;
    return Math.sin(prev.phase) * prev.blend;
  }

  function phaseOf(id: string): number {
    return entries.get(id)?.phase ?? 0;
  }

  function prune(activeIds: { has(id: string): boolean }): void {
    for (const id of entries.keys()) if (!activeIds.has(id)) entries.delete(id);
  }

  function reset(): void {
    entries.clear();
  }

  function passingOf(id: string): number {
    const entry = entries.get(id);
    return entry ? Math.cos(entry.phase) * entry.blend : 0;
  }
  return { sample, distanceOf: (id) => entries.get(id)?.distance ?? 0, phaseOf, passingOf, prune, reset };
}
