// Lowering of resolved Noopolis population rules, groups and categories to Simfile 0.2 cohorts.
// Traits stay in Noopolis (decision 7): Simfile receives only genre-neutral instruments, access sets,
// policies, cohorts, numeric parameters, anchors and goals (decisions 6 & 8).
import type { SimAccessSet, SimCohort, SimInstrument, SimPolicy } from "../project/simfile.ts";
import { drawMemberTraitsPrepared, prepareTraitCategories, type DrawnMemberTraits } from "./draws.ts";
import {
  formatDurationMinutes,
  lowerDurationSpread,
  lowerGoal,
  lowerWalkSpeed,
  normalizeModes,
  resolveAnchorPlaces,
  safeAnchorName,
  staggerWakeGoal,
  type PopulationPlace,
} from "./lower.ts";
import { resolvePopulationGroups, type ResolvedLeafGroup } from "./merge.ts";
import type { PopulationActivity, PopulationSettings } from "./schema.ts";
import { validatePopulation } from "./validate.ts";

export type { PopulationPlace } from "./lower.ts";

export interface CompilePopulationOptions {
  settings: PopulationSettings;
  places: readonly PopulationPlace[];
  seed?: string | undefined;
  /** Modes present in the target Simfile (always includes "walk"). */
  availableModes?: readonly string[] | undefined;
  /** Session start clock offset in minutes from midnight (default 0). */
  startMinute?: number | undefined;
  /** Scene units per metre (default 1 for 1 m/unit standalone worlds). */
  walkSpeedScale?: number | undefined;
  /** Deterministic morning wake-up spread in minutes so cohorts do not all plan on tick 0. */
  staggerWakeMinutes?: number | undefined;
}

export interface CompiledPopulation {
  instruments: Record<string, SimInstrument>;
  access: Record<string, SimAccessSet>;
  policies: Record<string, SimPolicy>;
  cohorts: Record<string, SimCohort>;
  footDetail: "adaptive" | "full";
  memberCount: number;
  usedPlaces: string[];
}

interface Bucket {
  slug: string;
  usePlanner: boolean;
  activityIds: string[];
  modes: Record<string, number>;
  count: number;
  speedSum: number;
  marginSum: number;
  marginCount: number;
  likesSum: Record<string, number>;
  aversionSum: number;
}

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

