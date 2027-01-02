// St. Marienkirche as a landmark: its exterior (berlin-landmark-marienkirche.ts) and, opened, a Gothic hall church
// inside: the nave from the organ under the tower to the choir, round pillars, pews, the pulpit and the Totentanz.
import { hallChurch } from "./city-landmark-church-interior.ts";
import { drawMarienkirche, MARIENKIRCHE_EAVE, MARIENKIRCHE_TOP, marienkircheParts } from "./berlin-landmark-marienkirche.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import { room } from "./city-map-rooms.ts";
import type { StreetRoom } from "./street-scene.ts";
import { MARIENKIRCHE_LOOK } from "./skin-berlin-landmarks.ts";

const SPARE: readonly (readonly [string, string])[] = [["chapel", "Taufkapelle"], ["storage", "Sakristei"], ["chapel", "Turmhalle mit Totentanz"]];

export const MARIENKIRCHE: MapLandmark = {
  draw: drawMarienkirche,
  top: MARIENKIRCHE_TOP + 1,
  plan(map, b, own) {
    const { hall, choir } = marienkircheParts(map, b);
    return hallChurch([hall, ...choir ? [choir] : []], b, MARIENKIRCHE_EAVE - 1, {
      floors: [own.flat()], spare: (_floor: number, slot: number): StreetRoom => room(...SPARE[slot % SPARE.length]!),
      storeys: 1, finish: MARIENKIRCHE_LOOK.finish, what: "Berlin's oldest parish church still in use, a Gothic hall of brick and granite",
    }, { look: MARIENKIRCHE_LOOK, bay: 3.2, round: true, choir: 6, memorial: "Totentanz fresco", shutters: false, benches: true });
  },
};
