// The corridor class registry: what physically fits on each kind of street, path, waterway or track. A class id is
// the same string the layout already writes as an edge surface (and in a walk section id), so naming a class costs
// a compiled Simfile no bytes per link. `fits` is the physical envelope: a behavior narrows it, never widens it.
// Prior art: modal filtering (Dutch "knips"), where a bollard lets bikes through and stops cars.
import { transportKindIds, type TransportKindId } from "../skins/transport-kinds.ts";
import type { SimNavigation } from "../project/simfile.ts";

export const corridorNetworks = ["foot", "road", "rail", "water"] as const;
export type CorridorNetwork = (typeof corridorNetworks)[number];

// How a behavior lets one mode use one corridor class.
export const corridorAccessRules = ["allow", "priority", "oneway", "forbid"] as const;
export type CorridorAccessRule = (typeof corridorAccessRules)[number];

export interface CorridorClassDef {
  id: string;
  network: CorridorNetwork;
  // Typical clear width in metres.
  widthM: number;
  // The modes that physically fit (the layout's envelope). Nothing outside it is ever allowed.
  fits: readonly TransportKindId[];
  // The rule a mode gets when no behavior names one; "allow" when absent.
  defaultAccess?: Readonly<Partial<Record<TransportKindId, CorridorAccessRule>>>;
  // Rails are laid in it.
  track?: boolean;
  // Headroom in metres, for corridors that pass over or under another.
  clearanceM?: number;
}

const foot: readonly TransportKindId[] = ["walk"];
const cycle: readonly TransportKindId[] = ["walk", "bicycle"];
const shared: readonly TransportKindId[] = ["walk", "bicycle", "car", "horse", "cart"];
const street: readonly TransportKindId[] = ["walk", "bicycle", "car", "horse", "cart", "bus", "tram"];

export const corridorClassIds = [
  "alley", "courtyard", "sidewalk", "crossing", "shared-street", "quay", "bike-path", "bike-bridge", "access-bridge",
  "tram-street", "ring-road", "waterway", "rail", "park-path", "entrance", "doorway", "pier", "road", "bridge",
] as const;
export type CorridorClassId = (typeof corridorClassIds)[number];

export const corridorClassRules: readonly CorridorClassDef[] = Object.freeze([
  { id: "alley", network: "foot", widthM: 1.8, fits: cycle },
  { id: "courtyard", network: "foot", widthM: 6, fits: foot },
  { id: "sidewalk", network: "foot", widthM: 2, fits: foot },
  { id: "crossing", network: "road", widthM: 3, fits: street },
  { id: "shared-street", network: "road", widthM: 5, fits: shared },
  { id: "quay", network: "road", widthM: 7, fits: shared },
  { id: "bike-path", network: "road", widthM: 2.5, fits: cycle },
  { id: "bike-bridge", network: "road", widthM: 3, fits: cycle, clearanceM: 2.5 },
  { id: "access-bridge", network: "road", widthM: 6, fits: shared, clearanceM: 2.5 },
  { id: "tram-street", network: "road", widthM: 12, fits: ["walk", "bicycle", "car", "tram", "bus"], track: true },
  { id: "ring-road", network: "road", widthM: 18, fits: street, track: true },
  { id: "waterway", network: "water", widthM: 20, fits: ["boat"] },
  { id: "rail", network: "rail", widthM: 8, fits: ["train", "tram"], track: true },
  { id: "park-path", network: "foot", widthM: 3, fits: foot },
  { id: "entrance", network: "foot", widthM: 1.5, fits: foot },
  { id: "doorway", network: "foot", widthM: 1, fits: foot },
  { id: "pier", network: "foot", widthM: 3, fits: foot },
  { id: "road", network: "road", widthM: 10, fits: street },
  { id: "bridge", network: "road", widthM: 10, fits: street, clearanceM: 4.5 },
] satisfies (CorridorClassDef & { id: CorridorClassId })[]);

export interface CorridorRegistry {
  all: readonly CorridorClassDef[];
  get: (id: string | null | undefined) => CorridorClassDef | undefined;
}

/** An open corridor class registry: the built-in classes, or any others a caller defines. */
export function createCorridorRegistry(definitions: readonly CorridorClassDef[]): CorridorRegistry {
  const byId = new Map<string | null | undefined, CorridorClassDef>();
  for (const definition of definitions) {
    if (!definition.id || byId.has(definition.id)) throw Error("Invalid or duplicate corridor class: " + definition.id);
    if (!(definition.widthM > 0)) throw Error("Corridor class " + definition.id + " needs a positive width.");
    if (!definition.fits.length || definition.fits.some((mode) => !transportKindIds.includes(mode)))
      throw Error("Corridor class " + definition.id + " must fit at least one known transport kind.");
    byId.set(definition.id, Object.freeze({ ...definition, fits: Object.freeze([...definition.fits]) }));
  }
  return Object.freeze({ all: Object.freeze([...byId.values()]), get: (id: string | null | undefined) => byId.get(id) });
}

export const corridorRegistry = createCorridorRegistry(corridorClassRules);
export const knownCorridorClass = (id: string | null | undefined): boolean => !!corridorRegistry.get(id);

/**
 * The corridor classes a navigation graph uses, in registry order. A walk section ("walk/<scope>/<surface>/...")
 * names its class in one of its parts; any other section is a road section.
 */
function linkMovementClasses(link: readonly unknown[]): readonly string[] {
  for (const part of link.slice(2)) {
    if (!part || typeof part !== "object") continue;
    const classes = (part as { classes?: unknown }).classes;
    if (Array.isArray(classes)) return classes.filter((id): id is string => typeof id === "string");
  }
  return [];
}

export function navigationCorridorClasses(navigation: SimNavigation | undefined, registry: CorridorRegistry = corridorRegistry): string[] {
  const found = new Set<string>();
  for (const link of navigation?.links ?? []) {
    const section = link[2];
    // A car link is a road even when the graph stores it as class "r" instead of a "road/..." section.
    if (linkMovementClasses(link).includes("r")) found.add("road");
    if (typeof section !== "string") continue;
    const parts = section.split("/");
    if (parts[0] !== "walk") found.add("road");
    else for (const part of parts.slice(1)) if (registry.get(part)) found.add(part);
  }
  return registry.all.map((definition) => definition.id).filter((id) => found.has(id));
}
