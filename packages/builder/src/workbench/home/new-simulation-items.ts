// Ordered catalog items for the New simulation vertical picker: Ready to run (picks), Real cities, and More starts
// (other society presets, made-up worlds, organizations, teams, and Empty town), using only shipped Builder data.
import { blueprintRegistry, type Society } from "@noopolis/model";
import {
  libraryKind, organizationStart, placeExample, presetCoverId, projectFromTemplate, projectTemplates, startSimulation,
  type LibraryWorkspace, type ProjectKind,
} from "../../simulation/catalog/index.ts";
import { organizationHero, skyHero, teamHero } from "../../assets/index.ts";
import { coverUrl } from "../shared/index.ts";
import {
  cityStarts, defaultName, startGroups, TEMPLATE, worldLine, type CityCard, type PresetOption,
} from "./start-choices.ts";

export type NewSimSectionId = "ready" | "cities" | "more";
export type NewSimFilter = "all" | NewSimSectionId;

export interface NewSimItem {
  id: string;
  choiceId: string;
  section: NewSimSectionId;
  kind: ProjectKind;
  badge: string;
  name: string;
  shortName: string;
  description: string;
  placeLabel: string;
  countLabel: string;
  question: string;
  inspectChange: string;
  thumbSrc: string;
  city?: CityCard | undefined;
  preset?: PresetOption | undefined;
  templateId?: string | undefined;
  worldId: string;
  design: Society;
}

export interface NewSimSection {
  id: NewSimSectionId;
  title: string;
  note: string;
  items: NewSimItem[];
}

const CITY_ORDER = ["berlin", "tokyo", "paris", "new-york", "florence", "pompeii", "rome", "buenos-aires", "athens"];

function stripTemplatePrefix(id: string): string {
  return id.startsWith(TEMPLATE) ? id.slice(TEMPLATE.length) : id;
}

export function shortWorldTitle(name: string): string {
  const comma = name.indexOf(",");
  const paren = name.indexOf("(");
  const cut = comma > 0 ? comma : paren > 0 ? paren : name.length;
  return name.slice(0, cut).trim();
}

function resolveCoverSrc(coverId: string | undefined, fallback: string): string {
  return coverId ? coverUrl(coverId) : fallback;
}

function cityCoverSrc(card: CityCard): string {
  const preset = blueprintRegistry.get(card.id);
  const example = placeExample(preset?.skin ?? card.id, preset?.layout);
  if (example?.coverId) return coverUrl(example.coverId);
  const startCover = cityStarts(card).find((each) => each.coverId)?.coverId;
  return resolveCoverSrc(startCover, coverUrl("skin-city"));
}

function placeFromDesign(design: Society, fallback: string): string {
  const names = sampleTeams(design).slice(0, 2);
  return names.length > 0 ? names.join(", ") : fallback;
}

