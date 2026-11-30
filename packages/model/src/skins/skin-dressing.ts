// How a skin dresses what moves and what it moves on. Looks only: a dressed bus keeps the bus line's path,
// timing and stops, it is just drawn as a carriage. Engines keep one model per id below and choose by id,
// never by skin, so a new costume is a registry entry.
import { z } from "zod";
import { transportNetworks } from "./transport-kinds.ts";

// The vehicle models an engine can draw. A transport kind names one; without one it draws its own.
export const vehicleModels = [
  "car", "bus", "tram", "train", "bicycle", "horse", "cart", "boat",
  // A covered four-wheeled coach behind a pair of horses (a raeda).
  "carriage",
  // A heavy solid-wheeled wagon behind a yoke of oxen (a plaustrum).
  "ox-wagon",
  // A wooden boat with a mast and a square sail.
  "sailboat",
] as const;
export type VehicleModel = (typeof vehicleModels)[number];

// The surfaces an engine can paint a network in. Paint only: every face keeps its corners.
export const networkSurfaces = [
  // Roads.
  "asphalt", "stone-paving",
  // Footways.
  "concrete", "packed-earth",
  // Track beds.
  "ballast", "cart-ruts", "canal",
] as const;
export type NetworkSurface = (typeof networkSurfaces)[number];

// How a skin draws a network: rail dressed as water is a canal along the same track, and a road can be laid
// in stone. `drawAs` says what the network passes for, `surface` what it is painted in.
export const networkDressingSchema = z.strictObject({
  drawAs: z.enum(transportNetworks).optional(),
  surface: z.enum(networkSurfaces).optional(),
});
export type NetworkDressing = z.infer<typeof networkDressingSchema>;

// The street furniture an engine can draw, by kind. A skin picks one style per kind.
export const furnitureStyles = {
  // The light along a footway.
  lamp: ["lamp-post", "torch"],
  // A signed stop beside a road or track.
  stop: ["sign-post", "milestone"],
  // A line's terminal: a canopy with a name board.
  station: ["shelter", "portico"],
  // Where a footway crosses a road.
  crossing: ["zebra", "stepping-stones"],
} as const;
export type FurnitureKind = keyof typeof furnitureStyles;
export type FurnitureStyle<K extends FurnitureKind = FurnitureKind> = (typeof furnitureStyles)[K][number];

export const furnitureDressingSchema = z.strictObject({
  lamp: z.enum(furnitureStyles.lamp).optional(),
  stop: z.enum(furnitureStyles.stop).optional(),
  station: z.enum(furnitureStyles.station).optional(),
  crossing: z.enum(furnitureStyles.crossing).optional(),
});
export type FurnitureDressing = z.infer<typeof furnitureDressingSchema>;

// How one transport kind is dressed: its display name and, optionally, the model its vehicles are drawn as.
export const transportDressingSchema = z.strictObject({
  name: z.string().min(1),
  model: z.enum(vehicleModels).optional(),
});
export type TransportDressing = z.infer<typeof transportDressingSchema>;
