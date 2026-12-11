// The design's constants and graph queries. A leaf: validation and the skin registry import it.
import type { GraphNode, Person, Society, Team } from "./schema.ts";
import { civicPlaceKindIds, civicPlaces } from "./place-kinds.ts";

export const COLORS = ["blue", "coral", "green", "gold"];
export const BUILDING_USES: Record<string, string> = {
  office: "Office",
  press: "Newsroom",
  market: "Market",
  depot: "Transit depot",
  library: "Library",
  workshop: "Workshop",
  archive: "Archive",
  granary: "Granary",
  textiles: "Textile workshop",
  hospital:"Hospital",
  airport:"Airport terminal",
  summit:"Summit venue",
  mall: "Shopping mall",
  restaurant: "Restaurant",
  cafe: "Cafe",
  window: "Window workplace",
  cinema: "Cinema",
  gym: "Gym",
  clinic: "Clinic",
  grocery: "Grocery",
  bakery: "Bakery",
  bar: "Bar",
  pharmacy: "Pharmacy",
  "community-centre": "Community centre",
  // The civic places new to this list take their catalog label; hospital, library and archive keep theirs above.
  ...Object.fromEntries(civicPlaceKindIds.filter((id) => !["hospital", "library", "archive"].includes(id))
    .map((id) => [id, civicPlaces[id].label])),
};

export const CANVAS_LIMIT = 100000;
export const GROUP_TYPES = ["Team", "Organization", "Household", "Circle", "Mind"];
export const TRAVEL_MODES = ["Walk", "Bicycle", "Bus", "Train", "Tram", "Car", "Horse", "Cart", "Boat", "Other"];
// The ties people make most, offered as one-click buttons, then the rest a tie can be.
export const COMMON_RELATIONS = ["Manages", "Reports to", "Works with", "Friend", "Family", "Partner", "Rival"];
export const RELATIONS = [...COMMON_RELATIONS, "Mentors", "Consults", "Trusts", "Cares for", "Is friends with", "Is family of",
  "Is partnered with", "Is parent of", "Is child of", "Is sibling of"];
export const STORAGE = "noopolis.societies.v1";
export const FORMAT = "noopolis.design.v1";

interface TripInput { id?: unknown; from?: unknown; to?: unknown; mode?: unknown; party?: unknown; departure?: unknown; minutes?: unknown; channels?: unknown }
export function validTrip(v: TripInput | null | undefined) {
  return (
    !!v &&
    typeof v.id === "string" &&
    /^[a-z0-9][a-z0-9-]{0,63}$/.test(v.id) &&
    [v.from, v.to, v.mode].every((t) => typeof t === "string" && t.trim()) &&
    (v.party === undefined || (typeof v.party === "string" && v.party.trim())) &&
    /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(v.departure)) &&
    Number.isInteger(v.minutes) &&
    Number(v.minutes) > 0 &&
    Number(v.minutes) <= 1440 &&
    Array.isArray(v.channels) &&
    v.channels.every((t) => typeof t === "string")
  );
}

export const isPerson = (node: GraphNode): node is Person => Array.isArray(node.teamIds);

export function entities(s: Society): GraphNode[] {
  return [s, ...s.teams, ...s.people];
}
export function entity(s: Society, id: string | null | undefined): GraphNode | undefined {
  return entities(s).find((node) => node.id === id);
}
export function kind(s: Society, node: GraphNode): "society" | "person" | "team" {
  if (node.id === s.id) return "society";
  return isPerson(node) ? "person" : "team";
}
export function children(s: Society, id: string): (Team | Person)[] {
  const top = id === s.id;
  return [
    ...s.teams.filter((t) => t.parentId === (top ? null : id)),
    ...s.people.filter((p) => (top ? p.teamIds.length === 0 : p.teamIds.includes(id))),
  ];
}
export function descendants(s: Society, id: string): Set<string> {
  const found = new Set([id]);
  for (const parent of found) {
    for (const team of s.teams) if (team.parentId === parent) found.add(team.id);
  }
  return found;
}
