// What a walker on foot shows between two places, read from a trip or its event.
import type { EventPayload, FootObservation, SimTrip } from "./live-types.ts";

export function footObservation({ at, footPlacement, awaitingEntry, awaitingPlace, trail, trailTimes, navigation, footStage, footProgress, footSegments }: EventPayload | SimTrip): FootObservation | undefined {
  if (footPlacement || (!at && !awaitingEntry && !awaitingPlace && !footSegments?.length)) return undefined;
  return {
    ...(at && { at }), ...(awaitingEntry && { awaitingEntry }), ...(awaitingPlace && { awaitingPlace }),
    ...(trail && { trail, trailTimes }), ...(navigation && { navigation }),
    ...(footStage && { footStage, footProgress }), ...(footSegments?.length && { footSegments }),
  };
}
