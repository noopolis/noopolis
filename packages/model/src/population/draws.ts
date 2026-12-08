// Seeded trait draws for population members (decision 1 & decision 7).
// Every category draws from its own keyed SHA-256 stream, so adding a category leaves all other draws unchanged.
import { drawUnitForBytes } from "./sha256.ts";
import type { PopulationSettings, TraitCategory } from "./schema.ts";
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

// The shares a category draws from for one member: the group's own, or the row its parent category's pick chooses.
function sharesFor(entry: PreparedCategory, group: ResolvedLeafGroup, parentChoice: string | undefined): Readonly<Record<string, number>> {
  const { category } = entry;
  const override = group.traits[category.id];
  if (override) return override;
  const row = category.given && parentChoice ? category.given.shares[parentChoice] : undefined;
  return row ?? entry.defaultShares;
}

// The index of the value a unit draw picks, or -1 for a category with no values.
function pickOne(category: TraitCategory, shares: Readonly<Record<string, number>>, unit: number): number {
  let cursor = 0;
  let fallback = category.values.length - 1;
  for (let v = 0; v < category.values.length; v++) {
    const share = shares[category.values[v]!.id] ?? 0;
    if (share > 0) fallback = v;
    cursor += share;
    if (unit < cursor) return v;
  }
  return fallback;
}

// A member's traits from the values picked in each category (indices into its values, in prepared order).
function traitsOf(prepared: readonly PreparedCategory[], picks: readonly (readonly number[])[]): DrawnMemberTraits {
  const values: Record<string, string[]> = {};
  const likes: Record<string, number> = {};
  const modes: Record<string, number> = {};
  let crowdAversion = 0;
  let walkSpeedMultiplier = 1;
  let marginMinutes: number | undefined;
  let usePlanner: boolean | undefined;
  prepared.forEach(({ category }, c) => {
    const picked = picks[c] ?? [];
    if (category.pick === "one" && !picked.length) return;
    values[category.id] = picked.map((v) => category.values[v]!.id);
    for (const v of picked) {
      const val = category.values[v]!;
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
    }
  });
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

const utf8 = new TextEncoder();

/**
 * Draws the members of leaf `group` under `seed` by index, each exactly as drawMemberTraitsPrepared would. The stream
 * keys are put together as bytes, and members who pick the same values share one result, worked out once (a city of a
 * million people picks a few hundred ways): callers read it and never change it.
 */
export function memberTraitDrawer(
  prepared: readonly PreparedCategory[],
  group: ResolvedLeafGroup,
  seed: string,
): (index: number) => DrawnMemberTraits {
  const head = utf8.encode(`${seed}:trait:${group.id}:`);
  const tails = prepared.map(({ category }) => category.pick === "one"
    ? [utf8.encode(`:${category.id}`)]
    : category.values.map((value) => utf8.encode(`:${category.id}/${value.id}`)));
  const parents = prepared.map(({ category }) => category.given ? prepared.findIndex((other) => other.category.id === category.given!.category) : -1);
  const key = new Uint8Array(head.length + 16 + Math.max(0, ...tails.flat().map((tail) => tail.length)));
  key.set(head);
  const picks: number[][] = prepared.map(() => []);
  // A member's picks as one number: each category a digit, the value picked (one) or the set picked (some). Too many
  // categories to count that way fall back to text.
  const radices = prepared.map(({ category }) => category.pick === "one" ? category.values.length + 1 : 2 ** category.values.length);
  const numbered = radices.reduce((product, radix) => product * radix, 1) <= Number.MAX_SAFE_INTEGER;
  const known = new Map<number | string, DrawnMemberTraits>();
  let end = 0;
  const draw = (tail: Uint8Array): number => {
    key.set(tail, end);
    return drawUnitForBytes(key, end + tail.length);
  };
  return (index) => {
    const digits = String(index);
    end = head.length;
    for (let i = 0; i < digits.length; i++) key[end++] = digits.charCodeAt(i);
    let code = 0, text = "";
    for (let c = 0; c < prepared.length; c++) {
      const entry = prepared[c]!, { category } = entry, picked = picks[c]!, parent = parents[c]!;
      picked.length = 0;
      const parentPick = parent >= 0 ? picks[parent]![0] : undefined;
      const shares = sharesFor(entry, group, parentPick === undefined ? undefined : prepared[parent]!.category.values[parentPick]?.id);
      let digit = 0;
      if (category.pick === "one") {
        const v = pickOne(category, shares, draw(tails[c]![0]!));
        if (v >= 0) picked.push(v);
        digit = v + 1;
      } else {
        for (let v = 0; v < category.values.length; v++) {
          const chance = shares[category.values[v]!.id] ?? 0;
          if (chance > 0 && draw(tails[c]![v]!) < chance) {
            picked.push(v);
            digit += 2 ** v;
          }
        }
      }
      if (numbered) code = code * radices[c]! + digit;
      else text += digit + ";";
    }
    const signature = numbered ? code : text;
    let drawn = known.get(signature);
    if (!drawn) known.set(signature, drawn = traitsOf(prepared, picks));
    return drawn;
  };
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
  return memberTraitDrawer(prepared, group, seed)(index);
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
