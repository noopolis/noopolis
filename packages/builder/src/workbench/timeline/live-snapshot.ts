// Compact diagnostic snapshot of the live world, active vehicles, walkers, and proximity lock clusters.
import type { Society } from "@noopolis/model";
import type { FrameAgent, FrameVehicle, LiveFrame, Pose } from "../../simulation/live/index.ts";
import { timeText } from "./live-log.ts";

export interface LiveStateSnapshotInput {
  project: Pick<Society, "id" | "name" | "people">;
  frame: LiveFrame;
  previousFrame?: LiveFrame | null | undefined;
  minute?: number | undefined;
  speed: number;
  running: boolean;
  followingId?: string | null | undefined;
  selectedId?: string | null | undefined;
  clusterRadius?: number | undefined;
}

export interface SnapshotVehicle {
  id: string;
  mode: string;
  service?: string;
  at?: number[];
  route?: string;
  progress?: number;
  stop?: string;
  state: string;
  navigation?: string;
  stalled?: boolean;
  riders?: string[];
}

export interface SnapshotWalker {
  id: string;
  name: string;
  at?: number[];
  place?: string;
  to?: string;
  navigation?: string;
  footStage?: string;
  awaitingEntry?: boolean;
  vehicleId?: string;
  stalled?: boolean;
}

export interface SnapshotClusterParticipant {
  kind: "vehicle" | "walker";
  id: string;
  mode?: string;
  name?: string;
  at: number[];
  heading?: number;
  state?: string;
  navigation?: string;
  stalled?: boolean;
}

export interface SnapshotClusterPair {
  a: string;
  b: string;
  distance: number;
}

export interface SnapshotCluster {
  locked: boolean;
  participants: SnapshotClusterParticipant[];
  pairs: SnapshotClusterPair[];
}

export interface LiveStateSnapshot {
  project: { id: string; name: string };
  clock: { tick: number; time: string | null; speed: number; running: boolean };
  focus: { following: string | null; selected: string | null };
  vehicles: SnapshotVehicle[];
  walkers: SnapshotWalker[];
  clusters: SnapshotCluster[];
}

const DEFAULT_CLUSTER_RADIUS = 5.0;
const STALLED_EPSILON = 0.05;
const LOCK_NAV_STATES = new Set(["blocked", "crowded", "waiting"]);

const round2 = (value: number): number => Math.round(value * 100) / 100;
const round3 = (value: number): number => Math.round(value * 1000) / 1000;

function roundPose(pose: Pose | undefined): number[] | undefined {
  if (!pose || pose.length < 3) return undefined;
  return pose.slice(0, 4).map((n) => (Number.isFinite(n) ? round2(n) : 0));
}

function poseDistance(a: readonly number[], b: readonly number[]): number {
  const dx = (a[0] ?? 0) - (b[0] ?? 0);
  const dy = (a[1] ?? 0) - (b[1] ?? 0);
  const dz = (a[2] ?? 0) - (b[2] ?? 0);
  return Math.hypot(dx, dy, dz);
}

function isParkedVehicle(vehicle: FrameVehicle): boolean {
  if (vehicle.service) return false;
  if (vehicle.to || vehicle.route || vehicle.waiting || vehicle.navigation) return false;
  return Boolean(vehicle.parking || vehicle.place);
}

function vehicleStateOf(vehicle: FrameVehicle): string {
  if (vehicle.navigation === "blocked") return "blocked";
  if (vehicle.waiting) return "waiting";
  if (vehicle.stop) return "stopped";
  if (vehicle.navigation) return vehicle.navigation;
  return "moving";
}

function isActiveWalker(agent: FrameAgent): boolean {
  return Boolean(
    agent.to
      || agent.footMoving
      || agent.awaitingEntry
      || agent.awaitingPlace
      || agent.navigation
      || (agent.footStage && agent.footStage !== "idle"),
  );
}

function ridersOf(vehicle: FrameVehicle): string[] | undefined {
  const ids = new Set<string>();
  if (vehicle.driver) ids.add(vehicle.driver);
  for (const passenger of vehicle.passengers ?? []) ids.add(passenger);
  return ids.size > 0 ? [...ids] : undefined;
}

function isStationary(current: Pose | undefined, previous: Pose | undefined): boolean {
  if (!current || !previous || current.length < 3 || previous.length < 3) return false;
  return poseDistance(current, previous) <= STALLED_EPSILON;
}

export function readFollowingId(target?: HTMLElement | null): string | null {
  const scoped = target?.closest<HTMLElement>(".orbit-pane")?.dataset["following"];
  if (scoped) return scoped;
  if (typeof document === "undefined") return null;
  return document.querySelector<HTMLElement>(".orbit-pane")?.dataset["following"] ?? null;
}

