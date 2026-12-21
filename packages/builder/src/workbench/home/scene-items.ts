// Ordered Scene start catalog for the V34 single-screen New simulation stage: real cities, Our picks, Empty town,
// made-up worlds, and ready-made or empty organizations and teams, using only shipped Builder artwork.
import { blueprintRegistry, type Society } from "@noopolis/model";
import {
  libraryKind, organizationStart, placeExample, presetCoverId, projectFromTemplate, projectTemplates, startSimulation,
  type LibraryWorkspace, type ProjectKind,
} from "../../simulation/catalog/index.ts";
import { coverUrl } from "../shared/index.ts";
import skyHero from "../../assets/home/sky.webp";
import teamHero from "../../assets/home/team.webp";
import organizationHero from "../../assets/home/organization.webp";
import {
  cityStarts, defaultName, startGroups, TEMPLATE, worldLine, type CityCard, type PresetOption,
} from "./start-choices.ts";

export interface SceneItem {
  id: string;
  kind: ProjectKind;
  eyebrow: string;
  name: string;
  shortName: string;
  description: string;
  heroSrc: string;
  thumbSrc: string;
  /** Real city metadata when this item represents a real city (supports With residents vs Empty map). */
  city?: CityCard | undefined;
  /** Default populated preset when this item starts with residents/agents. */
  preset?: PresetOption | undefined;
  /** Ready-made template id (without `template:` prefix) when launching a preset. */
  templateId?: string | undefined;
  /** World blueprint/skin id when launching empty or made-up. */
  worldId: string;
  /** Prebuilt design for previewing population & clock when no city-override is active. */
  design: Society;
  keywords: string;
}

const CITY_ORDER = ["berlin", "tokyo", "paris", "pompeii", "rome", "athens", "florence", "new-york", "buenos-aires"];

function stripTemplatePrefix(id: string): string {
  return id.startsWith(TEMPLATE) ? id.slice(TEMPLATE.length) : id;
}

