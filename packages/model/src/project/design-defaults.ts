// The frozen defaults of a noopolis.design.v1 document. A compact design may leave any of these out; reading it fills
// them in (expandSociety) and saving leaves out each value that reading back gives again (compactSociety). These
// values never change across releases: a new default needs a new format version. DOM-free and side-effect free.

type Loose = Record<string, unknown>;

/** The skin and behavior a world with this layout takes when it names no skin, as v1 froze them. */
export const V1_LAYOUT_WORLDS: Readonly<Record<string, { skin: string; behavior?: string }>> = Object.freeze({
  city: { skin: "city" },
  amsterdam: { skin: "amsterdam", behavior: "behavior/amsterdam-cycle" },
  florence: { skin: "florence", behavior: "behavior/florence-ztl" },
  paris: { skin: "paris", behavior: "behavior/paris-transit" },
  berlin: { skin: "berlin", behavior: "behavior/modern-city" },
  tokyo: { skin: "tokyo", behavior: "behavior/tokyo-transit" },
  "new-york": { skin: "new-york", behavior: "behavior/modern-city" },
  "berlin-zehlendorf": { skin: "berlin", behavior: "behavior/modern-city" },
  "amsterdam-ndsm": { skin: "amsterdam", behavior: "behavior/amsterdam-cycle" },
  "buenos-aires": { skin: "city", behavior: "behavior/modern-city" },
  "buenos-aires-almagro": { skin: "city", behavior: "behavior/modern-city" },
  rome: { skin: "rome", behavior: "behavior/historical-rome" },
  athens: { skin: "athens", behavior: "behavior/classical-athens" },
  pompeii: { skin: "pompeii", behavior: "behavior/pompeii-ad79" },
  evian: { skin: "evian", behavior: "behavior/modern-city" },
  doral: { skin: "doral", behavior: "behavior/modern-city" },
  metropolis: { skin: "metropolis" },
});

/** Every value v1 fills in, by where it applies. */
export const V1_DEFAULTS = Object.freeze({
  society: Object.freeze({ description: "", relations: Object.freeze([]), teams: Object.freeze([]), people: Object.freeze([]) }),
  dynamics: Object.freeze({ stocks: {}, sources: {}, queues: {}, rules: [], probes: {} }),
  team: Object.freeze({ parentId: null, color: "blue", description: "", mode: "swarm", dynamics: "" }),
  person: Object.freeze({ role: "Resident", story: "", goal: "", instructions: "", tools: Object.freeze([]) }),
});

/** One value reading filled in: where (a JSON Pointer into the document) and what. */
export interface AppliedDefault { pointer: string; value: unknown }

