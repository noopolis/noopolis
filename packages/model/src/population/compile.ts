// Lowering of resolved Noopolis population rules, groups and categories to Simfile 0.2 cohorts.
// Traits stay in Noopolis (decision 7): Simfile receives only genre-neutral instruments, access sets,
// policies, cohorts, numeric parameters, anchors and goals (decisions 6 & 8).
import type { SimAccessSet, SimCohort, SimCohortGroupSize, SimInstrument, SimOuting, SimPolicy } from "../project/simfile.ts";
import { memberTraitDrawer, prepareTraitCategories, type DrawnMemberTraits } from "./draws.ts";
import {
  formatDurationMinutes,
  lowerDurationSpread,
  lowerGoal,
  lowerWalkSpeed,
  normalizeModes,
  resolveAnchorPlaces,
  roundTo,
  safeAnchorName,
  staggerWakeGoal,
  type PopulationPlace,
} from "./lower.ts";
import { resolvePopulationGroups, type ResolvedLeafGroup } from "./merge.ts";
import type { PopulationActivity, PopulationOuting, PopulationSettings, RailOrigin, TravelGroupKind, TravelGroupShare } from "./schema.ts";
import { validatePopulation } from "./validate.ts";

export type { PopulationPlace } from "./lower.ts";

export interface CompiledCrowdGroup {
  cohort: string;
  kind: TravelGroupKind;
  count: number;
  minSize: number;
  maxSize: number;
  guide?: boolean;
}

export interface RailBoardPlace {
  readonly origin: RailOrigin;
  readonly at: readonly [number, number, number];
}

export interface CompilePopulationOptions {
  settings: PopulationSettings;
  places: readonly PopulationPlace[];
  /** Map-edge rail stops for `railOrigin.board`, keyed by stop id. */
  railBoardPlaces?: readonly RailBoardPlace[] | undefined;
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
  crowdGroups?: CompiledCrowdGroup[];
  footDetail: "adaptive" | "full";
  flowGroups: boolean;
  /** Simfile `navigation.outings`: the daily rhythm beyond each cohort's own goals. */
  outings: SimOuting[];
  memberCount: number;
  usedPlaces: string[];
}

// A home-and-work pair's outing, as Simfile reads it: cohorts start the day at home and go to work.
const lowerOuting = (outing: PopulationOuting): SimOuting => ({
  id: outing.id, share: outing.share, at: outing.at, spread_minutes: outing.spreadMinutes, stay_minutes: outing.stayMinutes,
  ...(outing.from === "work" ? { from: "away" as const } : {}),
});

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

interface TravelSlice {
  suffix?: string;
  count: number;
  spec?: TravelGroupShare;
  minSize?: number;
  maxSize?: number;
  groupSize?: SimCohortGroupSize;
}

