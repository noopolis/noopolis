// Networks: what agents can use from a place. The internet, an organization's intranet and a household's are one
// thing at three scales, a network that connects some agents. Installing one on a place gives the agents who reach
// it its tools; who reaches it depends on where they are, so an agent gains or loses them as it moves.
import type { Person, Society, Team } from "./schema.ts";

export const NETWORK_RECIPES = ["internet", "intranet", "household"] as const;
export type NetworkRecipe = (typeof NETWORK_RECIPES)[number];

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

function members(s: Society, team: Team): string[] {
  const parent = new Map(s.teams.map((t) => [t.id, t.parentId]));
  const inside = (id: string): boolean => {
    for (let at: string | null | undefined = id, hops = 0; at && hops < 64; at = parent.get(at), hops++) if (at === team.id) return true;
    return false;
  };
  return s.people.filter((p) => p.teamIds.some(inside)).map((p) => p.id);
}

/** Every network a society has: one internet across all places that install it, one intranet per place. */
export function societyNetworks(s: Society): NetworkSpec[] {
  const web = s.teams.filter((t) => t.placeNetworks?.includes("internet")).map((t) => t.id);
  const local = s.teams.flatMap((t) => (t.placeNetworks ?? []).filter((r) => r !== "internet").map((recipe): NetworkSpec => ({
    id: recipe + "-" + t.id, recipe, name: t.name + (recipe === "household" ? " home network" : " intranet"), places: [t.id], members: members(s, t),
  })));
  return [...(web.length ? [{ id: "internet", recipe: "internet" as const, name: "Internet", places: web, members: null }] : []), ...local];
}

export interface NetworkReach { id: string; name: string; recipe: NetworkRecipe; how: "phone" | "here" }

/** The networks an agent reaches now: an intranet only on its premises, the internet there or anywhere with a phone. */
export function reachableNetworks(networks: readonly NetworkSpec[], agent: { id: string; phone?: boolean | undefined }, where: { place?: string | undefined; moving: boolean }): NetworkReach[] {
  return networks.flatMap((n): NetworkReach[] => {
    if (n.members && !n.members.includes(agent.id)) return [];
    const here = !where.moving && !!where.place && n.places.includes(where.place);
    if (here) return [{ id: n.id, name: n.name, recipe: n.recipe, how: "here" }];
    return n.recipe === "internet" && agent.phone ? [{ id: n.id, name: n.name, recipe: n.recipe, how: "phone" }] : [];
  });
}

/** Installs a recipe on a group, or removes it. */
export function setPlaceNetwork(s: Society, team: Team, recipe: NetworkRecipe, on: boolean): void {
  if (on && !recipesFor(s, team).includes(recipe)) throw Error(networkRecipes[recipe].name + " does not fit " + team.name + ".");
  const next = (team.placeNetworks ?? []).filter((r) => r !== recipe);
  if (on) next.push(recipe);
  if (next.length) team.placeNetworks = next;
  else delete team.placeNetworks;
}

/** Whether an agent carries a phone, which reaches the internet anywhere. */
export const hasPhone = (person: Person): boolean => person.phone === true;
