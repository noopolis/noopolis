// A transport kind is the network it rides times how it serves riders; a behavior preset tunes it.
// Skins only dress a kind and its network: the same road line is a bus, a freight truck or a chariot.
// Prior art: GTFS route types, and Cities: Skylines' split of vehicle AI from vehicle asset.
import { z } from "zod";
import { travelModeId } from "../project/world-transport-modes.ts";
import { modeSpeedUnitsPerMinute } from "./travel-speeds.ts";

export const transportNetworks = ["road", "rail", "water", "air", "foot"] as const;
export const transportServices = ["line", "on-demand", "private"] as const;

// How a line runs. Only what the compiled Simfile carries is here: a line's speed sets each stop's
// travel ticks, its dwell the terminal layover, and its fleet the vehicles it starts with.
export const transportTuningSchema = z.strictObject({
  // Street metres a vehicle covers per simulated minute, at the street layout's scale.
  speed: z.number().positive().optional(),
  // Minutes a line vehicle lays over at its terminal before the next departure.
  dwell: z.number().positive().optional(),
  // Vehicles a road line starts with when the project names no fleet size. Rail runs one per track.
  fleet: z.number().int().positive().optional(),
});

export const transportKindSchema = z.strictObject({
  network: z.enum(transportNetworks),
  service: z.enum(transportServices),
});

export type TransportNetwork = (typeof transportNetworks)[number];
export type TransportTuning = z.infer<typeof transportTuningSchema>;
export type TransportKind = z.infer<typeof transportKindSchema>;

const kind = (network: TransportKind["network"], service: TransportKind["service"]): TransportKind =>
  Object.freeze({ network, service });

// Today's transit, mapped onto kinds. Simulation behavior is unchanged; this only names what exists.
export const transportKindIds = ["walk", "bicycle", "car", "horse", "cart", "boat", "bus", "train", "tram", "subway", "ferry"] as const;
export type TransportKindId = (typeof transportKindIds)[number];
export const transportKinds: Readonly<Record<TransportKindId, TransportKind>> = Object.freeze({
  walk: kind("foot", "private"),
  bicycle: kind("road", "private"),
  car: kind("road", "private"),
  horse: kind("road", "private"),
  cart: kind("road", "private"),
  boat: kind("water", "private"),
  bus: kind("road", "line"),
  train: kind("rail", "line"),
  tram: kind("rail", "line"),
  subway: kind("rail", "line"),
  ferry: kind("water", "line"),
});

/** The transport kind a trip mode ("Bus", "Walk", "rail") rides, or undefined for an unknown mode. */
export function transportKindOf(mode: unknown): TransportKindId | undefined {
  const id = travelModeId(mode);
  return transportKindIds.find((kind) => kind === id);
}

/** The transport kinds a city's public transport setting runs: explicit lines, or legacy buses and rail. */
export function serviceKinds(
  service: { lines?: readonly { mode?: string | undefined }[] | undefined; buses?: unknown; rail?: { mode?: string | undefined } | undefined } | undefined,
): TransportKindId[] {
  const kinds: TransportKindId[] = [];
  const add = (kind: TransportKindId | undefined): void => {
    if (kind && !kinds.includes(kind)) kinds.push(kind);
  };
  if (Array.isArray(service?.lines)) {
    for (const line of service.lines) add(transportKindOf(line.mode));
  }
  if (service?.buses) add("bus");
  const rail = transportKindOf(service?.rail?.mode);
  if (rail === "train" || rail === "tram" || rail === "subway") add(rail);
  return kinds;
}

// The kinds that run as lines on a timetable, and how they run when no behavior preset says otherwise.
export const lineKindIds = ["bus", "train", "tram", "subway", "ferry"] as const;
export type LineKindId = (typeof lineKindIds)[number];
export const lineDefaults: Readonly<Record<LineKindId, Readonly<{ speed: number; dwell: number }>>> = Object.freeze({
  bus: Object.freeze({ speed: Math.round(modeSpeedUnitsPerMinute("bus", 1)), dwell: 0.25 }),
  train: Object.freeze({ speed: Math.round(modeSpeedUnitsPerMinute("train", 1)), dwell: 0.25 }),
  tram: Object.freeze({ speed: Math.round(modeSpeedUnitsPerMinute("tram", 1)), dwell: 0.25 }),
  subway: Object.freeze({ speed: Math.round(modeSpeedUnitsPerMinute("subway", 1)), dwell: 0.25 }),
  ferry: Object.freeze({ speed: Math.round(modeSpeedUnitsPerMinute("ferry", 1)), dwell: 0.5 }),
});
