// A society run without a page (`@noopolis/builder/society`): the same minds, world layer and records the browser's
// mind worker runs, stepped by the caller. Nothing here reads a DOM, browser storage or the drawing engines, so plain
// Node loads it. `headlessSocietyInput` reads a design as the workbench does before it starts a profile run
// (`workbench/shared/society-minds.ts`); `society-phase0-bugs.test.ts` keeps the two in step.
import {
  agentBody, CASH, clockTime, clothesOf, CREDIT_CARD, dailyMemory, DEBIT_CARD, defaultBundles, defaultDressRules, householdMeals, innerParts, installedPackages, isStationary, jobOf, livesAt,
  mindPlaceTeams, openingBank, placeMembers, placeWindows, postOf, readBanking, readClothing, socialContacts, societyNetworks, supportedItems, teamSetup, tripsOf, worksAt,
  type AttachedBundle, type DressRules, type Meal, type Person, type Society, type Trip,
} from "@noopolis/model";
import type { AgentMindSpec } from "./society-bodies.ts";
import { calendarPlace } from "../src/worlds/contract/index.ts";
import type { SocietyOptions } from "./society-mind.ts";

export { compileSocietyClock, indoorRecorder } from "./society-observe.ts";
export type { MorningInput, Morning } from "./personal-morning-types.ts";
export { morningOf } from "./society-morning-run.ts";
export { liveMorning } from "./society-morning-live.ts";
export { startSociety, WORLD_RECORD, type SocietyEvent, type SocietyOptions, type WorldObservation } from "./society-mind.ts";
export type { CouncilMode } from "./society-council-gate.ts";
export type { DeliberationMode, MindConfigInput, MindFeatures, MindFidelityPreset, PsycheLens } from "./society-mind-config.ts";
export { loadMindModule } from "./mind-payload.ts";
export { resetMemoryBanks } from "./society-memory.ts";
export { createOrgMemoryHost, MemoryAccessDeniedError, type OrgMemoryBankSpec, type OrgMemoryHost, type OrgMemoryHostOptions, type OrgMemoryOp, type RecallMemoryOptions, type RegisterMemoryOptions } from "./society-org-memory.ts";
export { createWakeRouter, RoomAccessDeniedError, type WakeDelivery, type WakeMessage, type WakePolicy, type WakeRoomConfig, type WakeRouter, type WakeRouterOptions, type WakeTeam } from "./society-wake-router.ts";
export { runRooms, type RunRoomsOptions, type SentMessage } from "./society-networks.ts";
export { pageMarks, type SeedMarks } from "./society-seed.ts";
export { societyModule, type RunFile, type RunModel, type SocietyModule } from "./society-payload.ts";
export { structuredActionSeed } from "./society-action-format.ts";
export { projectClauses, type GoalOwner } from "./personal-projects.ts";
export { lifeProfile, lifeText, rulesLife, withAims } from "./personal-life-record.ts";
export { checkLife, SAVED_FORM, unread, type Fault, type SavedLife } from "./personal-life-saved.ts";
export { againText } from "./personal-life-again.ts";
export { draftLife } from "./personal-life-draft.ts";
export type { Aim, Life, LifeProfile } from "./personal-life-types.ts";
export { RECORDED_RULES, type RecordedRules } from "./society-rules.ts";
export type { ProjectReceipt } from "./personal-types.ts";
export { legalDigest, PERSONAL_CHOICE_VERSION } from "./personal-choice.ts";
export { addMoves, checkVoice, sheetLines, type VoiceCard, type VoiceSheet } from "./personal-talk-voice.ts";
export type { AgentMindSpec, MindPlace, Whereabouts } from "./society-bodies.ts";

/** The part of a run's options its design decides; the caller adds the models, the seed, the beat and `post`. */
export type HeadlessSocietyInput = Required<Pick<SocietyOptions,
  "agents" | "residents" | "places" | "seeds" | "packages" | "networks" | "clothing" | "contagion" | "startDate" | "calendarPlace" | "focusPlace">>;