function shortTitle(name: string): string {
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

/** Builds all Scene choices in V34 filmstrip order: 4 picks, Berlin/Tokyo/Paris, Empty town, remaining cities, made-up worlds, orgs & teams. */
export function buildSceneItems(data: LibraryWorkspace): SceneItem[] {
  const groups = startGroups(data);
  const emptyTownThumb = coverUrl("skin-city");
  const items: SceneItem[] = [];
  const seenCityLayouts = new Set<string>();

  // 1. Our picks first (Amsterdam, Brewed Awakening, Covid 2020 couple, Clank & Slop newsroom).
  for (const pick of groups.picks) {
    const isAmsterdam = pick.layout === "amsterdam" && !pick.id.includes("scene-");
    const matchingCity = isAmsterdam ? groups.cities.find((city) => city.layout === "amsterdam") : undefined;
    if (matchingCity?.layout) seenCityLayouts.add(matchingCity.layout);
    const thumb = resolveCoverSrc(pick.coverId, skyHero);
    const hero = isAmsterdam ? skyHero : thumb;
    const design = pick.design ?? startSimulation(pick.name, "society", "");
    items.push({
      id: pick.id,
      kind: "society",
      eyebrow: pick.id.includes("scene-") ? "Scene" : "Society",
      name: pick.name,
      shortName: shortTitle(pick.name),
      description: pick.description,
      heroSrc: hero,
      thumbSrc: thumb,
      city: matchingCity,
      preset: pick,
      templateId: stripTemplatePrefix(pick.id),
      worldId: matchingCity?.id ?? "",
      design,
      keywords: `pick story society ${pick.name} ${pick.description} ${matchingCity?.tags.join(" ") ?? ""}`.toLowerCase(),
    });
  }

  // Sort remaining real cities so Berlin, Tokyo, Paris appear right after Our picks, followed by Pompeii, Rome, etc.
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

  const makeCityItem = (city: CityCard): SceneItem => {
    const starts = cityStarts(city);
    const primary = starts[0];
    const cover = cityCoverSrc(city);
    const design = primary?.design ?? startSimulation(defaultName(city.name, undefined), "society", city.id);
    return {
      id: city.id,
      kind: "society",
      eyebrow: "Society",
      name: city.name,
      shortName: shortTitle(city.name),
      description: primary?.description || city.description,
      heroSrc: cover,
      thumbSrc: cover,
      city,
      preset: primary,
      templateId: primary ? stripTemplatePrefix(primary.id) : undefined,
      worldId: city.id,
      design,
      keywords: `city real society ${city.name} ${city.description} ${city.tags.join(" ")} ${starts.map((s) => s.name).join(" ")}`.toLowerCase(),
    };
  };

  // Slots 5-7: Berlin, Tokyo, Paris (matching V34 desktop filmstrip).
  const leadCities = remainingCities.slice(0, 3);
  const restCities = remainingCities.slice(3);
  for (const city of leadCities) items.push(makeCityItem(city));

  // Slot 8: Empty town (matching V34 desktop filmstrip slot 8).
  const emptyDesign = startSimulation("Untitled simulation", "society", "");
  items.push({
    id: "",
    kind: "society",
    eyebrow: "Society",
    name: "Empty town",
    shortName: "Empty town",
    description: "A small made-up town. Add people and places as you go.",
    heroSrc: emptyTownThumb,
    thumbSrc: emptyTownThumb,
    worldId: "",
    design: emptyDesign,
    keywords: "empty town blank scratch new society made-up",
  });

  // Remaining real cities (Pompeii, Rome, Athens, Florence, New York, Buenos Aires, ...).
  for (const city of restCities) items.push(makeCityItem(city));

  // Remaining made-up worlds (Metropolis, Mind, etc.).
  for (const world of groups.blank) {
    const preset = blueprintRegistry.get(world.id);
    const example = placeExample(preset?.skin ?? world.id, preset?.layout);
    const cover = resolveCoverSrc(example?.coverId, emptyTownThumb);
    const design = startSimulation(defaultName(world.name, undefined), "society", world.id);
    items.push({
      id: world.id,
      kind: "society",
      eyebrow: "Society",
      name: world.name,
      shortName: shortTitle(world.name),
      description: world.description || worldLine(world.id),
      heroSrc: cover,
      thumbSrc: cover,
      worldId: world.id,
      design,
      keywords: `made-up blank world ${world.name} ${world.description}`.toLowerCase(),
    });
  }

  // Remaining ready-made society simulations.
  for (const preset of groups.rest) {
    const cover = resolveCoverSrc(preset.coverId, emptyTownThumb);
    const design = preset.design ?? startSimulation(preset.name, "society", "");
    items.push({
      id: preset.id,
      kind: "society",
      eyebrow: "Society",
      name: preset.name,
      shortName: shortTitle(preset.name),
      description: preset.description,
      heroSrc: cover,
      thumbSrc: cover,
      preset,
      templateId: stripTemplatePrefix(preset.id),
      worldId: "",
      design,
      keywords: `preset society ${preset.name} ${preset.description}`.toLowerCase(),
    });
  }

  // Ready-made & empty Organizations and Teams so every kind stays directly reachable.
  for (const kind of ["organization", "team"] as const) {
    const fallbackHero = kind === "organization" ? organizationHero : teamHero;
    const label = kind === "organization" ? "Organization" : "Team";
    const templates = projectTemplates(data).filter((p) => !p.id.startsWith("project:") && libraryKind(p) === kind);
    for (const p of templates) {
      const design = p.societyPreset ?? projectFromTemplate(p);
      const cover = resolveCoverSrc(presetCoverId(p), fallbackHero);
      items.push({
        id: TEMPLATE + p.id,
        kind,
        eyebrow: label,
        name: p.name,
        shortName: shortTitle(p.name),
        description: design.description || `${label} template ready to run.`,
        heroSrc: cover,
        thumbSrc: cover,
        templateId: p.id,
        worldId: "",
        design,
        keywords: `${kind} ${label.toLowerCase()} template ${p.name} ${design.description ?? ""}`.toLowerCase(),
      });
    }
    const blankWorld = kind === "organization" ? organizationStart : "";
    const blankDesign = startSimulation("Untitled " + kind, kind, blankWorld);
    items.push({
      id: `empty-${kind}`,
      kind,
      eyebrow: label,
      name: `Empty ${kind}`,
      shortName: `Empty ${kind}`,
      description: kind === "organization" ? "Teams, roles and reporting from scratch." : "One team, shared goals from scratch.",
      heroSrc: fallbackHero,
      thumbSrc: fallbackHero,
      worldId: blankWorld,
      design: blankDesign,
      keywords: `empty blank scratch ${kind} ${label.toLowerCase()}`,
    });
  }

  return items;
}

/** Picks the initial Scene item for a start route (`new` / `society` -> Amsterdam; `organization` / `team` -> first of that kind). */
export function initialSceneId(items: readonly SceneItem[], start: string | undefined): string {
  if (start === "organization" || start === "organization-review") {
    return items.find((item) => item.kind === "organization")?.id ?? items[0]?.id ?? "";
  }
  if (start === "team" || start === "team-review") {
    return items.find((item) => item.kind === "team")?.id ?? items[0]?.id ?? "";
  }
  return items[0]?.id ?? "";
}
