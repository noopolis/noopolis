import type { SampledPath } from "../../../shared/layout/street-paths-graph.ts";
import { overlaps, rectangle } from "../../../shared/layout/street-parking-geometry.ts";

export type TransitMode = "bus" | "train" | "tram";

export interface TransitBody { at?: number[]; size?: number[]; [key: string]: unknown }

export interface TransitStop {
  id: string;
  distance: number;
  ride: number[];
  physicalId: string;
  stations?: number[][];
  path: SampledPath;
  [key: string]: unknown;
}

export interface TransitLine {
  id: string;
  terminal?: string;
  length: number;
  stops: TransitStop[];
  depot?: { stop: string; stalls: number[][] };
  [key: string]: unknown;
}

export interface Dispatch { line: TransitLine; stop: TransitStop; stall?: number[] }
export interface RailDispatch extends Dispatch { body: { at: number[]; size: number[] } }

type Footprint = ReturnType<typeof rectangle> & { base: number; top: number };

const envelopes: Record<TransitMode, number[]> = { bus: [4.32, 1.23, 1.46], train: [6, 1.12, 1.55], tram: [4.2, 1.04, 1.38] };

export const transitSize = (mode: TransitMode, scale: number): number[] => envelopes[mode].map(value => +(value * scale).toFixed(5));

function footprint(at: number[], size: number[]): Footprint {
  return { ...rectangle(at[0]!, at[2]!, Math.cos(at[3]!), Math.sin(at[3]!), size[0]! / 2 + .01, size[1]! / 2 + .01),
    base: at[1]!, top: at[1]! + size[2]! };
}

function occupiedSpace(bodies: (TransitBody | undefined)[]): Footprint[] {
  return bodies.filter(body => body?.at?.length === 4 && body?.size?.length === 3)
    .map(body => footprint(body!.at!, body!.size!));
}

function fits(space: Footprint, occupied: Footprint[]): boolean {
  return occupied.every(other => space.top <= other.base || other.top <= space.base || !overlaps(space, other));
}

function stopPose(stop: TransitStop): number[] {
  if (stop.stations) return stop.stations[0]!.slice(1);
  const pose = stop.path.at(0)!;
  return [...pose.at, pose.heading];
}

// Every connected track gets one train. If an authored body is at the
// terminal, dispatch at another physical platform on that same track.
export function railDispatches(lines: TransitLine[], mode: TransitMode, scale: number, bodies: TransitBody[] = []): RailDispatch[] | null {
  const occupied = occupiedSpace(bodies), size = transitSize(mode, scale), dispatches: RailDispatch[] = [];
  for (const line of lines) {
    const stop = line.stops.find(stop => fits(footprint(stopPose(stop), size), occupied));
    if (!stop) return null;
    const at = stopPose(stop);
    occupied.push(footprint(at, size));
    dispatches.push({ line, stop, body: { at, size } });
  }
  return dispatches;
}

// Spread starts round each circuit before putting a second bus in the same
// neighborhood. The same ordered set supplies the count limit and exact fleet.
export function busDispatches(lines: TransitLine[], scale: number, occupied: TransitBody[] = []): Dispatch[] {
  const obstacles = occupiedSpace(occupied), ordered: Dispatch[] = [], size = transitSize("bus", scale);
  // A line with a depot has one stall per bus, so its fleet is at most its stall count.
  const stallsLeft = new Map(lines.filter(line => line.depot).map(line => [line, [...line.depot!.stalls]]));
  const circuits = lines.map(line => ({
    line, starts: [] as TransitStop[], stops: line.stops.map(stop => ({ stop, space: footprint(stopPose(stop), size) })),
  }));
  for (;;) {
    let best = undefined as { circuit: (typeof circuits)[number]; candidate: (typeof circuits)[number]["stops"][number] } | undefined;
    let priority = -Infinity;
    for (const circuit of circuits) {
      const { line, starts } = circuit;
      // Schedule at most one bus per four local stops on longer circuits,
      // leaving junctions clear when a terminal layover bunches departures.
      // On a short out-and-back, the two opposite berths can both dispatch.
      const operatingLimit = Math.max(2, Math.ceil(line.stops.length / 4));
      if (starts.length >= operatingLimit) continue;
      for (const candidate of circuit.stops) {
        if (!fits(candidate.space, obstacles)) continue;
        const nearest = starts.length ? Math.min(...starts.map(other => {
          const gap = Math.abs(other.distance - candidate.stop.distance);
          return Math.min(gap, line.length - gap);
        })) : Infinity;
        if (nearest < 2 * size[0]!) continue;
        const score = !starts.length ? (candidate.stop.id === line.terminal ? Infinity : Number.MAX_VALUE) : nearest;
        if (!best || score > priority) {
          best = { circuit, candidate };
          priority = score;
        }
      }
    }
    if (!best) return ordered;
    const { circuit, candidate } = best;
    obstacles.push(candidate.space);
    circuit.starts.push(candidate.stop);
    // The day starts with buses spread round the circuit, in service; each still
    // owns a stall in the depot where it parks outside service hours.
    const stalls = stallsLeft.get(circuit.line), stall = stalls?.shift();
    ordered.push({ line: circuit.line, stop: candidate.stop, ...(stall ? { stall } : {}) });
    if (stalls && !stalls.length) circuits.splice(circuits.indexOf(circuit), 1);
  }
}

export function defaultBusCount(lines: TransitLine[], maximum: number): number {
  return Math.min(maximum, lines.reduce((count, line) => count + Math.ceil(line.stops.length / 6), 0));
}

// The buses a city runs: the project's own count, else its behavior's fleet within the space there is,
// else one bus for every six stops.
export function busFleet(lines: TransitLine[], maximum: number, count: number | undefined, fleet: number | undefined): number {
  return count ?? (fleet === undefined ? defaultBusCount(lines, maximum) : Math.min(maximum, fleet));
}
