// The body each walker wears, following the design while the world stays mounted. A body is looks only, so
// changing an agent's body shows on the next frames instead of drawing the whole world again.
import { ageGroup, bodyLook, bodyLookResolver, customLook, societyOutfits, type BodyLookOf, type CustomLook, type OutfitId, type Society } from "@noopolis/model";
import { presentationByName } from "./given-names.ts";
import { profileLooks, type ProfileLook } from "./live-presentation.ts";
import { chosenLook, renderLook } from "./look.ts";
import { skins } from "./skins.ts";

type LookedSociety = Pick<Society, "id" | "people" | "bodyLooks"> & Partial<Pick<Society, "teams" | "civics" | "sceneRenderer" | "worldLayout">>;

const realHomes = new Set(["home-becker", "home-hoffmann", "home-yilmaz"]);
/** A home whose residents are cast as one family of library bodies. Goes by layout and place, never by a project id or a display name. */
export const realHome = (project: Pick<Society, "worldLayout">, home?: string): boolean =>
  project.worldLayout === "berlin" && !!home && realHomes.has(home);

/** The body each id wears and, for a person body, what its profile gives its look (live-presentation.ts). */
export type LiveLooks = BodyLookOf & {
  profile?: (id: string) => ProfileLook | undefined;
  // The authored character a person wears over its person look (person.character), by agent id.
  character?: (id: string) => string | undefined;
  // Whether an agent is a child, by their age or place in the household.
  child?: (id: string) => boolean;
  // Ordered ids of everyone living with `id` in one of the `realHome`s; elsewhere everybody is chosen alone.
  household?: (id: string) => readonly string[] | undefined;
  // The look a person on a customizable base wears (person.appearance through customLook), by agent id.
  custom?: (id: string) => CustomLook | undefined;
  // When the project's skin sets `characters.period`, the Roman period outfit for any named or anonymous id.
  periodOutfit?: (id: string) => OutfitId | undefined;
  // In an ancient city without a period of its own (Athens): the outfit its skin gives a named agent for their role.
  roleOutfit?: (id: string) => OutfitId | undefined;
  hasPerson?: boolean;
};

// Lookups between two reads of the clock: a crowd asks for every walker's look each frame, and the clock costs more
// than the lookup.
const LOOKUPS_PER_CHECK = 64;

/** Automatic real maps dress an unspecified crowd as people. A body or mix chosen in the editor wins. */
export function liveBodyLooks(project: LookedSociety, now: () => number = () => performance.now(), mapCity?: string): LiveLooks {
  let key: string | undefined, resolve: BodyLookOf | undefined, shown: ReadonlyMap<string, ProfileLook> = new Map(), called = shown, children: ReadonlySet<string> = new Set(), checked = -Infinity;
  let worn: ReadonlyMap<string, string> = new Map(), custom: ReadonlyMap<string, CustomLook> = new Map();
  let households: ReadonlyMap<string, readonly string[]> = new Map();
  let lookups = 0;
  let assigned = new Set<string>();
  const skinChars = project.sceneRenderer ? skins.get(project.sceneRenderer)?.characters : undefined;
  const periodHumansOnly = Boolean(skinChars?.period);
  const hasPerson = periodHumansOnly
    || (project.bodyLooks?.mix?.some((entry) => (entry.look === "person" || entry.look === "people") && entry.share > 0) ?? false)
    || project.people.some((person) => person.bodyLook === "person");
  const stamp = (): string => JSON.stringify(project.bodyLooks?.mix ?? []) + "|" +
    project.people.map((p) => (p.bodyLook ?? "") + ":" + p.name + ":" + p.story.length + ":" + (p.goal ?? "").length + ":" + (p.instructions ?? "").length + ":" + (p.age ?? "") + ":" + (p.householdRole ?? "") + ":" +
      (p.appearance ? JSON.stringify(p.appearance) : "") + ":" + (p.character ?? "")).join(",");
  const fresh = (): void => {
    if (key !== undefined && ++lookups < LOOKUPS_PER_CHECK) return;
    lookups = 0;
    const at = now();
    if (at - checked <= 200) return;
    checked = at;
    const next = stamp();
    if (next !== key) {
      key = next; resolve = bodyLookResolver(project); shown = profileLooks(project.people);
      if (mapCity) assigned = new Set(project.people.flatMap(p => p.bodyLook ? [p.id] : []));
      // The Detailed look also goes by their name, so an agent is the same person in the street, at home and at the wheel.
      called = profileLooks(project.people, (person) => presentationByName(project.sceneRenderer, person.name));
      children = new Set(project.people.flatMap((p) => ageGroup(p) === "child" ? [p.id] : []));
      worn = new Map(project.people.flatMap((p) => (p.character ? [[p.id, p.character] as const] : [])));
      custom = new Map(project.people.flatMap((p) => { const look = customLook(p); return look ? [[p.id, look] as const] : []; }));
      const homes = new Map<string, string[]>();
      for (const p of project.people) {
        const homeId = p.teamIds?.find((id) => realHome(project, id));
        if (!homeId) continue;
        let list = homes.get(homeId);
        if (!list) homes.set(homeId, list = []);
        list.push(p.id);
      }
      const byPerson = new Map<string, readonly string[]>();
      for (const list of homes.values()) if (list.length > 1) for (const id of list) byPerson.set(id, list);
      households = byPerson;
    }
  };
  const looks: LiveLooks = (id) => {
    fresh();
    if (mapCity && !periodHumansOnly && !project.bodyLooks && !assigned.has(id) && globalThis.location && !chosenLook()) return "person";
    const resolved = resolve ? resolve(id) : "robot";
    return periodHumansOnly && bodyLook(resolved).family === "robots" ? "person" : resolved;
  };
  looks.profile = (id) => {
    fresh();
    return (renderLook() === "detailed" ? called : shown).get(id);
  };
  looks.character = (id) => {
    fresh();
    return worn.get(id);
  };
  looks.child = (id) => {
    fresh();
    return children.has(id);
  };
  looks.household = (id) => {
    fresh();
    return households.get(id);
  };
  looks.custom = (id) => {
    fresh();
    return custom.get(id);
  };
  const periodMap = skinChars?.period
    ? societyOutfits({ teams: project.teams ?? [], people: project.people, civics: project.civics }, skinChars) : undefined;
  if (periodMap) looks.periodOutfit = (id) => periodMap.get(id);
  else if (skinChars?.variety?.includes("peplos")) {
    const roles = societyOutfits({ teams: project.teams ?? [], people: project.people, civics: project.civics }, skinChars);
    looks.roleOutfit = (id) => roles.get(id);
  }
  looks.hasPerson = hasPerson;
  return looks;
}