export function buildLiveStateSnapshot(input: LiveStateSnapshotInput): LiveStateSnapshot {
  const { project, frame, previousFrame, minute, speed, running, followingId, selectedId } = input;
  const radius = input.clusterRadius ?? DEFAULT_CLUSTER_RADIUS;

  const namesById = new Map<string, string>();
  for (const person of project.people) namesById.set(person.id, person.name);

  const prevVehicles = new Map<string, FrameVehicle>();
  for (const v of previousFrame?.vehicles ?? []) prevVehicles.set(v.id, v);

  const prevAgents = new Map<string, FrameAgent>();
  for (const a of previousFrame?.agents ?? []) prevAgents.set(a.id, a);

  const activeVehicleIds = new Set<string>();
  const vehicles: SnapshotVehicle[] = [];
  for (const v of frame.vehicles ?? []) {
    if (isParkedVehicle(v)) continue;
    activeVehicleIds.add(v.id);
    const at = roundPose(v.at);
    const state = vehicleStateOf(v);
    const prev = prevVehicles.get(v.id);
    const stalled = !v.stop && isStationary(v.at, prev?.at);
    const riders = ridersOf(v);
    vehicles.push({
      id: v.id,
      mode: v.mode || "vehicle",
      ...(v.service && { service: v.service }),
      ...(at && { at }),
      ...(v.route && { route: v.route }),
      ...(typeof v.progress === "number" && Number.isFinite(v.progress) && { progress: round3(v.progress) }),
      ...(v.stop && { stop: v.stop }),
      state,
      ...(v.navigation && { navigation: v.navigation }),
      ...(stalled && { stalled: true }),
      ...(riders && { riders }),
    });
  }

  const walkers: SnapshotWalker[] = [];
  for (const a of frame.agents) {
    if (!isActiveWalker(a)) continue;
    const at = roundPose(a.at);
    const prev = prevAgents.get(a.id);
    const stalled = isStationary(a.at, prev?.at);
    walkers.push({
      id: a.id,
      name: namesById.get(a.id) || a.id,
      ...(at && { at }),
      ...(a.place && { place: a.place }),
      ...(a.to && { to: a.to }),
      ...(a.navigation && { navigation: a.navigation }),
      ...(a.footStage && { footStage: a.footStage }),
      ...(a.awaitingEntry && { awaitingEntry: true }),
      ...(a.vehicleId && { vehicleId: a.vehicleId }),
      ...(stalled && { stalled: true }),
    });
  }

  const participants: (SnapshotClusterParticipant & { lockSignal: boolean })[] = [];
  for (const v of vehicles) {
    if (!v.at) continue;
    const lockSignal = Boolean(
      v.stalled || v.state === "blocked" || v.state === "waiting" || (v.navigation && LOCK_NAV_STATES.has(v.navigation)),
    );
    participants.push({
      kind: "vehicle",
      id: v.id,
      mode: v.mode,
      at: v.at,
      ...(v.at.length >= 4 && { heading: v.at[3] }),
      state: v.state,
      ...(v.navigation && { navigation: v.navigation }),
      ...(v.stalled && { stalled: true }),
      lockSignal,
    });
  }
  for (const w of walkers) {
    if (!w.at) continue;
    // Skip riders already represented by their active vehicle so a rider does not cluster with their own mount.
    if (w.vehicleId && activeVehicleIds.has(w.vehicleId)) continue;
    const lockSignal = Boolean(
      w.stalled || w.awaitingEntry || (w.navigation && LOCK_NAV_STATES.has(w.navigation)),
    );
    participants.push({
      kind: "walker",
      id: w.id,
      name: w.name,
      at: w.at,
      ...(w.at.length >= 4 && { heading: w.at[3] }),
      ...(w.navigation && { navigation: w.navigation }),
      ...(w.stalled && { stalled: true }),
      lockSignal,
    });
  }

  const clusters = detectClusters(participants, radius);

  return {
    project: { id: project.id, name: project.name },
    clock: {
      tick: frame.tick,
      time: minute !== undefined && Number.isFinite(minute) ? timeText(minute) : null,
      speed,
      running,
    },
    focus: {
      following: followingId ?? null,
      selected: selectedId ?? null,
    },
    vehicles,
    walkers,
    clusters,
  };
}

function detectClusters(
  participants: readonly (SnapshotClusterParticipant & { lockSignal: boolean })[],
  radius: number,
): SnapshotCluster[] {
  const count = participants.length;
  if (count < 2) return [];

  const visited = new Array<boolean>(count).fill(false);
  const clusters: SnapshotCluster[] = [];

  for (let start = 0; start < count; start++) {
    if (visited[start]) continue;
    const group: number[] = [];
    const queue = [start];
    visited[start] = true;

    while (queue.length > 0) {
      const idx = queue.shift()!;
      group.push(idx);
      const current = participants[idx]!;
      for (let next = 0; next < count; next++) {
        if (visited[next]) continue;
        const candidate = participants[next]!;
        if (poseDistance(current.at, candidate.at) <= radius) {
          visited[next] = true;
          queue.push(next);
        }
      }
    }

    if (group.length < 2) continue;

    const pairs: SnapshotClusterPair[] = [];
    for (let i = 0; i < group.length; i++) {
      const a = participants[group[i]!]!;
      for (let j = i + 1; j < group.length; j++) {
        const b = participants[group[j]!]!;
        pairs.push({ a: a.id, b: b.id, distance: round2(poseDistance(a.at, b.at)) });
      }
    }
    pairs.sort((x, y) => x.distance - y.distance);

    const locked = group.some((idx) => participants[idx]!.lockSignal);
    const members = group.map((idx): SnapshotClusterParticipant => {
      const { lockSignal: _, ...rest } = participants[idx]!;
      void _;
      return rest;
    });

    clusters.push({ locked, participants: members, pairs });
  }

  clusters.sort((a, b) => {
    if (a.locked !== b.locked) return a.locked ? -1 : 1;
    if (a.participants.length !== b.participants.length) return b.participants.length - a.participants.length;
    return (a.pairs[0]?.distance ?? Infinity) - (b.pairs[0]?.distance ?? Infinity);
  });

  return clusters;
}
