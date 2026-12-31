import type { Society } from "@noopolis/model";
import { streetContext } from "../../worlds/contract/index.ts";
import type { installStreetNavigation, installTransitServices, streetClearancePath, StreetContext } from "../../worlds/contract/index.ts";

type NavigationStreets = NonNullable<ReturnType<Parameters<typeof installStreetNavigation>[2]>>;
type TransitStreets = NonNullable<ReturnType<Parameters<typeof installTransitServices>[2]>>;
export type RoutedPath = Parameters<typeof streetClearancePath>[0];

export interface ParkingSlot { id: string; at: number[]; heading: number; length: number; width: number; kind?: "car" | "bicycle" | undefined }
export interface StreetSection { id: string; label: string }
export type StreetAnchor = ReturnType<StreetContext["locate"]>;
export type StreetSite = StreetAnchor | { siteId?: string | undefined; offstage?: boolean | undefined; door?: unknown; at?: unknown; inside?: undefined };

// What the live session reads from the street context besides what the street installers name.
interface LiveStreetParts {
  city: {
    mapCity?: string;
    districts?: Map<string, { bounds: readonly number[]; name?: string }>;
    residentScale?: number;
    buildings?: Map<string, { entrance?: number[] | undefined; stay?: number[] | undefined; anchor?: number[] | undefined; frame?: { lifts?: readonly unknown[] | undefined } | undefined }>;
    streetPaths: {
      parking?: Map<string, ParkingSlot>;
      ports?: Map<string, { walk?: number[] }>;
      roads?: StreetSection[];
      walkways?: StreetSection[];
    };
  };
  router: {
    (from: string, to: string, mode: string, options: { vehicleId: string; fromParking: ParkingSlot; toParking: ParkingSlot }): RoutedPath;
    parkingSpaces(site: string): ParkingSlot[];
  };
  locate(place: string, actor: string): StreetSite;
}
// One street skin's placement of doors, curbs, bays and roads, as every live installer reads it.
export type LiveStreets = LiveStreetParts & StreetContext & NavigationStreets & TransitStreets;
export type LiveStreetsReader = () => LiveStreets | undefined;

// The engine builds the full street context; the contract names only the parts its own callers use.
export function liveStreets(project: Society, oldStops?: boolean): LiveStreetsReader {
  const read = streetContext(project, oldStops);
  return () => (read() as LiveStreets | null) ?? undefined;
}
