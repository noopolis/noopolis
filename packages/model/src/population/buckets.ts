// A leaf group's members drawn into buckets: members who share a planner choice, the conditional activities they
// match and their mode preferences travel as one cohort, and the bucket sums their traits for its averages.
// Drawing is the costly part of a compile (every member hashes every category: 920,000 members in Paris), and it
// depends only on the categories, the leaf, the seed and whether a planner exists. So the buckets of the last few
// leaves are kept, and compiling a design again after an edit elsewhere draws nobody again.
import { memberTraitDrawer, type DrawnMemberTraits, type PreparedCategory } from "./draws.ts";
import type { ResolvedLeafGroup } from "./merge.ts";
import type { PopulationActivity } from "./schema.ts";

export interface Bucket {
  readonly slug: string;
  readonly usePlanner: boolean;
  readonly activityIds: readonly string[];
  readonly modes: Readonly<Record<string, number>>;
  readonly count: number;
  readonly speedSum: number;
  readonly marginSum: number;
  readonly marginCount: number;
  readonly likesSum: Readonly<Record<string, number>>;
  readonly aversionSum: number;
}

type Filling = { -readonly [K in keyof Bucket]: K extends "likesSum" ? Record<string, number> : Bucket[K] };

function matchesWhen(activity: PopulationActivity, drawn: DrawnMemberTraits): boolean {
  if (!activity.when) return true;
  for (const [catId, wanted] of Object.entries(activity.when)) {
    const actual = drawn.values[catId] ?? [];
    if (!wanted.some((value) => actual.includes(value))) return false;
  }
  return true;
}

function bucketSlug(usePlanner: boolean, hasPlanner: boolean, active: readonly string[], modeKey: string, index: number): string {
  const parts: string[] = [];
  if (hasPlanner) parts.push(usePlanner ? "planner" : "habit");
  if (active.length) parts.push(...active);
  if (modeKey) parts.push(`m${index}`);
  return parts.join("-").replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "") || `part-${index}`;
}

const KEEP = 64;
const kept = new Map<string, ReadonlyMap<string, Bucket>>();

/**
 * The buckets of `leaf`'s members, in the order their first member was drawn. `categoriesKey` names the categories
 * `prepared` was made from (their JSON). The result is shared between compiles: read it, never change it.
 */
export function memberBuckets(
  prepared: readonly PreparedCategory[],
  categoriesKey: string,
  leaf: ResolvedLeafGroup,
  seed: string,
  hasPlanner: boolean,
): ReadonlyMap<string, Bucket> {
  const key = `${seed}\u0000${hasPlanner}\u0000${categoriesKey}\u0000${JSON.stringify(leaf)}`;
  const known = kept.get(key);
  if (known) {
    kept.delete(key);
    kept.set(key, known);
    return known;
  }
  const buckets = drawBuckets(prepared, leaf, seed, hasPlanner);
  kept.set(key, buckets);
  if (kept.size > KEEP) kept.delete(kept.keys().next().value!);
  return buckets;
}

function drawBuckets(prepared: readonly PreparedCategory[], leaf: ResolvedLeafGroup, seed: string, hasPlanner: boolean): Map<string, Bucket> {
  const hasConditionals = leaf.activities.some((a) => a.when !== undefined);
  const allActivityIds = leaf.activities.map((a) => a.id);
  const buckets = new Map<string, Filling>();
  const modeVariants = new Map<string, number>();

  const draw = memberTraitDrawer(prepared, leaf, seed);
  const decisions = new WeakMap<DrawnMemberTraits, { bucket: Filling; likes: [string, number][] }>();

  function decide(drawn: DrawnMemberTraits) {
    const usePlanner = hasPlanner && drawn.usePlanner === true;
    let activeIds = allActivityIds;
    const conditionalMatched: string[] = [];
    if (hasConditionals) {
      activeIds = [];
      for (const activity of leaf.activities) {
        if (matchesWhen(activity, drawn)) {
          activeIds.push(activity.id);
          if (activity.when !== undefined) conditionalMatched.push(activity.id);
        }
      }
    }
    const modeEntries = Object.entries(drawn.modes);
    const modeKey = modeEntries.length === 0
      ? ""
      : modeEntries.length === 1
        ? `${modeEntries[0]![0]}=${modeEntries[0]![1]}`
        : modeEntries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join(",");
    if (modeKey && !modeVariants.has(modeKey)) modeVariants.set(modeKey, modeVariants.size + 1);
    const sig = `${usePlanner ? "1" : "0"}|${conditionalMatched.join(",")}|${modeKey}`;
    let bucket = buckets.get(sig);
    if (!bucket) {
      bucket = {
        slug: bucketSlug(usePlanner, hasPlanner, conditionalMatched, modeKey, modeVariants.get(modeKey) ?? 0),
        usePlanner,
        activityIds: activeIds,
        modes: drawn.modes,
        count: 0,
        speedSum: 0,
        marginSum: 0,
        marginCount: 0,
        likesSum: {},
        aversionSum: 0,
      };
      buckets.set(sig, bucket);
    }
    const decision = { bucket, likes: Object.entries(drawn.likes) };
    decisions.set(drawn, decision);
    return decision;
  }

  for (let i = 0; i < leaf.count; i++) {
    const drawn = draw(i);
    const { bucket, likes } = decisions.get(drawn) ?? decide(drawn);
    bucket.count += 1;
    bucket.speedSum += drawn.walkSpeedMultiplier;
    if (drawn.marginMinutes !== undefined) {
      bucket.marginSum += drawn.marginMinutes;
      bucket.marginCount += 1;
    }
    for (const [tag, bonus] of likes) bucket.likesSum[tag] = (bucket.likesSum[tag] ?? 0) + bonus;
    bucket.aversionSum += drawn.crowdAversion;
  }
  return buckets;
}
