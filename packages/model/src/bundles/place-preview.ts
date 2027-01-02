// "What an agent sees here" (TOOLS_DESIGN.md section 6): the wake a sample agent would get standing at a place, built
// from the project alone, so authors check the result without running a city.
import { carriedNetworks } from "./items.ts";
import { heldItemBundles, installedPackages } from "./package-items.ts";
import { defaultBundles, householdSurfaceArea, placeSetup, type PlaceSetup } from "./place-setup.ts";
import { heldEntry, setupThings, wakeText, type WakePerson } from "./wake.ts";
import { placeMembers, societyNetworks } from "../project/networks.ts";
import type { Person, Society, Team } from "../project/schema.ts";

/** A place's setup as the run resolves it: its own bundles, or the default for its kind. */
export function teamSetup(s: Society, team: Team): PlaceSetup {
  return placeSetup(team.bundles?.length ? team.bundles : defaultBundles(false), { members: placeMembers(s, team), packages: installedPackages(s) });
}

/** The places a mind may go, as the run lists them, by name. */
export const mindPlaceTeams = (s: Society): Team[] => s.teams.filter((team) => team.groupType !== "Circle" && team.id !== s.rootGroupId);

/** The wake `sample` would read standing at `team`, at its first spot, with the place's staff and members around. */
export function previewWake(s: Society, team: Team, sample: Person | undefined, time = "09:00"): string {
  const setup = teamSetup(s, team);
  const spot = setup.spots[0]?.name;
  const staff = sample ? setup.staff.includes(sample.id) : false;
  const others = s.people.filter((person) => person.id !== sample?.id && (setup.staff.includes(person.id) || person.teamIds.includes(team.id))).slice(0, 6);
  const people: WakePerson[] = others.map((person) => ({ name: person.name, staff: setup.staff.includes(person.id), ...(setup.staff.includes(person.id) && spot && { at: spot }) }));
  const items = sample?.items ?? [];
  const packages = installedPackages(s);
  const can = (item: (typeof items)[number]): string[] => {
    const bundles = heldItemBundles(item, packages);
    return bundles.length ? placeSetup(bundles, { packages }).things.flatMap((thing) => thing.actions.map((action) => action.name)) : [];
  };
  const networks = societyNetworks(s).filter((n) => !n.members || (sample && n.members.includes(sample.id)));
  const carried = carriedNetworks(items);
  const reach = networks.flatMap((n) => {
    if (n.places.includes(team.id)) return [n.name];
    const by = carried.find((c) => c.recipe === n.recipe);
    return by ? [n.name + " (" + by.item + ")"] : [];
  });
  const things = setupThings(setup, staff);
  if (team.groupType === "Household") {
    const area = householdSurfaceArea(spot ?? "") ?? spot ?? "living room";
    if (area === "living room") for (const label of setup.entryItems ?? []) things.push(label + " at the doorway (take)");
    for (const { at, label } of setup.placedItems ?? []) {
      if (householdSurfaceArea(at) === area) things.push(label + " on the " + at + " (take)");
    }
  }
  return wakeText({
    time, place: { name: team.name, kind: team.buildingUse ?? team.groupType?.toLowerCase() }, spot,
    rules: setup.rules, people, things, holding: items.map((item) => heldEntry(item, can(item))), reach,
    news: { heard: 0, notices: setup.signs.length, posts: [], messages: 0 },
    spots: setup.spots.map((entry) => entry.name), leaveTo: setup.space === "open" ? undefined : "the street",
    places: [...mindPlaceTeams(s).filter((other) => other.id !== team.id).map((other) => other.name), ...(s.outdoorPlaces ?? []).map((place) => place.name)],
  });
}