const SHOP = /market|bakery|pharmacy|grocery|shop|store|cafe/i;

const minuteOf = (time: string): number => {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return hours * 60 + minutes;
};

/** Groups co-located apartment teams (same mapBuilding or <=16m mapAt) under one canonical building id. */
function buildingOf(project: Society, team: Society["teams"][number]): string | undefined {
  if (team.mapBuilding !== undefined) return "bldg:" + String(team.mapBuilding);
  if (team.groupType !== "Household" || !team.mapAt) return undefined;
  const p = team.mapAt;
  const peers = project.teams.filter((other) => other.groupType === "Household" && other.mapAt && (() => {
    const q = other.mapAt!, cos = Math.cos((p[0] + q[0]) * Math.PI / 360);
    return Math.hypot(p[0] - q[0], (p[1] - q[1]) * cos) * 111_320 <= 16;
  })()).map((other) => other.id).sort();
  return peers.length > 1 ? peers[0] : undefined;
}

/** The places a mind may go, each with its bundles; while the Clothing package is installed every home has a wardrobe. */
function places(project: Society): HeadlessSocietyInput["places"] {
  const dressed = !!readClothing(project);
  const withWardrobe = (bundles: AttachedBundle[]): AttachedBundle[] => (bundles.some((entry) => entry.bundle === "wardrobe") ? bundles
    : [...(bundles.length ? bundles : defaultBundles(false)), { bundle: "wardrobe" }]);
  const teams = mindPlaceTeams(project).map((team) => {
    const home = team.groupType === "Household", building = buildingOf(project, team);
    return {
      id: team.id, name: team.name, kind: home ? "home" as const : SHOP.test(team.name) ? "shop" as const : "work" as const,
      ...(building && { building }),
      label: team.buildingUse ?? (home ? "home" : team.groupType?.toLowerCase() ?? "place"),
      bundles: home && dressed ? withWardrobe(team.bundles ?? []) : team.bundles ?? [], members: placeMembers(project, team),
      hours: placeWindows(project, team.id),
    };
  });
  return [...teams, ...(project.outdoorPlaces ?? []).map((place) => ({ id: place.id, name: place.name, kind: "park" as const, label: place.kind,
    hours: placeWindows(project, place.id) }))];
}

/** The day its home and workplace give an agent, in plain words. */
function dayBrief(project: Society, person: Person, day: readonly Trip[]): string {
  const home = livesAt(project, person), work = worksAt(project, person);
  if (!home) return "";
  // A room ("org/common") goes by its place's name.
  const name = (id: string): string => project.teams.find((team) => team.id === id || team.id === id.split("/")[0])?.name ?? id;
  const legs = day.map((trip) => trip.departure + " to " + name(trip.to)).join(", ");
  return "You live at " + home.name + "." + (work ? " You work at " + work.name + "." : "") + (legs ? " Your usual day: " + legs + "." : "");
}

/** Where an agent works, the organization that place belongs to and what both do. */
function workBrief(project: Society, person: Person): string {
  const work = worksAt(project, person);
  if (!work) return "";
  const parent = project.teams.find((team) => team.id === work.parentId && team.groupType !== "Circle");
  return "You work at " + work.name + (parent ? ", part of " + parent.name + ". " + parent.description : ".") + " " + work.description;
}

const mealBrief = (meals: readonly Meal[]): string => meals.length ? "Your household eats " + meals.map((meal) => meal.kind + " at " + clockTime(meal.start))
  .join(" and ") + " together at home in the kitchen; be home for them." : "";

/** Who takes part: every agent with a mind and, while Banking is installed, everyone the world moves money for. */
function runsInWorld(project: Society): (person: Person) => boolean {
  if (!readBanking(project)) return (person) => !!person.mind;
  const packages = installedPackages(project);
  const paid = new Set(mindPlaceTeams(project).flatMap((team) => {
    const setup = teamSetup(project, team);
    return setup.wages ? setup.staff : [];
  }));
  const carded = (person: Person): boolean => supportedItems(person.items ?? [], packages).some((item) => item.label === DEBIT_CARD || item.label === CREDIT_CARD || item.label === CASH);
  return (person) => !!person.mind || !!person.bank || paid.has(person.id) || carded(person);
}

