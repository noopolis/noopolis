import type { Society } from "@noopolis/model";
import { recordedWaitingPlaces, type CrowdRouter } from "../layout/street-platform-crowd.ts";
import type { StreetRoute, TransitSeat } from "../layout/street-router-types.ts";
import type { RecordedPlaces } from "../three/street-movement.ts";

// The platform crowd reserves standing places through its own narrow view of the router. This hands it
// one, and gives the seats it reserved back as the router's own seats, so a rider's walk keeps its path.
export function crowdPlaces(project: Society, router: StreetRoute): RecordedPlaces {
  const seats = new WeakMap<object, TransitSeat>();
  const crowd: CrowdRouter = {
    residentScale: router.residentScale,
    busLines: router.busLines,
    railLines: router.railLines,
    waitingPlace(mode, stop, index) {
      const visit = (mode === "bus" ? router.busLines : router.railLines).flatMap(line => line.stops).find(v => v === stop);
      const seat = visit && router.waitingPlace(mode, visit, index);
      if (!seat) return undefined;
      const slot = { ...seat };
      seats.set(slot, seat);
      return slot;
    },
    transitJourney: (mode, from, to) => router.transitJourney(mode, from, to),
  };
  const finder = recordedWaitingPlaces(project, crowd);
  // Any rail mode (tram, train) shares the platform of "rail".
  return (mode, stop, actor) => {
    const slot = finder(mode === "bus" ? "bus" : "rail", stop, actor);
    return slot && seats.get(slot);
  };
}
