// Computed real-data summaries and built-in cover resolution for presets and Library cards.
import { registryEntries } from "#registry";
import {
  effectivePublicTransport,
  entryTemplateId,
  layoutRules,
  parseEntryRef,
  projectPopulation,
  resolvePopulationGroups,
  type Society,
} from "@noopolis/model";
import { count } from "@noopolis/ui";
import {
  behaviors,
  buildingLayout,
  cityLayout,
  citySummaryInfo,
  dressingOf,
  populations,
  skins,
  type CityTransitLine,
} from "../../worlds/contract/index.ts";
import type { LibraryItem } from "./catalog-types.ts";

export interface PresetTransitLineSummary {
  readonly mode: "train" | "subway" | "tram" | "bus" | "ferry";
  readonly count: number;
  readonly label: string;
}

export interface PresetStats {
  readonly residents: number;
  readonly crowd: number;
  readonly vehicles: number;
  readonly transitLines: readonly PresetTransitLineSummary[];
  readonly regionalTrains: number;
  readonly gridBuses: boolean;
  readonly gridRail: string | null;
  readonly households: number;
  readonly places: number;
  readonly teams: number;
  readonly rooms: number;
  readonly floors: number;
  readonly roles: number;
  readonly parts: readonly string[];
  readonly text: string;
}

const STANDALONE_SKIN_COVERS = new Set(["hierarchy", "city", "metropolis", "summit"]);

let cachedCoverIds: ReadonlySet<string> | undefined;

/** Every built-in cover id derived directly from the registry entries plus standalone skin covers. */
export function registryCoverIds(): ReadonlySet<string> {
  if (cachedCoverIds) return cachedCoverIds;
  const ids = new Set<string>();
  for (const entry of registryEntries) {
    const id = entryTemplateId(entry);
    if (id) ids.add(id);
  }
  for (const skin of STANDALONE_SKIN_COVERS) ids.add("skin-" + skin);
  cachedCoverIds = ids;
  return ids;
}

/** The committed cover id for a built-in preset or Library item, or undefined for custom/user items. */
export function presetCoverId(item: Pick<LibraryItem, "id" | "shared"> | null | undefined): string | undefined {
  if (!item || item.shared) return undefined;
  return registryCoverIds().has(item.id) ? item.id : undefined;
}

/** The committed cover of a place on a real map: its own city picture, else that of a ready-made world laid out there,
 *  so a city card always shows that city. */
export function layoutCoverId(layout: string): string | undefined {
  const own = "society-" + layout;
  if (registryCoverIds().has(own)) return own;
  const ref = "layout/" + layout;
  for (const entry of registryEntries) {
    const id = "layout" in entry && entry.layout === ref ? entryTemplateId(entry) : undefined;
    if (id && registryCoverIds().has(id)) return id;
  }
  // A whole city with no picture of its own shows one of a part of it (Buenos Aires, Almagro's).
  for (const part of layoutRules) if (part.partOf === layout) {
    const id = layoutCoverId(part.id);
    if (id) return id;
  }
  return undefined;
}

/** The committed cover id for a World (skin) card, reusing its preview preset's cover unless it has its own. */
export function skinCoverId(skinId: string): string | undefined {
  if (STANDALONE_SKIN_COVERS.has(skinId)) return "skin-" + skinId;
  const skin = skins.get(skinId);
  if (!skin?.preview) return undefined;
  const { kind, slug } = parseEntryRef(skin.preview);
  const entry = registryEntries.find((e) => e.kind === kind && e.slug === slug);
  const id = entry ? entryTemplateId(entry) : undefined;
  return id && registryCoverIds().has(id) ? id : undefined;
}

const fmt = (n: number): string => n.toLocaleString("en-US");
const counted = (n: number, singular: string, plural = singular + "s"): string =>
  `${fmt(n)} ${n === 1 ? singular : plural}`;

