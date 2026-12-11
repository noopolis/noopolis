// A rule as the panel edits it: one of three kinds in plain words (quiet hours, closing time, or a rule written out),
// read from and written to the rulebook's text, and what it would change in the city.
import {
  effectWords, populationWeekdays, ruledTrips, type CivicRule, type PopulationWeekday, type RuleText, type Society,
} from "@noopolis/model";

export type RuleKind = "quiet" | "closing" | "words";

export interface RuleDraft {
  kind: RuleKind;
  title: string;
  attributes: string[];
  from: string;
  to: string;
  allDay: boolean;
  place: string;
  days: PopulationWeekday[];
  deontic: RuleText["deontic"];
  aim: string;
  conditions: string;
  orElse: string;
}

/** The places a rule may close: every group that is not a household, and the parks, by name. */
export function closablePlaces(project: Society): [string, string][] {
  return [...project.teams.filter((team) => team.groupType !== "Household" && team.groupType !== "Circle" && team.id !== project.rootGroupId)
    .map((team) => [team.id, team.name] as [string, string]), ...(project.outdoorPlaces ?? []).map((park) => [park.id, park.name] as [string, string])]
    .sort((a, b) => a[1].localeCompare(b[1]));
}

const market = (project: Society): string =>
  project.teams.find((team) => team.buildingUse === "market")?.id ?? closablePlaces(project)[0]?.[0] ?? "";

/** A new draft of a kind, filled with a starting example. */
export function newDraft(kind: RuleKind, project: Society): RuleDraft {
  const base = { attributes: [], allDay: false, days: [], place: market(project), deontic: "must" as const, aim: "", conditions: "", orElse: "" };
  if (kind === "quiet") return { ...base, kind, title: "Quiet hours", from: "22:00", to: "07:00" };
  if (kind === "closing") return { ...base, kind, title: "Closed on Sundays", from: "00:00", to: "00:00", allDay: true, days: ["sun"] };
  return { ...base, kind, title: "", from: "00:00", to: "00:00" };
}

/** The draft of a rule already in the rulebook. */
export function draftOf(rule: RuleText): RuleDraft {
  const effect = rule.effect;
  const base = { title: rule.title, attributes: [...rule.attributes], deontic: rule.deontic, aim: rule.aim, conditions: rule.conditions, orElse: rule.orElse,
    place: "", days: [] as PopulationWeekday[], allDay: false, from: "00:00", to: "00:00" };
  if (effect?.kind === "home") return { ...base, kind: "quiet", from: effect.from, to: effect.to };
  if (effect?.kind === "closed") return { ...base, kind: "closing", place: effect.place, days: [...effect.days], from: effect.from, to: effect.to, allDay: effect.from === effect.to };
  return { ...base, kind: "words" };
}

/** The rule text a draft saves as; its words follow its effect, so every reader gets the same sentence. */
export function ruleText(draft: RuleDraft, id: string, placeName: (id: string) => string): RuleText {
  const base = { id, title: draft.title.trim(), attributes: draft.attributes, orElse: draft.orElse.trim() };
  if (draft.kind === "words") return { ...base, deontic: draft.deontic, aim: draft.aim.trim(), conditions: draft.conditions.trim() };
  const hours = draft.allDay ? { from: "00:00", to: "00:00" } : { from: draft.from, to: draft.to };
  const effect = draft.kind === "quiet" ? { kind: "home" as const, ...hours }
    : { kind: "closed" as const, place: draft.place, days: populationWeekdays.filter((day) => draft.days.includes(day)), ...hours };
  return { ...base, ...effectWords(effect, placeName(draft.place)), effect };
}

/** Whether a draft is complete enough to save. */
export const ready = (draft: RuleDraft): boolean => draft.title.trim() !== "" && (draft.kind === "words" ? draft.aim.trim() !== ""
  : draft.kind === "closing" ? draft.place !== "" : draft.allDay || draft.from !== draft.to);

/** The people whose day a rule changes, on the first day it holds (a Monday unless it names days). */
export function touched(project: Society, rule: RuleText): string[] {
  if (!rule.effect) return [];
  const first = rule.effect.kind === "closed" && rule.effect.days.length ? populationWeekdays.indexOf(rule.effect.days[0] ?? "mon") : 0;
  const ruled: CivicRule = { ...rule, version: 1 };
  return project.people.filter((person) => ruledTrips(project, person, [ruled], first) !== (person.trips ?? []) && (person.trips ?? []).length > 0)
    .map((person) => person.name);
}

/** "Marco Bakker, Pieter de Vries and 3 others". */
export function namesText(names: readonly string[], shown = 3): string {
  if (names.length <= shown) return names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names.at(-1) : names[0] ?? "";
  const rest = names.length - shown;
  return names.slice(0, shown).join(", ") + " and " + rest + " other" + (rest === 1 ? "" : "s");
}
