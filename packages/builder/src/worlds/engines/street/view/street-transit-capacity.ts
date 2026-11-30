import { authoredPublicServices, authoredTransportBodies, readPublicTransport } from "@noopolis/model";
import type { Society } from "@noopolis/model";
import type { StreetRoute } from "../three/street-router-types.ts";
import { streetContext, type StreetContext } from "./street-paths-context.ts";
import { busDispatches, defaultBusCount, railDispatches, type TransitMode } from "../layout/street-transit-fleet.ts";

export interface TransitCapacity { maxBuses: number; defaultBuses: number; rail: boolean }

const transitMode = (mode: string | undefined): TransitMode => (mode === "bus" || mode === "tram" ? mode : "train");

// Read the potential tracks and signed curbs even when both packages are off.
// An imported world's parked vehicles occupy real space at the first tick.
export function transitCapacity(project: Society, streets: StreetContext | null = streetContext(project)()): TransitCapacity {
  if (!streets) return { maxBuses: 0, defaultBuses: 0, rail: false };
  const { city } = streets, router: StreetRoute = streets.router, lines = router.busLines, scale = city.residentScale || 1;
  const bodies = authoredTransportBodies(project), selected = readPublicTransport(project);
  const hasNativeRail = Object.values(authoredPublicServices(project) || {}).some(s => ["rail", "train", "tram"].includes(s.mode ?? ""));
  const trains = railDispatches(router.railLines, transitMode(selected?.rail?.mode), scale, bodies);
  const occupied = selected?.rail && !hasNativeRail && trains ? bodies.concat(trains.map(t => t.body)) : bodies;
  const maxBuses = busDispatches(lines, scale, occupied).length;
  return { maxBuses, defaultBuses: defaultBusCount(lines, maxBuses), rail: !!trains?.length || hasNativeRail };
}