function runAgents(project: Society): AgentMindSpec[] {
  const clothing = !!readClothing(project), banking = readBanking(project), packages = installedPackages(project), meals = householdMeals(project);
  return project.people.filter(runsInWorld(project)).map((person) => {
    const fixed = isStationary(person), lives = livesAt(project, person), trips = tripsOf(project, person), parts = innerParts(person);
    const home = (fixed ? postOf(project, person)?.id : person.trips?.[0]?.from ?? lives?.id) ?? "";
    const day = trips.map((trip) => ({ at: minuteOf(trip.departure), to: trip.to, by: trip.mode }));
    const atHome = meals.get(lives?.id ?? ""), table = atHome ? [atHome.breakfast, atHome.dinner] : [];
    return {
      id: person.id, name: person.name, role: jobOf(project, person),
      ...(person.age !== undefined && { age: person.age }),
      brief: [person.goal, person.instructions, dayBrief(project, person, trips), mealBrief(table)].map((text) => text.trim()).filter(Boolean).join("\n\n"),
      duties: [workBrief(project, person), person.goal, person.instructions].map((text) => text.trim()).filter(Boolean).join(" "),
      body: agentBody(project, person), rules: person.mind?.rules ?? "deterministic", voice: person.mind?.voice ?? false,
      home, ...(day.length && { day }), ...(table.length && { meals: table }),
      ...(person.soul?.trim() ? { soul: person.soul.trim() } : {}),
      items: supportedItems(person.items ?? [], packages),
      ...(banking && { bank: openingBank(person, banking) }),
      ...(person.senses && { senses: person.senses }),
      ...(fixed && { stationary: true }),
      ...(clothing && { clothes: clothesOf(project, person) }),
      ...socialContacts(project, person),
      ...(parts.length && { parts: parts.map((part) => ({ name: part.name, voice: part.voice })), ...(person.story.trim() && { story: person.story.trim() }) }),
    };
  });
}

/** Every agent's starting memory by agent id. A promoted resident of the generated city also remembers its day before
 * the run's first minute. */
const startingMemories = (project: Society): Record<string, string> =>
  Object.fromEntries(project.people.flatMap((person) => {
    const source = person["promotedFrom"];
    if (project.population !== "population/amsterdam-centre" || typeof source !== "string" || !person.mind
      || agentBody(project, person) !== "llm") return person.seed?.trim() ? [[person.id, person.seed]] : [];
    const memory = dailyMemory(project.populationSettings?.seed ?? "amsterdam-centre", source, 0);
    return [[person.id, [person.seed, `Yesterday: ${memory.yesterday}. I remember a ${memory.memory}.`].filter(Boolean).join("\n")]];
  }));

/** The dress rule, present only while the Clothing package is installed. */
function dressRules(project: Society): DressRules | undefined {
  const settings = readClothing(project);
  return settings && { coatBelowC: settings.coatBelowC ?? defaultDressRules.coatBelowC, umbrellaFrom: settings.umbrellaFrom ?? defaultDressRules.umbrellaFrom };
}

/** What a design gives its run: who takes part, where, what they hold and remember, and the rules in force. */
export const headlessSocietyInput = (project: Society): HeadlessSocietyInput => ({
  agents: runAgents(project),
  residents: project.people.map((person) => ({ id: person.id, name: person.name, role: jobOf(project, person) })),
  places: places(project),
  seeds: startingMemories(project),
  packages: installedPackages(project),
  networks: societyNetworks(project),
  clothing: dressRules(project),
  contagion: project.contagion,
  startDate: project.liveSession?.date, calendarPlace: calendarPlace(project),
  focusPlace: project.worldFocus?.place,
});
