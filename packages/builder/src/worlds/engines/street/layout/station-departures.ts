// Pure, deterministic live departure calculator for any station and platform.
// Reads the simulation's actual service circuits and live vehicle poses so
// pause, seek and replay always show the exact arrival minutes of real trains.
import { CITY_UNIT, nativeWorld, type Society } from "@noopolis/model";
import { stationTracks } from "./city-station-tracks.ts";
import { resolveCityTransit, sliceLineSegments } from "./city-transit-hubs.ts";
import type { Point2 } from "./street-path-types.ts";

export interface ServiceStopSchedule {
  readonly id: string;
  readonly dwell_ticks: number;
  readonly travel_ticks: number;
}

export interface ServiceCircuit {
  readonly mode?: string | undefined;
  readonly stops: readonly ServiceStopSchedule[];
}

export type DepartureStatus = "on_time" | "delayed" | "cancelled";

export interface LiveTransitVehicle {
  readonly id: string;
  readonly service: string;
  readonly stop?: string | undefined;
  readonly nextStop?: string | undefined;
  readonly progress?: number | undefined;
  readonly waiting?: boolean | undefined;
  readonly layoverUntil?: number | undefined;
  readonly dwellSince?: number | undefined;
  readonly dwellUntil?: number | undefined;
  readonly delayed?: boolean | undefined;
  readonly cancelled?: boolean | undefined;
  readonly delayTicks?: number | undefined;
  readonly delaySeconds?: number | undefined;
  readonly status?: string | undefined;
}

export interface PlatformDepartureSpec {
  readonly stationId: string;
  readonly platformLabel: string;
  /** Stop ids on this platform (for one track or a shared stair board). */
  readonly stopIds: readonly string[];
  /** Optional service id filter; omit to include every service calling at stopIds. */
  readonly services?: readonly string[] | undefined;
  /** Optional custom line, destination and intermediate-stops formatter for a city's transit naming. */
  readonly formatService?: (
    serviceId: string,
    targetStopId: string,
    stops: readonly ServiceStopSchedule[],
  ) => { readonly line: string; readonly destination: string; readonly viaLines?: readonly [string, string] | undefined };
}

export interface StationDeparture {
  readonly vehicleId: string;
  readonly serviceId: string;
  readonly stopId: string;
  readonly line: string;
  readonly destination: string;
  readonly viaLines?: readonly [string, string] | undefined;
  readonly remainingTicks: number;
  readonly remainingSeconds: number;
  readonly minutes: number;
  readonly atPlatform: boolean;
  readonly status: DepartureStatus;
  readonly delayMinutes: number;
}