function labelForTransitMode(mode: "train" | "subway" | "tram" | "bus" | "ferry", lines: readonly CityTransitLine[]): string {
  if (mode === "tram") return "tram line";
  if (mode === "bus") return "bus line";
  if (mode === "ferry") return "ferry line";
  if (mode === "subway") {
    if (lines.some((l) => /^U\d/i.test(l.ref ?? ""))) return "U-Bahn line";
    if (lines.some((l) => /\bmetro\b/i.test(l.name))) return "Metro line";
    return "subway line";
  }
  if (lines.some((l) => /s-bahn/i.test(l.operator ?? "") || /^S\d/i.test(l.ref ?? ""))) return "S-Bahn line";
  if (lines.some((l) => /\brer\b/i.test(l.name))) return "RER line";
  if (lines.some((l) => /\bjr\b/i.test(l.name))) return "JR line";
  return "train line";
}

function summarizeTransitLines(lines: readonly CityTransitLine[]): PresetTransitLineSummary[] {
  const byMode = new Map<"train" | "subway" | "tram" | "bus" | "ferry", CityTransitLine[]>();
  for (const line of lines) {
    const mode = line.mode;
    if (mode !== "train" && mode !== "subway" && mode !== "tram" && mode !== "bus" && mode !== "ferry") continue;
    const list = byMode.get(mode) ?? [];
    list.push(line);
    byMode.set(mode, list);
  }
  const order: readonly ("train" | "subway" | "tram" | "bus" | "ferry")[] = ["train", "subway", "tram", "bus", "ferry"];
  const summaries: PresetTransitLineSummary[] = [];
  for (const mode of order) {
    const list = byMode.get(mode);
    if (!list?.length) continue;
    summaries.push({ mode, count: list.length, label: labelForTransitMode(mode, list) });
  }
  return summaries;
}

function crowdTotalOf(project: Society): number {
  try {
    const pop = projectPopulation(project, populations.preset);
    if (!pop) return 0;
    return resolvePopulationGroups(pop).reduce((sum, group) => sum + group.count, 0);
  } catch {
    return 0;
  }
}