function sortRecord<T>(record: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.entries(record).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

/**
 * Compiles validated Noopolis population rules into Simfile 0.2 `instruments`, `access`,
 * `policies` and `cohorts`. Pure and deterministic: the same seed produces byte-identical output.
 */
export function compilePopulation(options: CompilePopulationOptions): CompiledPopulation {
  const settings = validatePopulation(options.settings);
  const leaves = resolvePopulationGroups(settings);
  const places = options.places;
  if (!leaves.length || !places.length) {
    return { instruments: {}, access: {}, policies: {}, cohorts: {}, footDetail: settings.footDetail ?? "adaptive", memberCount: 0, usedPlaces: [] };
  }
  const seed = (options.seed ?? settings.seed ?? "population").trim();
  const startMinute = options.startMinute ?? 0;
  const walkSpeedScale = options.walkSpeedScale ?? 1;
  const available = new Set(["walk", ...(options.availableModes ?? [])]);
  const placeIds = new Set(places.map((p) => p.id));
  const plannerId = settings.planner?.id ?? "planner";
  const hasPlanner = settings.planner !== undefined;

  const instruments: Record<string, SimInstrument> = {};
  if (settings.planner) {
    instruments[plannerId] = {
      kind: "route_planner",
      latency: formatDurationMinutes(settings.planner.latencyMinutes ?? 5),
      refresh: formatDurationMinutes(settings.planner.refreshMinutes ?? 5),
      ...(settings.planner.errorMinutes !== undefined && settings.planner.errorMinutes > 0
        ? { error: formatDurationMinutes(settings.planner.errorMinutes) }
        : {}),
    };
  }

  const access: Record<string, SimAccessSet> = {};
  const policies: Record<string, SimPolicy> = {};
  const policyIdByKey = new Map<string, string>();
  const cohorts: Record<string, SimCohort> = {};
  const usedPlaces = new Set<string>();
  let memberCount = 0;

  const registerPolicy = (spec: SimPolicy, hint: string): string => {
    const canonical = JSON.stringify(spec);
    const existing = policyIdByKey.get(canonical);
    if (existing) return existing;
    let id = hint;
    for (let i = 2; Object.hasOwn(policies, id); i++) id = `${hint}-${i}`;
    policies[id] = spec;
    policyIdByKey.set(canonical, id);
    return id;
  };

  const trackPlaces = (value: string | Record<string, number> | string[]): void => {
    if (typeof value === "string") {
      if (placeIds.has(value)) usedPlaces.add(value);
    } else if (Array.isArray(value)) {
      for (const id of value) if (placeIds.has(id)) usedPlaces.add(id);
    } else {
      for (const id of Object.keys(value)) if (placeIds.has(id)) usedPlaces.add(id);
    }
  };

  const preparedCategories = prepareTraitCategories(settings.categories ?? []);
  const compileLeaf = (leaf: ResolvedLeafGroup): void => {
    const conditionalActivities = leaf.activities.filter((a) => a.when !== undefined);
    const hasConditionals = conditionalActivities.length > 0;
    const allActivityIds = leaf.activities.map((a) => a.id);
    const buckets = new Map<string, Bucket>();
    const modeVariants = new Map<string, number>();

    for (let i = 0; i < leaf.count; i++) {
      const drawn = drawMemberTraitsPrepared(preparedCategories, leaf, i, seed);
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
      bucket.count += 1;
      bucket.speedSum += drawn.walkSpeedMultiplier;
      if (drawn.marginMinutes !== undefined) {
        bucket.marginSum += drawn.marginMinutes;
        bucket.marginCount += 1;
      }
      for (const [tag, bonus] of Object.entries(drawn.likes)) bucket.likesSum[tag] = (bucket.likesSum[tag] ?? 0) + bonus;
      bucket.aversionSum += drawn.crowdAversion;
    }

    const homeAnchor = safeAnchorName("home", placeIds);
    const workAnchor = leaf.work ? safeAnchorName("work", placeIds) : undefined;
    const homePlaces = resolveAnchorPlaces(leaf.home ?? { affordance: "home" }, places);
    const workPlaces = leaf.work ? resolveAnchorPlaces(leaf.work, places) : undefined;
    const anchors: Record<string, string[] | Record<string, number>> = { [homeAnchor]: homePlaces };
    trackPlaces(homePlaces);
    if (workAnchor && workPlaces) {
      anchors[workAnchor] = workPlaces;
      trackPlaces(workPlaces);
    }

    const orderedBuckets = [...buckets.values()].sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
    const single = orderedBuckets.length === 1;

    for (const bucket of orderedBuckets) {
      const activities = leaf.activities.filter((a) => bucket.activityIds.includes(a.id));
      if (!activities.length) continue;

      const avgLikes: Record<string, number> = {};
      for (const [tag, total] of Object.entries(bucket.likesSum)) avgLikes[tag] = total / bucket.count;
      const avgAversion = bucket.aversionSum / bucket.count;
      const avgSpeedMult = bucket.speedSum / bucket.count;
      const avgMarginDelta = bucket.marginCount > 0 ? bucket.marginSum / bucket.count : 0;

      const accessId = bucket.usePlanner ? "crowd-planner" : "crowd";
      access[accessId] = bucket.usePlanner
        ? { senses: ["sense:agenda", "sense:here", `sense:instrument/${plannerId}`], affordances: ["affordance:go"] }
        : { senses: ["sense:agenda", "sense:here"], affordances: ["affordance:go"] };

      const modes = normalizeModes(leaf.modes, bucket.modes, available);
      const policySpec: SimPolicy = {
        kind: "goal_seeker",
        estimate: bucket.usePlanner ? "planner" : "habit",
        ...(bucket.usePlanner ? { planner: plannerId } : {}),
        ...(leaf.learn !== undefined ? { learn: leaf.learn } : {}),
        ...(modes ? { modes } : {}),
        ...(leaf.replan ? { replan: true } : {}),
      };
      const policyId = registerPolicy(policySpec, bucket.usePlanner ? "crowd-planner" : "crowd-habit");

      const loweredGoals = activities.map((activity) => {
        const lowered = lowerGoal(activity, { home: homeAnchor, work: workAnchor }, places, avgLikes, avgAversion, startMinute);
        trackPlaces(lowered.at as string | Record<string, number>);
        if (Array.isArray(lowered.through)) {
          for (const entry of lowered.through) trackPlaces(typeof entry === "string" ? entry : String((entry as { at: string }).at));
        }
        return lowered;
      });
      const wakeGoal = options.staggerWakeMinutes && options.staggerWakeMinutes > 0
        ? staggerWakeGoal(homeAnchor, loweredGoals[0], options.staggerWakeMinutes)
        : undefined;
      const goals = wakeGoal ? [wakeGoal, ...loweredGoals] : loweredGoals;

      const params: Record<string, unknown> = {
        walk_speed: lowerWalkSpeed(leaf.walkSpeed, avgSpeedMult, walkSpeedScale),
      };
      if (leaf.marginMinutes !== undefined) params.margin = lowerDurationSpread(leaf.marginMinutes, avgMarginDelta);
      else if (avgMarginDelta > 0) params.margin = formatDurationMinutes(avgMarginDelta);

      const baseId = single ? leaf.id : `${leaf.id}-${bucket.slug}`;
      let cohortId = baseId;
      for (let n = 2; Object.hasOwn(cohorts, cohortId); n++) cohortId = `${baseId}-${n}`;

      cohorts[cohortId] = {
        count: bucket.count,
        seed: cohortId,
        policy: policyId,
        start: homeAnchor,
        access: accessId,
        params,
        anchors,
        goals,
      };
      memberCount += bucket.count;
    }
  };

  for (const leaf of leaves) compileLeaf(leaf);

  return {
    instruments: sortRecord(instruments),
    access: sortRecord(access),
    policies: sortRecord(policies),
    cohorts: sortRecord(cohorts),
    footDetail: settings.footDetail ?? "adaptive",
    memberCount,
    usedPlaces: [...usedPlaces].sort(),
  };
}