function splitBucketByTravelGroups(count: number, specs: readonly TravelGroupShare[] | undefined): TravelSlice[] {
  if (!specs?.length) return [{ count }];
  const shareSum = specs.reduce((acc, s) => acc + s.share, 0);
  const soloShare = Math.max(0, 1 - shareSum);
  const items = [
    ...specs.map((spec, index) => ({ id: spec.id, share: spec.share, spec, index })),
    ...(soloShare > 1e-6 ? [{ id: "__solo__", share: soloShare, spec: undefined as TravelGroupShare | undefined, index: specs.length }] : []),
  ];
  const exact = items.map((item) => {
    const raw = count * item.share;
    const whole = Math.floor(raw);
    return { ...item, whole, rem: raw - whole };
  });
  let left = count - exact.reduce((acc, item) => acc + item.whole, 0);
  for (const item of [...exact].sort((a, b) => b.rem - a.rem || a.index - b.index)) {
    if (left <= 0) break;
    item.whole += 1;
    left -= 1;
  }
  const slices: TravelSlice[] = [];
  let soloCount = 0;
  for (const item of exact) {
    if (!item.spec) {
      soloCount += item.whole;
      continue;
    }
    if (item.whole < 2) {
      soloCount += item.whole;
      continue;
    }
    const rawMin = typeof item.spec.size === "number" ? item.spec.size : item.spec.size.from;
    const rawMax = typeof item.spec.size === "number" ? item.spec.size : item.spec.size.to;
    if (item.whole < rawMin && item.spec.kind !== "tour") {
      soloCount += item.whole;
      continue;
    }
    const minSize = Math.min(rawMin, item.whole);
    const maxSize = Math.max(minSize, Math.min(rawMax, item.whole));
    const groupSize: SimCohortGroupSize = minSize === maxSize ? minSize : { uniform: [minSize, maxSize] };
    slices.push({ suffix: item.spec.id, count: item.whole, spec: item.spec, minSize, maxSize, groupSize });
  }
  if (soloCount > 0) slices.unshift({ count: soloCount });
  return slices;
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
    return { instruments: {}, access: {}, policies: {}, cohorts: {}, footDetail: settings.footDetail ?? "adaptive", flowGroups: settings.flowGroups === true, outings: [], memberCount: 0, usedPlaces: [] };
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
  const crowdGroups: CompiledCrowdGroup[] = [];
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
  const portalKind = (portal: string): string => `portal-${portal}`;
  const extraRailPlaces: PopulationPlace[] = [];
  for (const board of options.railBoardPlaces ?? []) {
    const kind = portalKind(board.origin.portal);
    extraRailPlaces.push({
      id: `map-portal-${board.origin.portal}`,
      affordances: [{ kind: "work", satisfies: [kind] }],
      kind,
      use: kind,
      isHome: false,
      capacity: 4000,
    });
  }
  const allPlaces = extraRailPlaces.length ? [...places, ...extraRailPlaces] : places;

  const compileLeaf = (leaf: ResolvedLeafGroup): void => {
    const conditionalActivities = leaf.activities.filter((a) => a.when !== undefined);
    const hasConditionals = conditionalActivities.length > 0;
    const allActivityIds = leaf.activities.map((a) => a.id);
    const buckets = new Map<string, Bucket>();
    const modeVariants = new Map<string, number>();

    // Members who draw the same traits share one result, so what it decides is worked out once for each.
    const draw = memberTraitDrawer(preparedCategories, leaf, seed);
    const decided = new Map<DrawnMemberTraits, { usePlanner: boolean; activeIds: string[]; conditionalMatched: string[]; modeKey: string; sig: string; likes: [string, number][] }>();
    for (let i = 0; i < leaf.count; i++) {
      const drawn = draw(i);
      let decision = decided.get(drawn);
      if (!decision) {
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
        const modeKey = Object.entries(drawn.modes).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join(",");
        decided.set(drawn, decision = { usePlanner, activeIds, conditionalMatched, modeKey, sig: `${usePlanner ? "1" : "0"}|${conditionalMatched.join(",")}|${modeKey}`, likes: Object.entries(drawn.likes) });
      }
      const { usePlanner, activeIds, conditionalMatched, modeKey, sig } = decision;
      if (modeKey && !modeVariants.has(modeKey)) modeVariants.set(modeKey, modeVariants.size + 1);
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
      for (const [tag, bonus] of decision.likes) bucket.likesSum[tag] = (bucket.likesSum[tag] ?? 0) + bonus;
      bucket.aversionSum += drawn.crowdAversion;
    }

    const homeAnchor = safeAnchorName("home", placeIds);
    const workAnchor = leaf.work ? safeAnchorName("work", placeIds) : undefined;
    const homeSpec = leaf.railOrigin
      ? { affordance: "work", kinds: [portalKind(leaf.railOrigin.portal)] }
      : (leaf.home ?? { affordance: "home" });
    const workSpec = leaf.railDepart
      ? { affordance: "work", kinds: [portalKind(leaf.railDepart.portal)] }
      : leaf.work;
    const homePlaces = resolveAnchorPlaces(homeSpec, allPlaces);
    const workPlaces = workSpec ? resolveAnchorPlaces(workSpec, allPlaces) : undefined;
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
        const lowered = lowerGoal(activity, { home: homeAnchor, work: workAnchor }, allPlaces, avgLikes, avgAversion, startMinute);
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
      const slices = splitBucketByTravelGroups(bucket.count, leaf.travelGroups);
      const soleGrouped = slices.length === 1 && slices[0]?.spec !== undefined;
      for (const slice of slices) {
        const preferred = slice.suffix && !soleGrouped ? `${baseId}-${slice.suffix}` : baseId;
        let cohortId = preferred;
        for (let n = 2; Object.hasOwn(cohorts, cohortId); n++) cohortId = `${preferred}-${n}`;

        const spec = slice.spec;
        const cohesion = spec
          ? roundTo(Math.max(0.5, (spec.cohesion ?? (spec.kind === "tour" ? 8 : 5)) * walkSpeedScale), 2)
          : undefined;
        cohorts[cohortId] = {
          count: slice.count,
          seed: cohortId,
          policy: policyId,
          start: homeAnchor,
          access: accessId,
          ...(slice.groupSize !== undefined ? {
            group_size: slice.groupSize,
            ...(cohesion !== undefined ? { cohesion } : {}),
            split: spec?.split ?? "on_capacity",
            ...(spec?.rejoin && spec.rejoin !== "at_destination" ? { rejoin: spec.rejoin } : {}),
          } : {}),
          params,
          anchors,
          goals,
        };
        if (spec && slice.minSize !== undefined && slice.maxSize !== undefined) {
          crowdGroups.push({
            cohort: cohortId,
            kind: spec.kind,
            count: slice.count,
            minSize: slice.minSize,
            maxSize: slice.maxSize,
            ...(spec.guide || spec.kind === "tour" ? { guide: true } : {}),
          });
        }
        memberCount += slice.count;
      }
    }
  };

  for (const leaf of leaves) compileLeaf(leaf);

  return {
    instruments: sortRecord(instruments),
    access: sortRecord(access),
    policies: sortRecord(policies),
    cohorts: sortRecord(cohorts),
    ...(crowdGroups.length ? { crowdGroups: crowdGroups.sort((a, b) => (a.cohort < b.cohort ? -1 : a.cohort > b.cohort ? 1 : 0)) } : {}),
    footDetail: settings.footDetail ?? "adaptive",
    flowGroups: settings.flowGroups === true,
    outings: (settings.outings ?? []).map(lowerOuting),
    memberCount,
    usedPlaces: [...usedPlaces].sort(),
  };
}