/** Computes real simulation and structure counts directly from a preset's Society document. */
export function presetStats(project: Society, kind?: string): PresetStats {
  const resolvedKind = kind || project.projectType || "society";
  const skin = skins.resolve(project);
  const dressing = dressingOf(skin);
  const residents = project.people.length;
  const crowd = crowdTotalOf(project);
  const households = project.teams.filter((t) => t.groupType === "Household").length;
  const subteams = project.teams.filter((t) => t.id !== project.rootGroupId).length;
  const roles = new Set(project.people.map((p) => p.role.trim()).filter(Boolean)).size;
  const isStreet = skin?.engine === "street";
  const isBuilding = skin?.engine === "building";
  const isSummit = skin?.id === "summit";
  const isMind = skin?.id === "mind";

  const cityInfo = isStreet ? citySummaryInfo(project, behaviors) : undefined;
  let vehicles = 0;
  if (cityInfo?.traffic) {
    const { carShare, vanCount, taxiCount } = cityInfo.traffic;
    const areaScale = cityInfo.areaRatio < 0.99 ? Math.sqrt(Math.max(0.02, cityInfo.areaRatio)) : 1;
    const rushCars = carShare > 0
      ? (crowd > 0
        ? Math.min(crowd, Math.round(Math.max(110, Math.min(420, Math.round(1150 * carShare))) * areaScale))
        : Math.max(6, Math.min(24, Math.round(140 * carShare))))
      : 0;
    vehicles = rushCars + vanCount + taxiCount;
  }

  const rawLines = project.liveSession?.publicTransport?.lines ?? (cityInfo ? cityInfo.transportLines : []);
  const transitLines = summarizeTransitLines(rawLines);
  const hasTrainLines = transitLines.some((l) => l.mode === "train");
  const regionalTrains = !hasTrainLines && cityInfo ? cityInfo.regionalTrains : 0;

  let gridBuses = false;
  let gridRail: string | null = null;
  if (isStreet && !cityInfo) {
    const services = effectivePublicTransport(project);
    gridBuses = Boolean(services.buses);
    gridRail = services.rail?.mode ?? null;
  }

  const places = isStreet ? cityLayout(project).places.size : 0;
  const orgOrTeamRooms = isBuilding || (!isMind && households === 0 && (resolvedKind === "organization" || resolvedKind === "team"));
  const building = orgOrTeamRooms ? buildingLayout(project) : undefined;
  const rooms = building ? building.rooms.length : 0;
  const floors = building ? building.floors.length : 0;
  const cityLabel = isStreet && cityInfo ? skin?.name : undefined;

  const parts: string[] = [];

  if (resolvedKind === "society") {
    if (isSummit) {
      if (residents > 0) parts.push(counted(residents, "delegate"));
      if (subteams > 0) parts.push(counted(subteams, dressing.vocabulary["organization"] || "delegation"));
      if (skin?.name) parts.push(skin.name);
    } else {
      if (residents > 0) parts.push(counted(residents, "resident"));
      if (crowd > 0) parts.push(`${fmt(crowd)} in the crowd`);
      if (vehicles > 0) parts.push(counted(vehicles, "vehicle"));
      for (const line of transitLines) parts.push(counted(line.count, line.label));
      if (regionalTrains > 0) parts.push(counted(regionalTrains, "train"));
      if (gridBuses && gridRail) parts.push(`buses & ${gridRail}s`);
      else if (gridBuses) parts.push("buses");
      else if (gridRail) parts.push(`${gridRail}s`);
      if (households > 0) parts.push(counted(households, "household"));
      if (!transitLines.length && places > 0) parts.push(counted(places, "place"));
    }
  } else if (resolvedKind === "organization") {
    if (residents > 0) parts.push(counted(residents, "member"));
    if (isSummit) {
      if (subteams > 0) parts.push(counted(subteams, "group"));
      if (floors > 1) parts.push(counted(floors, "floor"));
      if (skin?.name) parts.push(skin.name);
    } else if (isBuilding || (places === 1 && rooms > 0)) {
      if (rooms > 0) {
        parts.push(floors > 1 ? `${counted(rooms, "room")} on ${counted(floors, "floor")}` : counted(rooms, "office room"));
      }
      if (subteams > 0 && subteams !== rooms) parts.push(counted(subteams, "team"));
      if (roles > 0) parts.push(counted(roles, "role"));
      if (cityLabel) parts.push(cityLabel);
    } else {
      if (places > 0) parts.push(counted(places, "place"));
      if (roles > 0) parts.push(counted(roles, "role"));
      if (cityLabel) parts.push(cityLabel);
    }
  } else {
    // Team or family
    if (isMind) {
      if (residents > 0) parts.push(counted(residents, "agent"));
      if (rooms > 0) parts.push(counted(rooms, dressing.vocabulary["team"] || "compartment"));
      if (roles > 0) parts.push(counted(roles, "role"));
    } else if (households > 0) {
      if (residents > 0) parts.push(counted(residents, "member"));
      parts.push(counted(households, "household"));
      if (roles > 0) parts.push(counted(roles, "role"));
      if (cityLabel) parts.push(cityLabel);
    } else {
      if (residents > 0) parts.push(counted(residents, "member"));
      if (rooms > 0) parts.push(counted(rooms, "office room"));
      if (roles > 0) parts.push(counted(roles, "role"));
      if (cityLabel) parts.push(cityLabel);
    }
  }

  if (!parts.length && residents > 0) parts.push(count(residents, "agent"));

  return {
    residents,
    crowd,
    vehicles,
    transitLines,
    regionalTrains,
    gridBuses,
    gridRail,
    households,
    places,
    teams: subteams,
    rooms,
    floors,
    roles,
    parts,
    text: parts.join(" · "),
  };
}
