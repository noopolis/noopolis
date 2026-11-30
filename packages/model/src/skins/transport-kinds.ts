// A transport kind is the network it rides times how it serves riders; a behavior preset tunes it.
// Skins only dress a kind and its network: the same road line is a bus, a freight truck or a chariot.
// Prior art: GTFS route types, and Cities: Skylines' split of vehicle AI from vehicle asset.
import { z } from "zod";
import { travelModeId } from "../project/world-transport-modes.ts";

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

// How a skin draws a network: rail dressed as water is a canal along the same track.
export const networkDressingSchema = z.strictObject({ drawAs: z.enum(transportNetworks) });
export type NetworkDressing = z.infer<typeof networkDressingSchema>;

const kind = (network: TransportKind["network"], service: TransportKind["service"]): TransportKind =>
  Object.freeze({ network, service });

// Today's transit, mapped onto kinds. Simulation behavior is unchanged; this only names what exists.
export const transportKindIds = ["walk", "bicycle", "car", "horse", "cart", "boat", "bus", "train", "tram"] as const;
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
});

/** The transport kind a trip mode ("Bus", "Walk", "rail") rides, or undefined for an unknown mode. */
export function transportKindOf(mode: unknown): TransportKindId | undefined {
  const id = travelModeId(mode);
  return transportKindIds.find((kind) => kind === id);
}

/** The transport kinds a city's public transport setting runs: buses ride road lines, rail a train or tram line. */
export function serviceKinds(service: { buses?: unknown; rail?: { mode?: string } } | undefined): TransportKindId[] {
  const kinds: TransportKindId[] = [];
  if (service?.buses) kinds.push("bus");
  const rail = transportKindOf(service?.rail?.mode);
  if (rail === "train" || rail === "tram") kinds.push(rail);
  return kinds;
}

// The kinds that run as lines on a timetable, and how they run when no behavior preset says otherwise.
export const lineKindIds = ["bus", "train", "tram"] as const;
export type LineKindId = (typeof lineKindIds)[number];
export const lineDefaults: Readonly<Record<LineKindId, Readonly<{ speed: number; dwell: number }>>> = Object.freeze({
  bus: Object.freeze({ speed: 12, dwell: 15 }),
  train: Object.freeze({ speed: 19, dwell: 15 }),
  tram: Object.freeze({ speed: 15, dwell: 15 }),
});
