// Every place in a world exists for a reason: the needs it serves and the hours it
// is open. Members (residents, staff, pupils) may arrive outside those hours to open
// up; visitors come only while the place is open. Routines read these declarations.
import { civicPlaceKindIds, civicPlaces, placeNeeds } from "./place-kinds.ts";

export const PLACE_NEEDS: string[] = [...placeNeeds];

interface PlacePurpose { needs: string[]; hours: [string, string] }
// The civic catalog's purposes first; the places declared before it keep their own below.
const civicPurposes = Object.fromEntries(civicPlaceKindIds.map((id): [string, PlacePurpose] =>
  [id, { needs: [...civicPlaces[id].needs], hours: civicPlaces[id].hours }]));
const purposes: Record<string, PlacePurpose> = {
  ...civicPurposes,
  archive: { needs: ["work"], hours: ["07:00", "19:00"] },
  house: { needs: ["home"], hours: ["00:00", "24:00"] },
  school: { needs: ["school", "work"], hours: ["07:30", "17:00"] },
  park: { needs: ["leisure"], hours: ["06:00", "22:00"] },
  mall: { needs: ["shopping", "leisure"], hours: ["10:00", "21:00"] },
  restaurant: { needs: ["eating"], hours: ["11:30", "23:00"] },
  cafe: { needs: ["eating", "leisure"], hours: ["07:00", "21:00"] },
  cinema: { needs: ["leisure"], hours: ["13:00", "23:30"] },
  gym: { needs: ["leisure"], hours: ["06:00", "22:00"] },
  clinic: { needs: ["care", "work"], hours: ["08:00", "18:00"] },
  grocery: { needs: ["shopping", "errands"], hours: ["07:30", "21:30"] },
  market: { needs: ["work", "shopping"], hours: ["07:00", "19:00"] },
  library: { needs: ["work", "leisure"], hours: ["09:00", "20:00"] },
  hospital: { needs: ["work"], hours: ["00:00", "24:00"] },
  airport: { needs: ["work"], hours: ["00:00", "24:00"] },
  summit: { needs: ["work"], hours: ["07:00", "22:00"] },
  apartments: { needs: ["home"], hours: ["00:00", "24:00"] },
};
const workplace: PlacePurpose = { needs: ["work"], hours: ["07:00", "19:00"] };

export const minuteOf = (clock: string): number => { const [h = NaN, m = NaN] = clock.split(":").map(Number); return h * 60 + m; };

// The purpose of a laid-out place: its use first, then its kind, then an ordinary workplace.
// A laid-out place: its building use and its kind.
export interface PlaceKind { use?: string | undefined; kind?: string | undefined }
export function placePurpose(place: PlaceKind): PlacePurpose {
  return purposes[place.use ?? ""] || purposes[place.kind ?? ""] || workplace;
}

export function isOpen(place: PlaceKind, minute: number): boolean {
  const [open, close] = placePurpose(place).hours.map(minuteOf) as [number, number];
  return minute >= open && minute <= close;
}

export function serves(place: PlaceKind, need: string): boolean {
  return placePurpose(place).needs.includes(need);
}
