// Every place in a world declares multi-function affordances: what needs each function
// satisfies and when it is open. Members (residents, staff, pupils) may arrive outside
// visitor hours to open up; visitors come while the matching affordance is open.
import {
  civicPlaceKindIds,
  civicPlaces,
  minuteOf,
  placeNeeds,
  type PlaceAffordance,
} from "./place-kinds.ts";
import { canonicalPlaceId, commonAreaGroup, tripSites } from "./routine-places.ts";
import type { OutdoorPlace, Place, Society, Team } from "./schema.ts";
import { isHousehold } from "../skins/renderers.ts";
import { kindOfName } from "./place-names.ts";

export { minuteOf };
export const PLACE_NEEDS: string[] = [...placeNeeds];

export interface PlacePurpose {
  needs: string[];
  hours: [string, string];
  affordances: readonly PlaceAffordance[];
}

// A laid-out place: its building use, its map/outdoor kind, and optional explicit affordances.
export interface PlaceKind {
  use?: string | undefined;
  kind?: string | undefined;
  affordances?: readonly PlaceAffordance[] | undefined;
}

const span = (open: string, close: string): readonly [number, number] => [minuteOf(open), minuteOf(close)];

const formatClock = (minutes: number): string => {
  const clamped = Math.max(0, Math.min(1440, Math.round(minutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
};

const civicAffordances = Object.fromEntries(
  civicPlaceKindIds.map((id): [string, readonly PlaceAffordance[]] => [id, civicPlaces[id].affordances]),
);

const homeAffordances: readonly PlaceAffordance[] = Object.freeze([
  { kind: "home", satisfies: ["home", "energy", "hunger"], hours: span("00:00", "24:00") },
]);

const storeGoodsAffordances: readonly PlaceAffordance[] = Object.freeze([
  { kind: "store_goods", satisfies: ["store_goods"], hours: span("07:00", "19:00"), apparatus: "economic" },
  { kind: "work", satisfies: ["work"], hours: span("07:00", "19:00"), apparatus: "economic" },
]);

const workplaceAffordances: readonly PlaceAffordance[] = Object.freeze([
  { kind: "work", satisfies: ["work"], hours: span("07:00", "19:00") },
]);

// Unified default affordance registry: civic places first, then everyday and workplace defaults.
// Physical goods storage (`granary` / `warehouse` -> `store_goods`) stays strictly separate from `bank`.
const defaultAffordances: Readonly<Record<string, readonly PlaceAffordance[]>> = Object.freeze({
  ...civicAffordances,
  archive: Object.freeze([
    { kind: "work", satisfies: ["work"], hours: span("07:00", "19:00"), apparatus: "governance" },
    { kind: "errands", satisfies: ["errands"], hours: span("07:00", "19:00"), apparatus: "governance" },
  ]),
  house: homeAffordances,
  apartments: homeAffordances,
  school: Object.freeze([
    { kind: "teach", satisfies: ["school", "teach", "social"], hours: span("07:30", "17:00"), apparatus: "ideological" },
    { kind: "work", satisfies: ["work"], hours: span("07:30", "17:00"), apparatus: "ideological" },
  ]),
  park: Object.freeze([
    { kind: "leisure", satisfies: ["leisure", "social"], hours: span("06:00", "22:00") },
  ]),
  mall: Object.freeze([
    { kind: "shopping", satisfies: ["shopping", "hunger"], hours: span("10:00", "21:00"), apparatus: "economic" },
    { kind: "leisure", satisfies: ["leisure", "social"], hours: span("10:00", "21:00"), apparatus: "economic" },
  ]),
  restaurant: Object.freeze([
    { kind: "eating", satisfies: ["hunger", "social", "eating"], hours: span("11:30", "23:00"), apparatus: "economic" },
  ]),
  window: Object.freeze([
    { kind: "work", satisfies: ["work"], hours: span("11:00", "03:00") },
  ]),
  cafe: Object.freeze([
    { kind: "eating", satisfies: ["hunger", "social", "eating"], hours: span("07:00", "21:00"), apparatus: "economic" },
    { kind: "leisure", satisfies: ["leisure", "social"], hours: span("07:00", "21:00"), apparatus: "economic" },
  ]),
  cinema: Object.freeze([
    { kind: "leisure", satisfies: ["leisure", "social"], hours: span("13:00", "23:30"), apparatus: "ideological" },
  ]),
  gym: Object.freeze([
    { kind: "leisure", satisfies: ["leisure", "care"], hours: span("06:00", "22:00"), apparatus: "economic" },
  ]),
  clinic: Object.freeze([
    { kind: "care", satisfies: ["care"], hours: span("08:00", "18:00"), apparatus: "governance" },
    { kind: "work", satisfies: ["work"], hours: span("08:00", "18:00"), apparatus: "governance" },
  ]),
  grocery: Object.freeze([
    { kind: "shopping", satisfies: ["shopping", "errands", "hunger"], hours: span("07:30", "21:30"), apparatus: "economic" },
  ]),
  bakery: Object.freeze([
    { kind: "shopping", satisfies: ["shopping", "hunger", "eating"], hours: span("06:30", "18:00"), apparatus: "economic" },
    { kind: "work", satisfies: ["work"], hours: span("05:00", "18:00"), apparatus: "economic" },
  ]),
  bar: Object.freeze([
    { kind: "leisure", satisfies: ["leisure", "social", "eating"], hours: span("16:00", "02:00"), apparatus: "economic" },
  ]),
  pharmacy: Object.freeze([
    { kind: "care", satisfies: ["care", "errands", "shopping"], hours: span("08:00", "20:00"), apparatus: "economic" },
    { kind: "work", satisfies: ["work"], hours: span("08:00", "20:00"), apparatus: "economic" },
  ]),
  "community-centre": Object.freeze([
    { kind: "social", satisfies: ["social", "leisure", "teach"], hours: span("09:00", "22:00"), apparatus: "governance" },
    { kind: "work", satisfies: ["work"], hours: span("09:00", "22:00"), apparatus: "governance" },
  ]),
  market: Object.freeze([
    { kind: "work", satisfies: ["work"], hours: span("07:00", "19:00"), apparatus: "economic" },
    { kind: "shopping", satisfies: ["shopping", "hunger", "social"], hours: span("07:00", "19:00"), apparatus: "economic" },
  ]),
  granary: storeGoodsAffordances,
  warehouse: storeGoodsAffordances,
  office: Object.freeze([
    { kind: "work", satisfies: ["work"], hours: span("07:00", "19:00"), apparatus: "economic" },
  ]),
  press: Object.freeze([
    { kind: "work", satisfies: ["work"], hours: span("07:00", "19:00"), apparatus: "ideological" },
  ]),
  depot: Object.freeze([
    { kind: "work", satisfies: ["work"], hours: span("00:00", "24:00"), apparatus: "economic" },
  ]),
  workshop: Object.freeze([
    { kind: "work", satisfies: ["work"], hours: span("07:00", "19:00"), apparatus: "economic" },
  ]),
  textiles: Object.freeze([
    { kind: "work", satisfies: ["work"], hours: span("07:00", "19:00"), apparatus: "economic" },
  ]),
  airport: Object.freeze([
    { kind: "work", satisfies: ["work"], hours: span("00:00", "24:00"), apparatus: "economic" },
  ]),
  summit: Object.freeze([
    { kind: "work", satisfies: ["work"], hours: span("07:00", "22:00"), apparatus: "governance" },
  ]),
});

// Affordances for a laid-out place: explicit affordances (including []) win; otherwise
// building use, then place kind, then an ordinary workplace.
export function placeAffordances(place: PlaceKind): readonly PlaceAffordance[] {
  if (place.affordances !== undefined) return place.affordances;
  if (place.use && Object.hasOwn(defaultAffordances, place.use)) return defaultAffordances[place.use] ?? workplaceAffordances;
  if (place.kind && Object.hasOwn(defaultAffordances, place.kind)) return defaultAffordances[place.kind] ?? workplaceAffordances;
  return workplaceAffordances;
}

export function isAffordanceOpen(affordance: PlaceAffordance, minute: number): boolean {
  if (!affordance.hours) return true;
  const [open, close] = affordance.hours;
  if (open <= close) return minute >= open && minute <= close;
  const wrapped = ((minute % 1440) + 1440) % 1440;
  return wrapped >= open || wrapped <= close;
}

export function affordancesSatisfying(
  affordances: readonly PlaceAffordance[],
  need: string,
  minute?: number,
): readonly PlaceAffordance[] {
  return affordances.filter(
    (affordance) => affordance.satisfies.includes(need) && (minute === undefined || isAffordanceOpen(affordance, minute)),
  );
}

const uniqueNeeds = (affordances: readonly PlaceAffordance[]): string[] => [
  ...new Set(affordances.flatMap((affordance) => affordance.satisfies)),
];

const aggregateHours = (affordances: readonly PlaceAffordance[]): [string, string] => {
  if (affordances.length === 0) return ["00:00", "00:00"];
  const windows = affordances
    .map((affordance) => affordance.hours)
    .filter((hours): hours is readonly [number, number] => hours !== undefined);
  if (windows.length === 0) return ["00:00", "24:00"];
  const open = Math.min(...windows.map(([start]) => start));
  const close = Math.max(...windows.map(([, end]) => end));
  return [formatClock(open), formatClock(close)];
};

// The purpose of a laid-out place: derived from its unified affordances.
export function placePurpose(place: PlaceKind): PlacePurpose {
  const affordances = placeAffordances(place);
  return {
    needs: uniqueNeeds(affordances),
    hours: aggregateHours(affordances),
    affordances,
  };
}

export function isOpen(place: PlaceKind, minute: number): boolean {
  return placeAffordances(place).some((affordance) => isAffordanceOpen(affordance, minute));
}

export function serves(place: PlaceKind, need: string, minute?: number): boolean {
  return affordancesSatisfying(placeAffordances(place), need, minute).length > 0;
}

type ResolvedPlace =
  | { readonly type: "team"; readonly team: Team }
  | { readonly type: "outdoor"; readonly place: OutdoorPlace }
  | { readonly type: "place"; readonly place: Place };

function findPlace(society: Society, placeKey: string): ResolvedPlace | undefined {
  const trimmed = placeKey.trim();
  if (!trimmed) return undefined;
  const teamsById = new Map<string, Team>(society.teams.map((t) => [t.id, t]));
  const outdoor = society.outdoorPlaces ?? [];
  const outdoorById = new Map<string, OutdoorPlace>(outdoor.map((p) => [p.id, p]));
  const declared = new Map<string, Place>((society.places ?? []).map((p) => [p.id, p]));
  const knownIds = new Set<string>([...teamsById.keys(), ...outdoorById.keys(), ...declared.keys()]);

  const lookup = (raw: string): ResolvedPlace | undefined => {
    const canonical = canonicalPlaceId(raw, knownIds);
    if (!canonical) return undefined;
    const team = teamsById.get(canonical);
    if (team) return { type: "team", team };
    const spot = outdoorById.get(canonical);
    if (spot) return { type: "outdoor", place: spot };
    const place = declared.get(canonical);
    if (place) return { type: "place", place };
    const lower = canonical.toLowerCase();
    const matchedTeam = society.teams.find((t) => t.id.toLowerCase() === lower || t.name.toLowerCase() === lower);
    if (matchedTeam) return { type: "team", team: matchedTeam };
    const matchedSpot = outdoor.find((p) => p.id.toLowerCase() === lower || p.name.toLowerCase() === lower);
    if (matchedSpot) return { type: "outdoor", place: matchedSpot };
    return undefined;
  };

  const direct = lookup(trimmed);
  if (direct) return direct;

  const anchors = society.liveSession?.anchors;
  if (anchors) {
    const anchored = anchors[trimmed] ?? anchors[canonicalPlaceId(trimmed, knownIds)];
    if (anchored) {
      const resolved = lookup(anchored);
      if (resolved) return resolved;
    }
  }

  const lower = trimmed.toLowerCase();
  const site = tripSites(society).find(
    (candidate) =>
      candidate.id.toLowerCase() === lower ||
      candidate.anchor?.toLowerCase() === lower ||
      candidate.name.toLowerCase() === lower,
  );
  if (site) {
    const targetId = commonAreaGroup(site.anchor) ?? site.id;
    const team = teamsById.get(targetId);
    if (team) return { type: "team", team };
    const spot = outdoorById.get(targetId);
    if (spot) return { type: "outdoor", place: spot };
  }
  return undefined;
}

// Resolves a place key (team id, outdoor place id, `shared_room_<id>`, `<id>/common`, or anchor)
// to its effective multi-function affordances. Explicit `affordances` (including `[]`) win over defaults.
export function resolvePlaceAffordances(society: Society, placeKey: string): readonly PlaceAffordance[] {
  const found = findPlace(society, placeKey);
  if (!found) return [];
  if (found.type === "place") return placeAffordances(found.place);
  if (found.type === "outdoor") {
    if (found.place.affordances !== undefined) return found.place.affordances;
    return placeAffordances({ kind: found.place.kind });
  }
  const { team } = found;
  if (team.affordances !== undefined) return team.affordances;
  if (team.buildingUse) return placeAffordances({ use: team.buildingUse, kind: isHousehold(team) ? "house" : team.mapSymbol });
  if (isHousehold(team)) return placeAffordances({ kind: "house" });
  if (team.mapSymbol === "district") return [];
  // A place drawn as a kind keeps that kind's hours; else its name may say what it is ("Jordaan Bakery").
  const drawnAs = team.mapSymbol && Object.hasOwn(defaultAffordances, team.mapSymbol) ? team.mapSymbol : undefined;
  return placeAffordances({ kind: drawnAs ?? kindOfName(team.name) ?? team.mapSymbol });
}