const record = (value: unknown): value is Loose => !!value && typeof value === "object" && !Array.isArray(value);
const clone = <T>(value: T): T => structuredClone(value);
const escape = (key: string): string => key.replace(/~/g, "~0").replace(/\//g, "~1");

/** A display name from an id: "home-mara-julian" reads "Home Mara Julian". */
export const nameFromId = (id: string): string =>
  id.split("-").filter(Boolean).map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ") || id;

const households = (teams: readonly unknown[]): Loose[] => teams.filter((t): t is Loose => record(t) && t.groupType === "Household");
/** The one household a design has, when it has exactly one. */
export function soleHousehold(society: Loose): string | undefined {
  const homes = Array.isArray(society.teams) ? households(society.teams) : [], id = homes[0]?.id;
  return homes.length === 1 && typeof id === "string" ? id : undefined;
}

function fill(node: Loose, defaults: Readonly<Loose>, at: string, applied: AppliedDefault[]): void {
  for (const [key, value] of Object.entries(defaults)) {
    if (node[key] !== undefined) continue;
    node[key] = clone(value);
    applied.push({ pointer: at + "/" + escape(key), value });
  }
}
const named = (node: Loose, at: string, applied: AppliedDefault[]): void => {
  if (node.name === undefined && typeof node.id === "string") fill(node, { name: nameFromId(node.id) }, at, applied);
};

/** The world defaults a society without a skin takes from its layout. */
function worldDefaults(society: Loose): Loose {
  const world = typeof society.worldLayout === "string" && society.sceneRenderer === undefined
    ? V1_LAYOUT_WORLDS[society.worldLayout] : undefined;
  if (!world) return {};
  return { sceneRenderer: world.skin, ...(world.behavior && society.behavior === undefined ? { behavior: world.behavior } : {}) };
}

/** Fills every omitted v1 default into a copy of a society, in place of nothing it was given. Values it was given,
 * extensions and explicit empty arrays included, stay as they are. Anything not an object is returned unchanged for
 * validation to reject. */
export function expandSociety(input: unknown): { society: unknown; applied: AppliedDefault[] } {
  if (!record(input)) return { society: input, applied: [] };
  const society = clone(input), applied: AppliedDefault[] = [];
  if (record(society.dynamics)) fill(society.dynamics, V1_DEFAULTS.dynamics, "/society/dynamics", applied);
  named(society, "/society", applied);
  fill(society, V1_DEFAULTS.society, "/society", applied);
  fill(society, worldDefaults(society), "/society", applied);
  const teams = Array.isArray(society.teams) ? society.teams : [], people = Array.isArray(society.people) ? society.people : [];
  teams.forEach((team, i) => {
    if (!record(team)) return;
    const at = "/society/teams/" + i;
    named(team, at, applied);
    fill(team, V1_DEFAULTS.team, at, applied);
  });
  // A world opens on its one home; a design with no world has nothing to frame.
  const home = soleHousehold(society);
  if (home && typeof society.worldLayout === "string" && society.worldFocus === undefined) fill(society, { worldFocus: { place: home } }, "/society", applied);
  people.forEach((person, i) => {
    if (!record(person)) return;
    const at = "/society/people/" + i;
    named(person, at, applied);
    fill(person, V1_DEFAULTS.person, at, applied);
    if (person.teamIds === undefined && home) fill(person, { teamIds: [home] }, at, applied);
  });
  return { society, applied };
}

// Equal as JSON, whatever the key order.
const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical)
  : record(value) ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])])) : value;
export const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
const same = sameJson;

function omit(node: Loose, defaults: Readonly<Loose>): void {
  for (const [key, value] of Object.entries(defaults)) if (key in node && same(node[key], value)) delete node[key];
}

/** A society with every value left out that reading it back fills in again; the same society when any would differ. */
export function compactSociety(society: Loose): Loose {
  const out = clone(society), home = soleHousehold(society);
  const world = typeof society.worldLayout === "string" ? V1_LAYOUT_WORLDS[society.worldLayout] : undefined;
  const teams = Array.isArray(out.teams) ? out.teams : [], people = Array.isArray(out.people) ? out.people : [];
  for (const team of teams) {
    if (!record(team)) continue;
    omit(team, V1_DEFAULTS.team);
    if (typeof team.id === "string") omit(team, { name: nameFromId(team.id) });
  }
  for (const person of people) {
    if (!record(person)) continue;
    omit(person, V1_DEFAULTS.person);
    if (home) omit(person, { teamIds: [home] });
    if (typeof person.id === "string") omit(person, { name: nameFromId(person.id) });
  }
  if (home && typeof out.worldLayout === "string") omit(out, { worldFocus: { place: home } });
  // The behavior goes only with the skin: a skin given keeps the behavior from being filled in.
  if (world && same(out.sceneRenderer, world.skin)) {
    const both = world.behavior !== undefined && same(out.behavior, world.behavior);
    if (both) delete out.behavior;
    if (both || out.behavior !== undefined || world.behavior === undefined) delete out.sceneRenderer;
  }
  if (record(out.dynamics)) omit(out.dynamics, V1_DEFAULTS.dynamics);
  omit(out, { description: "", relations: [] });
  if (typeof out.id === "string") omit(out, { name: nameFromId(out.id) });
  return same(expandSociety(out).society, society) ? out : society;
}
