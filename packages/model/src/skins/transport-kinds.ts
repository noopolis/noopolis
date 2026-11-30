// A transport kind is the network it rides times how it serves riders, tuned by frequency, capacity
// and movement. Skins only dress a kind: the same road line is a bus, a freight truck or a chariot.
// Prior art: GTFS route types, and Cities: Skylines' split of vehicle AI from vehicle asset.
import { z } from "zod";
import { travelModeId } from "../project/world-transport-modes.ts";

export const transportNetworks = ["road", "rail", "water", "air", "foot"] as const;
export const transportServices = ["line", "on-demand", "private"] as const;

export const transportTuningSchema = z.strictObject({
  // Minutes between departures on a line.
  frequency: z.number().positive().optional(),
  // Riders per vehicle.
  capacity: z.number().int().positive().optional(),
  // Cruising speed in metres per second, acceleration in metres per second squared.
  speed: z.number().positive().optional(),
  acceleration: z.number().positive().optional(),
  // Seconds spent at each stop.
  dwell: z.number().nonnegative().optional(),
});

export const transportKindSchema = z.strictObject({
  network: z.enum(transportNetworks),
  service: z.enum(transportServices),
  tuning: transportTuningSchema.optional(),
});

export type TransportTuning = z.infer<typeof transportTuningSchema>;
export type TransportKind = z.infer<typeof transportKindSchema>;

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
