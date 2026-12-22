// Pure, deterministic live departure calculator for any station and platform.
// Reads the simulation's actual service circuits and live vehicle poses so
// pause, seek and replay always show the exact arrival minutes of real trains.

export interface ServiceStopSchedule {
  readonly id: string;
  readonly dwell_ticks: number;
  readonly travel_ticks: number;
}

export interface ServiceCircuit {
  readonly mode?: string | undefined;
  readonly stops: readonly ServiceStopSchedule[];
}

export interface LiveTransitVehicle {
  readonly id: string;
  readonly service: string;
  readonly stop?: string | undefined;
  readonly nextStop?: string | undefined;
  readonly progress?: number | undefined;
  readonly waiting?: boolean | undefined;
  readonly dwellSince?: number | undefined;
  readonly dwellUntil?: number | undefined;
}

export interface PlatformDepartureSpec {
  readonly stationId: string;
  readonly platformLabel: string;
  /** Stop ids on this platform (for one track or a shared stair board). */
  readonly stopIds: readonly string[];
  /** Optional service id filter; omit to include every service calling at stopIds. */
  readonly services?: readonly string[] | undefined;
  /** Optional custom line and destination formatter for a city's transit naming. */
  readonly formatService?: (
    serviceId: string,
    targetStopId: string,
    stops: readonly ServiceStopSchedule[],
  ) => { readonly line: string; readonly destination: string };
}

export interface StationDeparture {
  readonly vehicleId: string;
  readonly serviceId: string;
  readonly stopId: string;
  readonly line: string;
  readonly destination: string;
  readonly remainingTicks: number;
  readonly remainingSeconds: number;
  readonly minutes: number;
  readonly atPlatform: boolean;
}

function defaultLineLabel(serviceId: string): string {
  const clean = serviceId.replace(/^line-/, "").replace(/^(rail|train|bus|tram|subway)-line\//, "");
  return clean.toUpperCase();
}

function defaultDestination(
  serviceId: string,
  targetStopId: string,
  stops: readonly ServiceStopSchedule[],
): { readonly line: string; readonly destination: string } {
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
  const dwelling = vehicle.stop !== undefined && (vehicle.waiting === true || progress === 0);

  if (dwelling && vehicle.stop === targetId) {
    return { ticks: 0, atPlatform: true };
  }

  let curIdx = -1;
  let remaining = 0;

  if (dwelling && vehicle.stop !== undefined) {
    curIdx = stops.findIndex((s) => s.id === vehicle.stop);
    if (curIdx < 0) return undefined;
    const stopSched = stops[curIdx]!;
    const dwellLeft = Number.isFinite(vehicle.dwellUntil)
      ? Math.max(0, Number(vehicle.dwellUntil) - renderTick)
      : Number.isFinite(vehicle.dwellSince)
        ? Math.max(0, Number(vehicle.dwellSince) + stopSched.dwell_ticks - renderTick)
        : stopSched.dwell_ticks;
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

/** Formats remaining seconds as a crisp departure-board minute readout. */
export function formatDepartureMinutes(remainingSeconds: number, atPlatform: boolean): string {
  if (atPlatform || remainingSeconds < 20) return "0 min";
  return `${Math.max(1, Math.ceil(remainingSeconds / 60))} min`;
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
      const remainingSeconds = Math.max(0, eta.ticks * stepSec);
      const minutes = eta.atPlatform || remainingSeconds < 20 ? 0 : Math.max(1, Math.ceil(remainingSeconds / 60));
      const labels = (spec.formatService ?? defaultDestination)(vehicle.service, stopId, circuit.stops);
      const entry: StationDeparture = {
        vehicleId: vehicle.id,
        serviceId: vehicle.service,
        stopId,
        line: labels.line,
        destination: labels.destination,
        remainingTicks: eta.ticks,
        remainingSeconds,
        minutes,
        atPlatform: eta.atPlatform,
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
