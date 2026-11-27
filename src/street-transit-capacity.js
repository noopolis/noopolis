import { authoredPublicServices, authoredTransportBodies, readPublicTransport } from "./public-transport.js";
import { streetContext } from "./street-paths-context.js";
import { busDispatches, defaultBusCount, railDispatches } from "./street-transit-fleet.js";

// Read the potential tracks and signed curbs even when both packages are off.
// An imported world's parked vehicles occupy real space at the first tick.
export function transitCapacity(project) {
  const streets = streetContext(project)();
  if (!streets) return { maxBuses: 0, defaultBuses: 0, rail: false };
  const { city, router } = streets, lines = router.busLines, scale = city.residentScale || 1;
  const bodies = authoredTransportBodies(project), selected = readPublicTransport(project);
  const hasNativeRail = Object.values(authoredPublicServices(project) || {}).some(s => ["rail", "train", "tram"].includes(s.mode));
  const trains = railDispatches(router.railLines, selected?.rail?.mode || "train", scale, bodies);
  const occupied = selected?.rail && !hasNativeRail && trains ? bodies.concat(trains.map(t => t.body)) : bodies;
  const maxBuses = busDispatches(lines, scale, occupied).length;
  return { maxBuses, defaultBuses: defaultBusCount(lines, maxBuses), rail: !!trains?.length || hasNativeRail };
}
