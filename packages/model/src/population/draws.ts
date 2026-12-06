// Seeded trait draws for population members (decision 1 & decision 7).
// Every category draws from its own keyed SHA-256 stream, so adding a category leaves all other draws unchanged.
import { drawUnitForStream } from "./sha256.ts";
import type { PopulationSettings, TraitCategory, TraitValue } from "./schema.ts";
import type { ResolvedLeafGroup } from "./merge.ts";

export interface DrawnMemberTraits {
  /** Selected value ids per category id ("one" holds 1 id, "some" holds 0..N ids). */
  values: Record<string, string[]>;
  likes: Record<string, number>;
  crowdAversion: number;
  walkSpeedMultiplier: number;
  marginMinutes?: number;
  modes: Record<string, number>;
  usePlanner?: boolean;
}

export interface PreparedCategory {
  readonly category: TraitCategory;
  readonly defaultShares: Readonly<Record<string, number>>;
}

function orderCategories(categories: readonly TraitCategory[]): TraitCategory[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const ordered: TraitCategory[] = [];
  const visited = new Set<string>();
  function visit(category: TraitCategory): void {
    if (visited.has(category.id)) return;
    visited.add(category.id);
    if (category.given) {
      const parent = byId.get(category.given.category);
      if (parent) visit(parent);
    }
    ordered.push(category);
  }
  for (const category of categories) visit(category);
  return ordered;
}

/** Topologically orders categories and caches default share maps once per compilation. */
export function prepareTraitCategories(categories: readonly TraitCategory[]): readonly PreparedCategory[] {
  return orderCategories(categories).map((category) => ({
    category,
    defaultShares: Object.fromEntries(category.values.map((v) => [v.id, v.share])),
  }));
}

function sharesFor(entry: PreparedCategory, group: ResolvedLeafGroup, drawn: Readonly<Record<string, string[]>>): Readonly<Record<string, number>> {
  const { category } = entry;
  const override = group.traits[category.id];
  if (override) return override;
  if (category.given) {
    const parentChoice = drawn[category.given.category]?.[0];
    const row = parentChoice ? category.given.shares[parentChoice] : undefined;
    if (row) return row;
  }
  return entry.defaultShares;
}

function pickOne(category: TraitCategory, shares: Readonly<Record<string, number>>, unit: number): TraitValue | undefined {
  let cursor = 0;
  let fallback = category.values[category.values.length - 1];
  for (const value of category.values) {
    const share = shares[value.id] ?? 0;
    if (share > 0) fallback = value;
    cursor += share;
    if (unit < cursor) return value;
  }
  return fallback;
}

/**
 * Draws every trait category for member `index` of leaf `group` under `seed` using pre-ordered categories.
 */
export function drawMemberTraitsPrepared(
  prepared: readonly PreparedCategory[],
  group: ResolvedLeafGroup,
  index: number,
  seed: string,
): DrawnMemberTraits {
  const values: Record<string, string[]> = {};
  const likes: Record<string, number> = {};
  const modes: Record<string, number> = {};
  let crowdAversion = 0;
  let walkSpeedMultiplier = 1;
  let marginMinutes: number | undefined;
  let usePlanner: boolean | undefined;

  const applyValue = (val: TraitValue): void => {
    if (val.likes) {
      for (const [kind, bonus] of Object.entries(val.likes)) likes[kind] = (likes[kind] ?? 0) + bonus;
    }
    if (val.crowdAversion !== undefined) crowdAversion += val.crowdAversion;
    if (val.walkSpeedMultiplier !== undefined) walkSpeedMultiplier *= val.walkSpeedMultiplier;
    if (val.marginMinutes !== undefined) marginMinutes = (marginMinutes ?? 0) + val.marginMinutes;
    if (val.modes) {
      for (const [mode, pref] of Object.entries(val.modes)) modes[mode] = pref;
    }
    if (val.usePlanner !== undefined) usePlanner = val.usePlanner;
  };

  const prefix = `${seed}:trait:${group.id}:${index}`;
  for (const entry of prepared) {
    const { category } = entry;
    const shares = sharesFor(entry, group, values);
    if (category.pick === "one") {
      const chosen = pickOne(category, shares, drawUnitForStream(`${prefix}:${category.id}`));
      if (chosen) {
        values[category.id] = [chosen.id];
        applyValue(chosen);
      }
    } else {
      const picked: string[] = [];
      for (const value of category.values) {
        const chance = shares[value.id] ?? 0;
        if (chance > 0 && drawUnitForStream(`${prefix}:${category.id}/${value.id}`) < chance) {
          picked.push(value.id);
          applyValue(value);
        }
      }
      values[category.id] = picked;
    }
  }
  return {
    values,
    likes,
    crowdAversion,
    walkSpeedMultiplier,
    ...(marginMinutes !== undefined ? { marginMinutes } : {}),
    modes,
    ...(usePlanner !== undefined ? { usePlanner } : {}),
  };
}

/**
 * Draws every trait category for member `index` of leaf `group` under `seed`.
 * Stream keys: `SHA-256(seed : "trait" : groupId : index : categoryId)` for pick="one",
 * and `SHA-256(seed : "trait" : groupId : index : categoryId/valueId)` for pick="some".
 */
export function drawMemberTraits(
  settings: PopulationSettings,
  group: ResolvedLeafGroup,
  index: number,
  seed: string,
): DrawnMemberTraits {
  return drawMemberTraitsPrepared(prepareTraitCategories(settings.categories ?? []), group, index, seed.trim());
}