function joinNames(names: readonly string[]): string {
  if (names.length === 0) return "";
  if (names.length === 1) return names[0]!;
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names[0]}, ${names[1]}, and ${names[2]}`;
}

function sampleTeams(design: Society): string[] {
  return design.teams
    .filter((team) => team.id !== design.rootGroupId && team.name.trim().length > 0)
    .map((team) => team.name.trim())
    .slice(0, 3);
}

function samplePeople(design: Society): string[] {
  return design.people
    .filter((person) => person.name.trim().length > 0)
    .map((person) => person.name.trim())
    .slice(0, 3);
}

export interface KindCountCopy {
  shortCount: string;
  whoText: string;
}

/** Truthful, kind-specific count and Who copy across societies, organizations, and teams. */
export function formatKindCounts(kind: ProjectKind, design: Society): KindCountCopy {
  const people = design.people.length;
  const subGroups = design.teams.filter((team) => team.id !== design.rootGroupId).length;
  if (kind === "organization") {
    if (people === 0 && subGroups === 0) {
      return { shortCount: "0 people", whoText: "Blank organization, ready for your own teams and roles" };
    }
    const peopleText = people + (people === 1 ? " person" : " people");
    const teamText = subGroups > 0 ? `${subGroups} ${subGroups === 1 ? "team" : "teams"}` : "";
    return {
      shortCount: teamText || peopleText,
      whoText: teamText && people > 0 ? `${peopleText} across ${teamText}` : peopleText || teamText,
    };
  }
  if (kind === "team") {
    if (people === 0) {
      return { shortCount: "0 people", whoText: "Blank team, ready for your own people and roles" };
    }
    const peopleText = people + (people === 1 ? " person" : " people");
    return { shortCount: peopleText, whoText: peopleText };
  }
  if (people === 0) {
    return { shortCount: "Empty map", whoText: "Empty map, ready for your own people and places" };
  }
  const residents = people + (people === 1 ? " resident" : " residents");
  return {
    shortCount: residents,
    whoText: subGroups > 0 ? `${residents} · ${subGroups} ${subGroups === 1 ? "place" : "places"}` : residents,
  };
}

function deriveQuestion(kind: ProjectKind, design: Society, shortName: string, isScene: boolean, isCity: boolean): string {
  if (design.people.length === 0) {
    if (kind === "organization") return "Ready to set up your own teams, roles, and reporting from scratch?";
    if (kind === "team") return "Ready to set up your own team members, roles, and shared goals?";
    return `Ready to build ${shortName.toLowerCase()} with your own places, teams, and rules?`;
  }
  const count = formatKindCounts(kind, design).shortCount;
  const subject = count.startsWith("1 ") ? `does ${count}` : `do ${count}`;
  const places = sampleTeams(design);
  const people = samplePeople(design);
  if (isScene && people.length >= 2) {
    return `How do ${joinNames(people)} coordinate across a day in ${shortName}?`;
  }
  if (kind === "organization" || kind === "team") {
    return places.length > 0
      ? `How ${subject} divide work across ${joinNames(places)}?`
      : `How ${subject} coordinate roles, tools, and handoffs?`;
  }
  if (isCity && places.length >= 2) {
    return `How ${subject} move between ${joinNames(places)} through the day?`;
  }
  return `How ${subject} spend a day in ${shortName}?`;
}

function deriveInspectChange(kind: ProjectKind, isScene: boolean, isCity: boolean, isBlank: boolean): string {
  if (isBlank) return "Place homes, shops, or teams, import agents from the Library, or build rules from scratch.";
  if (isScene) return "Inspect conversations, edit routines or prompts, or add people to the scene.";
  if (isCity) return "Inspect any resident or place, edit shops or council rules, or switch to an empty map.";
  if (kind === "organization") return "Inspect teams, reporting lines, and tools, or export directly to Spawnfile.";
  if (kind === "team") return "Edit member roles, instructions, and tools, or export directly to Spawnfile.";
  return "Inspect residents, edit places or rules, or branch a day to compare outcomes.";
}

/** Builds all New simulation choices grouped into Ready to run, Real cities, and More starts. */
export function buildNewSimItems(data: LibraryWorkspace): NewSimItem[] {
  // Saved projects belong in the sidebar. Skip making template copies the picker would discard.
  const templates = projectTemplates({ ...data, societies: [] });
  const groups = startGroups(data, templates);
  const emptyTownThumb = coverUrl("skin-city");
  const items: NewSimItem[] = [];
  const seenCityLayouts = new Set<string>();

  for (const pick of groups.picks) {
    const isAmsterdam = pick.layout === "amsterdam" && !pick.id.includes("scene-");
    const matchingCity = isAmsterdam ? groups.cities.find((city) => city.layout === "amsterdam") : undefined;
    if (matchingCity?.layout) seenCityLayouts.add(matchingCity.layout);
    const cover = resolveCoverSrc(pick.coverId, skyHero);
    const design = pick.design ?? startSimulation(pick.name, "society", "");
    const isScene = pick.id.includes("scene-");
    const shortName = shortWorldTitle(pick.name);
    items.push({
      id: pick.id,
      choiceId: pick.id,
      section: "ready",
      kind: "society",
      badge: isScene ? "Scene" : "Society",
      name: pick.name,
      shortName,
      description: pick.description,
      placeLabel: matchingCity ? placeFromDesign(design, matchingCity.name) : isScene ? "Ready-made scene" : "Real city map",
      countLabel: formatKindCounts("society", design).shortCount,
      question: deriveQuestion("society", design, shortName, isScene, Boolean(matchingCity)),
      inspectChange: deriveInspectChange("society", isScene, Boolean(matchingCity), false),
      thumbSrc: cover,
      city: matchingCity,
      preset: pick,
      templateId: stripTemplatePrefix(pick.id),
      worldId: matchingCity?.id ?? "",
      design,
    });
  }

  const remainingCities = groups.cities
    .filter((city) => !city.layout || !seenCityLayouts.has(city.layout))
    .sort((a, b) => {
      const ia = CITY_ORDER.indexOf(a.id);
      const ib = CITY_ORDER.indexOf(b.id);
      if (ia >= 0 && ib >= 0) return ia - ib;
      if (ia >= 0) return -1;
      if (ib >= 0) return 1;
      return a.name.localeCompare(b.name);
    });

  for (const city of remainingCities) {
    const starts = cityStarts(city);
    const primary = starts[0];
    const cover = cityCoverSrc(city);
    const design = primary?.design ?? startSimulation(defaultName(city.name, undefined), "society", city.id);
    const shortName = shortWorldTitle(city.name);
    items.push({
      id: city.id,
      choiceId: city.id,
      section: "cities",
      kind: "society",
      badge: "Society",
      name: city.name,
      shortName,
      description: primary?.description || city.description,
      placeLabel: placeFromDesign(design, "Real city map"),
      countLabel: formatKindCounts("society", design).shortCount,
      question: deriveQuestion("society", design, shortName, false, true),
      inspectChange: deriveInspectChange("society", false, true, false),
      thumbSrc: cover,
      city,
      preset: primary,
      templateId: primary ? stripTemplatePrefix(primary.id) : undefined,
      worldId: city.id,
      design,
    });
  }

  for (const preset of groups.rest) {
    const cover = resolveCoverSrc(preset.coverId, emptyTownThumb);
    const design = preset.design ?? startSimulation(preset.name, "society", "");
    const isScene = preset.id.includes("scene-");
    const shortName = shortWorldTitle(preset.name);
    items.push({
      id: preset.id,
      choiceId: preset.id,
      section: "more",
      kind: "society",
      badge: isScene ? "Scene" : "Society",
      name: preset.name,
      shortName,
      description: preset.description,
      placeLabel: "Ready-made simulation",
      countLabel: formatKindCounts("society", design).shortCount,
      question: deriveQuestion("society", design, shortName, isScene, false),
      inspectChange: deriveInspectChange("society", isScene, false, false),
      thumbSrc: cover,
      preset,
      templateId: stripTemplatePrefix(preset.id),
      worldId: "",
      design,
    });
  }

  for (const world of groups.blank) {
    const preset = blueprintRegistry.get(world.id);
    const example = placeExample(preset?.skin ?? world.id, preset?.layout);
    const cover = resolveCoverSrc(example?.coverId, emptyTownThumb);
    const design = startSimulation(defaultName(world.name, undefined), "society", world.id);
    const shortName = shortWorldTitle(world.name);
    const isEmpty = design.people.length === 0;
    const isMind = world.id === "mind";
    items.push({
      id: world.id,
      choiceId: world.id,
      section: "more",
      kind: "society",
      badge: isEmpty ? "Blank" : isMind ? "Scene" : "Society",
      name: world.name,
      shortName,
      description: world.description || worldLine(world.id),
      placeLabel: worldLine(world.id),
      countLabel: formatKindCounts("society", design).shortCount,
      question: isMind && design.people.length === 1
        ? `How does ${design.people[0]!.name} decide what to say?`
        : deriveQuestion("society", design, shortName, isMind, false),
      inspectChange: deriveInspectChange("society", isMind, false, isEmpty),
      thumbSrc: cover,
      worldId: world.id,
      design,
    });
  }

  for (const kind of ["organization", "team"] as const) {
    const fallbackHero = kind === "organization" ? organizationHero : teamHero;
    const label = kind === "organization" ? "Organization" : "Team";
    for (const p of templates.filter((p) => !p.id.startsWith("project:") && libraryKind(p) === kind)) {
      const design = p.societyPreset ?? projectFromTemplate(p);
      const cover = resolveCoverSrc(presetCoverId(p), fallbackHero);
      const shortName = shortWorldTitle(p.name);
      items.push({
        id: TEMPLATE + p.id,
        choiceId: TEMPLATE + p.id,
        section: "more",
        kind,
        badge: label,
        name: p.name,
        shortName,
        description: design.description || `${label} template ready to run.`,
        placeLabel: `${label} template`,
        countLabel: formatKindCounts(kind, design).shortCount,
        question: deriveQuestion(kind, design, shortName, false, false),
        inspectChange: deriveInspectChange(kind, false, false, false),
        thumbSrc: cover,
        templateId: p.id,
        worldId: "",
        design,
      });
    }
    const blankWorld = kind === "organization" ? organizationStart : "";
    const blankDesign = startSimulation("Untitled " + kind, kind, blankWorld);
    const isEmpty = blankDesign.people.length === 0;
    const starterName = kind === "organization" && !isEmpty ? "Starter organization" : `Empty ${kind}`;
    items.push({
      id: `empty-${kind}`,
      choiceId: `empty-${kind}`,
      section: "more",
      kind,
      badge: label,
      name: starterName,
      shortName: starterName,
      description: kind === "organization" && !isEmpty
        ? "An office with a manager, engineer, and designer, ready to expand."
        : kind === "organization"
          ? "Teams, roles and reporting from scratch."
          : "One team, shared goals from scratch.",
      placeLabel: isEmpty ? "Start blank" : "Starter office",
      countLabel: formatKindCounts(kind, blankDesign).shortCount,
      question: deriveQuestion(kind, blankDesign, isEmpty ? `an empty ${kind}` : starterName, false, false),
      inspectChange: deriveInspectChange(kind, false, false, isEmpty),
      thumbSrc: fallbackHero,
      worldId: blankWorld,
      design: blankDesign,
    });
  }

  const emptyDesign = startSimulation("Untitled simulation", "society", "");
  items.push({
    id: "",
    choiceId: "empty-town",
    section: "more",
    kind: "society",
    badge: "Blank",
    name: "Empty town",
    shortName: "Empty town",
    description: "A small made-up town. Add people and places as you go.",
    placeLabel: "Made-up streets",
    countLabel: formatKindCounts("society", emptyDesign).shortCount,
    question: deriveQuestion("society", emptyDesign, "an empty town", false, false),
    inspectChange: deriveInspectChange("society", false, false, true),
    thumbSrc: emptyTownThumb,
    worldId: "",
    design: emptyDesign,
  });

  return items;
}

/** Picks the initial expanded item for a start route (`new` / `society` -> Amsterdam; `organization` / `team` -> first of that kind). */
export function initialNewSimId(items: readonly NewSimItem[], start: string | undefined): string {
  if (start === "organization" || start === "organization-review") {
    return items.find((item) => item.kind === "organization")?.id ?? items[0]?.id ?? "";
  }
  if (start === "team" || start === "team-review") {
    return items.find((item) => item.kind === "team")?.id ?? items[0]?.id ?? "";
  }
  return items[0]?.id ?? "";
}

const SECTION_META: Record<NewSimSectionId, { title: string; note: string }> = {
  ready: { title: "Ready to run", note: "Ready-made societies and scenes" },
  cities: { title: "Real cities", note: "With residents or empty map" },
  more: { title: "More starts", note: "Teams, organizations, and blank worlds" },
};

/** Groups catalog items into ordered sections for the active filter. */
export function groupNewSimSections(items: readonly NewSimItem[], filter: NewSimFilter): NewSimSection[] {
  const order: readonly NewSimSectionId[] = filter === "all" ? ["ready", "cities", "more"] : [filter];
  return order
    .map((id) => ({ id, ...SECTION_META[id], items: items.filter((item) => item.section === id) }))
    .filter((section) => section.items.length > 0);
}
