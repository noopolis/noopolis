// The design's constants and graph queries. A leaf: validation and the skin registry import it.
export const COLORS = ["blue", "coral", "green", "gold"];
export const BUILDING_USES = {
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
};

export const CANVAS_LIMIT = 100000;
export const GROUP_TYPES = ["Team", "Organization", "Household", "Circle", "Mind"];
export const TRAVEL_MODES = ["Walk", "Bicycle", "Bus", "Train", "Tram", "Car", "Horse", "Cart", "Boat", "Other"];
export const RELATIONS = ["Consults", "Mentors", "Reports to", "Trusts", "Works with", "Is family of", "Is partnered with", "Cares for"];
export const STORAGE = "noopolis.societies.v1";
export const FORMAT = "noopolis.design.v1";
export function validTrip(v) {
  return (
    !!v &&
    typeof v.id === "string" &&
    /^[a-z0-9][a-z0-9-]{0,63}$/.test(v.id) &&
    [v.from, v.to, v.mode].every((t) => typeof t === "string" && t.trim()) &&
    (v.party === undefined || (typeof v.party === "string" && v.party.trim())) &&
    /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v.departure) &&
    Number.isInteger(v.minutes) &&
    v.minutes > 0 &&
    v.minutes <= 1440 &&
    Array.isArray(v.channels) &&
    v.channels.every((t) => typeof t === "string")
  );
}

export function entities(s) {
  return [s, ...s.teams, ...s.people];
}
export function entity(s, id) {
  return entities(s).find((node) => node.id === id);
}
export function kind(s, node) {
  if (node.id === s.id) return "society";
  return Array.isArray(node.teamIds) ? "person" : "team";
}
export function children(s, id) {
  const top = id === s.id;
  return [
    ...s.teams.filter((t) => t.parentId === (top ? null : id)),
    ...s.people.filter((p) => (top ? p.teamIds.length === 0 : p.teamIds.includes(id))),
  ];
}
export function descendants(s, id) {
  const found = new Set([id]);
  for (const parent of found) {
    for (const team of s.teams) if (team.parentId === parent) found.add(team.id);
  }
  return found;
}
