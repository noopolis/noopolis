// Networks: the internet, an organization's intranet and a household's are one thing at three scales, a network
// that connects some agents. A place reaches the networks its network-access bundle names; an item with that bundle
// (a phone) reaches them anywhere. Agents read and write them with read and say {on} (bundles/, TOOLS_DESIGN.md).
import { NETWORK_RECIPES, type AttachedBundle, type Item, type NetworkRecipe } from "../bundles/bundle-schema.ts";
import { carriedNetworks, itemPresets } from "../bundles/items.ts";
import { defaultBundles, placeSetup } from "../bundles/place-setup.ts";
import type { Person, Society, Team } from "./schema.ts";

/** Each recipe in plain words: what it does and who reaches it from where. */
export const networkRecipes: Record<NetworkRecipe, { name: string; does: string; reach: string }> = {
  internet: {
    name: "Internet",
    does: "The society web. Agents post pages and read what others posted, across the whole society.",
    reach: "Reached next to a computer at a place that has it, or anywhere with a phone.",
  },
  intranet: {
    name: "Organization intranet",
    does: "An organization's own network, like a company's or a police station's. Members post notes and read them.",
    reach: "Members reach it only on the premises.",
  },
  household: {
    name: "Household intranet",
    does: "A small network for the people in one home. They post notes and read them, like a board on the fridge.",
    reach: "Members reach it only at home.",
  },
};

export const isNetworkRecipe = (value: unknown): value is NetworkRecipe =>
  typeof value === "string" && (NETWORK_RECIPES as readonly string[]).includes(value);

/** One network of a society: its premises, and its members (null: anyone at the premises, or with a phone). */
export interface NetworkSpec { id: string; recipe: NetworkRecipe; name: string; places: string[]; members: string[] | null }

/** The recipes a group may install: a home gets the household intranet, other places the organization one. */
export function recipesFor(s: Society, team: Team): NetworkRecipe[] {
  if (team.id === s.rootGroupId || team.groupType === "Circle") return [];
  return ["internet", team.groupType === "Household" ? "household" : "intranet"];
}

/** Everyone in a place's group or the groups inside it: its members, and the default staff of its counter. */
export function placeMembers(s: Society, team: Team): string[] {
  const parent = new Map(s.teams.map((t) => [t.id, t.parentId]));
  const inside = (id: string): boolean => {
    for (let at: string | null | undefined = id, hops = 0; at && hops < 64; at = parent.get(at), hops++) if (at === team.id) return true;
    return false;
  };
  return s.people.filter((p) => p.teamIds.some(inside)).map((p) => p.id);
}

/** The network recipes a place's bundles give. */
export const placeRecipes = (team: Pick<Team, "bundles">): NetworkRecipe[] => (team.bundles?.length ? placeSetup(team.bundles).networks : []);

/** Every network a society has: one internet across all places that give it, one intranet per place. */
export function societyNetworks(s: Society): NetworkSpec[] {
  const web = s.teams.filter((t) => placeRecipes(t).includes("internet")).map((t) => t.id);
  const local = s.teams.flatMap((t) => placeRecipes(t).filter((r) => r !== "internet").map((recipe): NetworkSpec => ({
    id: recipe + "-" + t.id, recipe, name: t.name + (recipe === "household" ? " home network" : " intranet"), places: [t.id], members: placeMembers(s, t),
  })));
  // A phone reaches the internet anywhere, so a city where someone carries one has it even if no place offers it.
  const online = web.length > 0 || s.people.some(hasPhone);
  return [...(online ? [{ id: "internet", recipe: "internet" as const, name: "Internet", places: web, members: null }] : []), ...local];
}

export interface NetworkReach { id: string; name: string; recipe: NetworkRecipe; how: "here" | "item"; item?: string }

/** The networks an agent reaches now: a place's only while there, a carried item's (a phone's) anywhere. */
export function reachableNetworks(networks: readonly NetworkSpec[], agent: { id: string; items?: readonly Item[] | undefined }, where: { place?: string | undefined; moving: boolean }): NetworkReach[] {
  const carried = carriedNetworks(agent.items ?? []);
  return networks.flatMap((n): NetworkReach[] => {
    if (n.members && !n.members.includes(agent.id)) return [];
    const here = !where.moving && !!where.place && n.places.includes(where.place);
    if (here) return [{ id: n.id, name: n.name, recipe: n.recipe, how: "here" }];
    const by = carried.find((c) => c.recipe === n.recipe);
    return by ? [{ id: n.id, name: n.name, recipe: n.recipe, how: "item", item: by.item }] : [];
  });
}

/** Adds a recipe to a place's network-access bundle, or takes it out; the bundle goes when it gives none. */
export function setPlaceNetwork(s: Society, team: Team, recipe: NetworkRecipe, on: boolean): void {
  if (on && !recipesFor(s, team).includes(recipe)) throw Error(networkRecipes[recipe].name + " does not fit " + team.name + ".");
  const bundles: AttachedBundle[] = team.bundles?.length ? [...team.bundles] : on ? defaultBundles(false) : [];
  const access = bundles.find((entry) => entry.bundle === "network-access");
  const next = placeRecipes({ bundles: access ? [access] : [] }).filter((r) => r !== recipe);
  if (on) next.push(recipe);
  const rest = bundles.filter((entry) => entry !== access);
  team.bundles = next.length ? [...rest, { bundle: "network-access", params: { ...access?.params, networks: next } }] : rest;
  if (!team.bundles.length) delete team.bundles;
}

const isPhone = (item: Item): boolean => item.kind === "tool" && /phone/i.test(item.label);

/** Whether an agent carries a phone, which reaches the internet anywhere. */
export const hasPhone = (person: Person): boolean => person.items?.some(isPhone) ?? false;

/** Gives an agent a phone item, or takes it away. */
export function setPhone(person: Person, on: boolean): void {
  const rest = (person.items ?? []).filter((item) => !isPhone(item));
  const phone = itemPresets.phone?.();
  person.items = on && phone ? [...rest, { id: person.id + "-phone", ...phone }] : rest;
  if (!person.items.length) delete person.items;
}