function defaultLineLabel(serviceId: string): string {
  const clean = serviceId.replace(/^line-/, "").replace(/^(rail|train|bus|tram|subway)-line\//, "");
  return clean.toUpperCase();
}

function defaultDestination(
  serviceId: string,
  targetStopId: string,
  stops: readonly ServiceStopSchedule[],
): { readonly line: string; readonly destination: string; readonly viaLines?: readonly [string, string] | undefined } {
  const idx = stops.findIndex((s) => s.id === targetStopId);
  const reverse = targetStopId.endsWith("-r");
  let terminus = stops[stops.length - 1]?.id ?? "";
  if (idx >= 0) {
    // Walk forward until direction flips or the circuit ends.
    for (let step = 1; step < stops.length; step++) {
      const candidate = stops[(idx + step) % stops.length]!;
      if (candidate.id.endsWith("-r") !== reverse) {
        terminus = stops[(idx + step - 1) % stops.length]!.id;
        break;
      }
      terminus = candidate.id;
    }
  }
  const dest = terminus.replace(/-r$/, "").replace(/[-_]+/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
  return { line: defaultLineLabel(serviceId), destination: dest };
}

function ticksToStop(
  vehicle: LiveTransitVehicle,
  stops: readonly ServiceStopSchedule[],
  targetIdx: number,
  renderTick: number,
): { readonly ticks: number; readonly atPlatform: boolean } | undefined {
  const n = stops.length;
  if (n < 2) return undefined;
  const targetId = stops[targetIdx]!.id;
  const progress = Number.isFinite(vehicle.progress) ? Math.max(0, Math.min(1, Number(vehicle.progress))) : 0;
  const dwelling = vehicle.stop !== undefined
    && (vehicle.waiting === true || progress === 0 || Number.isFinite(vehicle.layoverUntil));

  if (dwelling && vehicle.stop === targetId) {
    return { ticks: 0, atPlatform: true };
  }

  let curIdx = -1;
  let remaining = 0;

  if (dwelling && vehicle.stop !== undefined) {
    curIdx = stops.findIndex((s) => s.id === vehicle.stop);
    if (curIdx < 0) return undefined;
    const stopSched = stops[curIdx]!;
    const dwellLeft = Number.isFinite(vehicle.layoverUntil)
      ? Math.max(0, Number(vehicle.layoverUntil) - renderTick)
      : Number.isFinite(vehicle.dwellUntil)
        ? Math.max(0, Number(vehicle.dwellUntil) - renderTick)
        : Number.isFinite(vehicle.dwellSince)
          ? Math.max(0, Number(vehicle.dwellSince) + stopSched.dwell_ticks - renderTick)
          : Math.max(1, Math.ceil(stopSched.dwell_ticks / 2));
    remaining = dwellLeft + stopSched.travel_ticks;
    curIdx = (curIdx + 1) % n;
  } else {
    const nextIdx = vehicle.nextStop !== undefined ? stops.findIndex((s) => s.id === vehicle.nextStop) : -1;
    const prevIdx = nextIdx >= 0
      ? (nextIdx - 1 + n) % n
      : vehicle.stop !== undefined
        ? stops.findIndex((s) => s.id === vehicle.stop)
        : -1;
    if (prevIdx < 0) return undefined;
    const leg = stops[prevIdx]!;
    remaining = (1 - progress) * Math.max(1, leg.travel_ticks);
    curIdx = (prevIdx + 1) % n;
  }

  // Accumulate dwell + travel around the circuit until reaching targetIdx.
  let guard = 0;
  while (curIdx !== targetIdx && guard < n) {
    const s = stops[curIdx]!;
    remaining += Math.max(0, s.dwell_ticks) + Math.max(1, s.travel_ticks);
    curIdx = (curIdx + 1) % n;
    guard++;
  }
  if (curIdx !== targetIdx) return undefined;
  return { ticks: remaining, atPlatform: false };
}

export interface DepartureReadoutLabels {
  readonly arriving?: string | undefined;
  readonly minutesSuffix?: string | undefined;
  readonly delayed?: string | undefined;
  readonly cancelled?: string | undefined;
}

/** Formats remaining seconds and status as a crisp departure-board readout. */
export function formatDepartureMinutes(
  remainingSeconds: number,
  atPlatform: boolean,
  status: DepartureStatus = "on_time",
  labels?: DepartureReadoutLabels,
): string {
  if (status === "cancelled") return labels?.cancelled ?? "cancelled";
  if (status === "delayed") return labels?.delayed ?? "delayed";
  if (atPlatform || remainingSeconds < 20) return labels?.arriving ?? "0 min";
  const suffix = labels?.minutesSuffix ?? "min";
  return `${Math.max(1, Math.ceil(remainingSeconds / 60))} ${suffix}`;
}

function vehicleStatus(
  vehicle: LiveTransitVehicle,
  stops: readonly ServiceStopSchedule[],
  renderTick: number,
  stepSec: number,
): { readonly status: DepartureStatus; readonly delayMinutes: number } {
  const raw = typeof vehicle.status === "string" ? vehicle.status.toLowerCase() : "";
  if (vehicle.cancelled === true || raw === "cancelled" || raw === "canceled") {
    return { status: "cancelled", delayMinutes: 0 };
  }
  let extraSeconds = 0;
  if (Number.isFinite(vehicle.delaySeconds) && Number(vehicle.delaySeconds) > 0) {
    extraSeconds = Math.max(extraSeconds, Number(vehicle.delaySeconds));
  }
  if (Number.isFinite(vehicle.delayTicks) && Number(vehicle.delayTicks) > 0) {
    extraSeconds = Math.max(extraSeconds, Number(vehicle.delayTicks) * stepSec);
  }
  if (vehicle.waiting && vehicle.stop !== undefined) {
    const sched = stops.find((s) => s.id === vehicle.stop);
    if (sched) {
      const heldTicks = Number.isFinite(vehicle.dwellUntil) && Number.isFinite(vehicle.dwellSince)
        ? Number(vehicle.dwellUntil) - Number(vehicle.dwellSince) - sched.dwell_ticks
        : Number.isFinite(vehicle.dwellSince)
          ? renderTick - Number(vehicle.dwellSince) - sched.dwell_ticks
          : 0;
      if (heldTicks > 2) extraSeconds = Math.max(extraSeconds, heldTicks * stepSec);
    }
  }
  if (vehicle.delayed === true || raw === "delayed" || raw === "late" || extraSeconds >= 30) {
    return { status: "delayed", delayMinutes: Math.max(1, Math.round(extraSeconds / 60)) };
  }
  return { status: "on_time", delayMinutes: 0 };
}

/**
 * Computes the upcoming live departures for one station platform directly from
 * the simulation's service circuits and current vehicle poses.
 */
export function computePlatformDepartures(
  spec: PlatformDepartureSpec,
  services: Readonly<Record<string, ServiceCircuit>> | undefined,
  vehicles: Iterable<LiveTransitVehicle>,
  renderTick: number,
  tickSeconds: number,
  maxEntries = 2,
): StationDeparture[] {
  if (!services || !spec.stopIds.length || maxEntries <= 0) return [];
  const allowedServices = spec.services ? new Set(spec.services) : undefined;
  const stepSec = Number.isFinite(tickSeconds) && tickSeconds > 0 ? tickSeconds : 5;
  const out: StationDeparture[] = [];

  for (const vehicle of vehicles) {
    if (allowedServices && !allowedServices.has(vehicle.service)) continue;
    const circuit = services[vehicle.service];
    if (!circuit?.stops?.length) continue;
    let best: StationDeparture | undefined;
    for (const stopId of spec.stopIds) {
      const targetIdx = circuit.stops.findIndex((s) => s.id === stopId);
      if (targetIdx < 0) continue;
      const eta = ticksToStop(vehicle, circuit.stops, targetIdx, renderTick);
      if (!eta) continue;
      const state = vehicleStatus(vehicle, circuit.stops, renderTick, stepSec);
      const extraTicks = Number.isFinite(vehicle.delayTicks) && Number(vehicle.delayTicks) > 0
        ? Number(vehicle.delayTicks)
        : Number.isFinite(vehicle.delaySeconds) && Number(vehicle.delaySeconds) > 0
          ? Number(vehicle.delaySeconds) / stepSec
          : 0;
      const remainingTicks = eta.ticks + (eta.atPlatform ? 0 : extraTicks);
      const remainingSeconds = Math.max(0, remainingTicks * stepSec);
      const minutes = eta.atPlatform || remainingSeconds < 20 ? 0 : Math.max(1, Math.ceil(remainingSeconds / 60));
      const labels = (spec.formatService ?? defaultDestination)(vehicle.service, stopId, circuit.stops);
      const entry: StationDeparture = {
        vehicleId: vehicle.id,
        serviceId: vehicle.service,
        stopId,
        line: labels.line,
        destination: labels.destination,
        ...(labels.viaLines ? { viaLines: labels.viaLines } : {}),
        remainingTicks,
        remainingSeconds,
        minutes,
        atPlatform: eta.atPlatform,
        status: state.status,
        delayMinutes: state.delayMinutes,
      };
      if (!best || entry.remainingSeconds < best.remainingSeconds) best = entry;
    }
    if (best) out.push(best);
  }

  out.sort((a, b) =>
    a.remainingSeconds - b.remainingSeconds
    || a.line.localeCompare(b.line)
    || a.vehicleId.localeCompare(b.vehicleId),
  );
  return out.slice(0, maxEntries);
}

function polylineLength(points: readonly Point2[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    len += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]);
  }
  return len;
}

