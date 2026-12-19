// Pure summaries for the V33 Build configurators: what each category (office, home, shop, person, government,
// systems) holds now, and which existing Builder action opens its editor.
import { governmentPlaceKinds, type Society } from "@noopolis/model";
import type { IconName } from "@noopolis/ui";

export type BuildCategoryId = "office" | "home" | "shop" | "person" | "government" | "systems";

export interface BuildCategory {
  id: BuildCategoryId;
  label: string;
  /** A short live preview of what the world already has, such as "20 homes". */
  summary: string;
  /** The caption under the label, as the V33 Build panel words it. */
  hint: string;
  icon: IconName;
  /** The `data-action` the tile dispatches, and its optional `data-id`, `data-tab` and `data-target`. */
  action: "shelf" | "government" | "world-mode" | "new-person" | "new-team";
  actionId?: string;
  tab?: string;
  /** Home and Shop start their V33 step flows ("build/home", "build/shop"). */
  target?: string;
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
    { id: "office", label: "Office", summary: plural(c.offices, "workplace"), hint: "Sites & teams", icon: "org",
      action: "shelf", tab: "organizations" },
    { id: "home", label: "Home", summary: plural(c.homes, "home"), hint: "Living space", icon: "home",
      action: "new-team", actionId: project.id, target: "build/home" },
    { id: "shop", label: "Shop", summary: plural(c.shops, "shop"), hint: "Storefront", icon: "marketplace",
      action: "new-team", actionId: project.id, target: "build/shop" },
    { id: "person", label: "Person", summary: plural(c.people, "resident"), hint: "New resident", icon: "person",
      action: "new-person", actionId: project.id },
    { id: "government", label: "Government", summary: government, hint: "Add features", icon: "bank",
      action: "government" },
    support.transit
      ? { id: "systems", label: "Systems", summary: "Transit and services", hint: "City services", icon: "layers",
        action: "world-mode", actionId: "edit", tab: "transit" }
      : { id: "systems", label: "Systems", summary: "World systems", hint: "City services", icon: "layers",
        action: "shelf", tab: "simulation" },
  ];
}
