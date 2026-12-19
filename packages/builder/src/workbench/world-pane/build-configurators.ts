// Pure summaries for the V33 Build configurators: what each category (office, home, shop, person, government,
// systems) holds now, and which existing Builder action opens its editor.
import { governmentPlaceKinds, type Society } from "@noopolis/model";
import type { IconName } from "@noopolis/ui";

export type BuildCategoryId = "office" | "home" | "shop" | "person" | "government" | "systems";
export type BuildTone = "blue" | "green" | "amber";

export interface BuildCategory {
  id: BuildCategoryId;
  label: string;
  /** A short live preview of what the world already has, such as "20 homes". */
  summary: string;
  /** What choosing the category does, in a few words. */
  hint: string;
  icon: IconName;
  tone: BuildTone;
  /** The `data-action` the tile dispatches, and its optional `data-id` and `data-tab`. */
  action: "shelf" | "government" | "world-mode";
  actionId?: string;
  tab?: string;
}

export interface BuildCounts {
  people: number;
  homes: number;
  offices: number;
  shops: number;
  civic: number;
  rules: number;
}

export interface BuildWorldSupport {
  /** The world builder can add houses and daily places (street worlds). */
  houses: boolean;
  /** The world builder has a Transit tab. */
  transit: boolean;
}

const SHOP_USE = /shop|store|market|cafe|bakery|grocery|restaurant|mall|bar|pharmacy|bank|hardware|kiosk|bookshop/i;
const HOME_TYPES = new Set(["household", "family", "home"]);

const plural = (n: number, one: string, many = one + "s"): string => `${n} ${n === 1 ? one : many}`;

/** Counts the people, homes, workplaces, shops, civic places and rules the open world already holds. */
export function countBuild(project: Society): BuildCounts {
  const counts: BuildCounts = { people: project.people.length, homes: 0, offices: 0, shops: 0, civic: 0, rules: 0 };
  for (const team of project.teams) {
    if (team.id === project.rootGroupId) continue;
    const use = team.buildingUse ?? "";
    if (HOME_TYPES.has((team.groupType ?? "").toLowerCase())) counts.homes++;
    else if (governmentPlaceKinds.includes(use)) counts.civic++;
    else if (SHOP_USE.test(use) || SHOP_USE.test(team.groupType ?? "")) counts.shops++;
    else counts.offices++;
  }
  counts.rules = project.civics?.rulebook.rules.length ?? 0;
  return counts;
}

/** Lists the six V33 Build categories with live summaries and the existing action each one opens. */
export function buildCategories(project: Society, support: BuildWorldSupport): BuildCategory[] {
  const c = countBuild(project);
  const government = c.civic || c.rules
    ? [c.civic ? plural(c.civic, "hall") : "", c.rules ? plural(c.rules, "rule") : ""].filter(Boolean).join(" · ")
    : "No government yet";
  return [
    { id: "office", label: "Office", summary: plural(c.offices, "workplace"), hint: "Sites and teams", icon: "org", tone: "blue",
      action: "shelf", tab: "organizations" },
    { id: "home", label: "Home", summary: plural(c.homes, "home"), hint: "Living space", icon: "home", tone: "green",
      action: "shelf", tab: "families" },
    support.houses
      ? { id: "shop", label: "Shop", summary: plural(c.shops, "shop"), hint: "Storefronts and daily places", icon: "marketplace",
        tone: "amber", action: "world-mode", actionId: "edit", tab: "places" }
      : { id: "shop", label: "Shop", summary: plural(c.shops, "shop"), hint: "Storefronts and goods", icon: "marketplace",
        tone: "amber", action: "shelf", tab: "organizations" },
    { id: "person", label: "Person", summary: plural(c.people, "resident"), hint: "New resident", icon: "person", tone: "blue",
      action: "shelf", tab: "agents" },
    { id: "government", label: "Government", summary: government, hint: "Constitution and roles", icon: "bank", tone: "green",
      action: "government" },
    support.transit
      ? { id: "systems", label: "Systems", summary: "Transit and services", hint: "City services", icon: "bus", tone: "amber",
        action: "world-mode", actionId: "edit", tab: "transit" }
      : { id: "systems", label: "Systems", summary: "World systems", hint: "Weather, clock and transport", icon: "layers", tone: "amber",
        action: "shelf", tab: "simulation" },
  ];
}
