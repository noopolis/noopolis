// Doral has two data sets: the plain map city (cities/doral) for the plain looks and Node, and the measured resort
// (cities/doral-detailed: map, configuration, areas and builders) for the detailed look. A page keeps its choice until
// it reloads. The measured set comes with its map (loadCityMapFiles), in a chunk no other city loads.
import { renderLook } from "../../../core/index.ts";

/** What the measured set brings beside its map (doral-venue.ts); its landmarks are read by city-map-landmarks.ts. */
export interface MeasuredCity { readonly config: unknown; readonly areas: unknown; readonly landmarks: Readonly<Record<string, unknown>> }

let told: boolean | null = null, measured: MeasuredCity | undefined;

/** Whether this page or worker lays out the measured data. The single-file build carries the plain city only. */
export const detailedCityData = (): boolean => told ?? (renderLook() === "detailed" && globalThis.location?.protocol !== "file:");

/** A worker knows no look: the page tells it with each request. Tests choose a data set with it, null to let go. */
export function chooseCityData(detailed: boolean | null): void { told = detailed; }

/** The registry folder a city's map comes from. */
export const cityFolder = (id: string): string => id === "doral" && detailedCityData() ? "doral-detailed" : id;

export function provideMeasuredCity(city: MeasuredCity): void { measured = city; }

/** The measured set of `id` where it is the one in use and loaded; every other city has none. */
export const measuredCity = (id: string): MeasuredCity | undefined => cityFolder(id) === id ? undefined : measured;