/**
 * Resolves live service circuits matching the simulation's lowered schedule:
 * prefers authored `nativeWorld(project).services`, and otherwise derives the
 * identical stop order, dwell_ticks, travel_ticks and layovers from baked city transit.
 */
export function resolveTransitCircuits(
  project: Society,
  tickSeconds: number,
): Readonly<Record<string, ServiceCircuit>> | undefined {
  const native = nativeWorld(project)?.services as Readonly<Record<string, ServiceCircuit>> | undefined;
  if (native && Object.keys(native).length > 0) return native;
  const network = resolveCityTransit(project);
  if (!network?.lines.length) return undefined;
  const step = Math.max(1, tickSeconds);
  const out: Record<string, ServiceCircuit> = {};
  for (const line of network.lines) {
    const k = line.stops.length;
    if (k < 2) continue;
    const isSurfaceRail = (line.mode === "train" || line.mode === "subway") && !line.underground;
    const isUndergroundSubway = line.mode === "subway" && Boolean(line.underground) && Boolean(network.stations?.length);
    const segments = sliceLineSegments(line.points, line.stops, isSurfaceRail || isUndergroundSubway ? 0.3 : 0.9);
    const tracks = isSurfaceRail ? stationTracks(network.cityId, line) : undefined;
    const speedMps = (line.speedKmh * 1000) / 3600;
    const baseDwell = Math.max(1, Math.round(line.dwellSeconds / step));
    const stops: { id: string; dwell_ticks: number; travel_ticks: number }[] = [];
    for (let i = 0; i < k - 1; i++) {
      const stop = line.stops[i]!;
      const seg = tracks?.out[i] ?? segments[i]!;
      const travel = Math.max(2, Math.round((polylineLength(seg) * CITY_UNIT) / speedMps / step));
      const dwell = stop.dwellSeconds ? Math.max(1, Math.round(stop.dwellSeconds / step)) : baseDwell;
      stops.push({ id: stop.id, dwell_ticks: dwell, travel_ticks: travel });
    }
    for (let i = k - 1; i >= 1; i--) {
      const stop = line.stops[i]!;
      const seg = tracks?.back[k - 1 - i] ?? segments[i - 1]!;
      const travel = Math.max(2, Math.round((polylineLength(seg) * CITY_UNIT) / speedMps / step));
      const dwell = stop.dwellSeconds ? Math.max(1, Math.round(stop.dwellSeconds / step)) : baseDwell;
      stops.push({ id: i === k - 1 ? stop.id : `${stop.id}-r`, dwell_ticks: dwell, travel_ticks: travel });
    }
    const runningTicks = stops.reduce((sum, s) => sum + s.dwell_ticks + s.travel_ticks, 0);
    const headwayTicks = Math.max(12, Math.round((line.headway.peak * 60) / step));
    const targetFleet = Math.max(1, Math.min(stops.length, Math.round(runningTicks / headwayTicks) || 1));
    const targetLoop = targetFleet * headwayTicks;
    if (targetLoop > runningTicks) {
      const layover = Math.min(Math.round((targetLoop - runningTicks) / 2), Math.round(headwayTicks * 0.55));
      if (layover > 0) {
        stops[0]!.dwell_ticks += layover;
        stops[k - 1]!.dwell_ticks += layover;
      }
    }
    out[`line-${line.id}`] = { mode: line.mode, stops };
  }
  return out;
}
