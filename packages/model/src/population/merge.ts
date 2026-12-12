// Merging a population preset with project overrides, and resolving group tree inheritance root to leaf.
import {
  populationRefPattern,
  populationRefSchema,
  type ActivityChange,
  type AnchorSpec,
  type DurationSpread,
  type PopulationActivity,
  type PopulationGroup,
  type PopulationPresets,
  type PopulationSettings,
  type SpeedSpread,
  type TraitCategory,
  type TravelGroupShare,
  type PopulationOuting,
  type VisitorStream,
  type RailDepart,
  type RailOrigin,
} from "./schema.ts";
import { validatePopulation } from "./validate.ts";

export interface PopulationSource {
  population?: string | undefined;
  populationSettings?: PopulationSettings | undefined;
}

export interface ResolvedLeafGroup {
  id: string;
  label: string;
  lineage: string[];
  count: number;
  traits: Record<string, Record<string, number>>;
  home?: AnchorSpec;
  railOrigin?: RailOrigin;
  railDepart?: RailDepart;
  work?: AnchorSpec;
  activities: PopulationActivity[];
  dress?: string;
  flowWindowSeconds?: number;
  walkSpeed?: SpeedSpread;
  marginMinutes?: DurationSpread;
  learn?: number;
  modes?: Record<string, number>;
  replan?: boolean;
  travelGroups?: TravelGroupShare[];
  addons?: Record<string, unknown>;
}

const isFullActivity = (change: ActivityChange): change is PopulationActivity =>
  !("remove" in change) && change.need !== undefined && change.at !== undefined && change.start !== undefined && change.stay !== undefined;

function mergeActivityChanges(base: readonly ActivityChange[] | undefined, over: readonly ActivityChange[] | undefined): ActivityChange[] | undefined {
  if (!base?.length && !over?.length) return undefined;
  const order: string[] = [];
  const byId = new Map<string, ActivityChange>();
  for (const item of [...(base ?? []), ...(over ?? [])]) {
    if (!byId.has(item.id)) order.push(item.id);
    if ("remove" in item || isFullActivity(item)) {
      byId.set(item.id, structuredClone(item));
    } else {
      const prev = byId.get(item.id);
      if (prev && !("remove" in prev)) byId.set(item.id, { ...prev, ...structuredClone(item) });
      else byId.set(item.id, structuredClone(item));
    }
  }
  return order.map((id) => byId.get(id)).filter((item): item is ActivityChange => item !== undefined);
}

function mergeGroupEntry(preset: PopulationGroup, own: PopulationGroup): PopulationGroup {
  const traits: Record<string, Record<string, number>> = { ...structuredClone(preset.traits ?? {}) };
  for (const [catId, shares] of Object.entries(own.traits ?? {})) traits[catId] = { ...shares };
  const activities = mergeActivityChanges(preset.routine?.activities, own.routine?.activities);
  const routinePreset = own.routine?.preset ?? preset.routine?.preset;
  const routine = routinePreset !== undefined || activities !== undefined
    ? { ...(routinePreset !== undefined ? { preset: routinePreset } : {}), ...(activities !== undefined ? { activities } : {}) }
    : undefined;
  const modes = preset.modes || own.modes ? { ...preset.modes, ...own.modes } : undefined;
  const travelGroups = own.travelGroups !== undefined
    ? structuredClone(own.travelGroups)
    : preset.travelGroups !== undefined ? structuredClone(preset.travelGroups) : undefined;
  const addons = preset.addons || own.addons ? { ...preset.addons, ...own.addons } : undefined;
  return {
    ...preset,
    ...own,
    ...(Object.keys(traits).length ? { traits } : {}),
    ...(routine ? { routine } : {}),
    ...(modes ? { modes } : {}),
    ...(travelGroups !== undefined ? { travelGroups } : {}),
    ...(addons ? { addons } : {}),
  };
}

function mergeById<T extends { id: string }>(
  preset: readonly T[] | undefined,
  own: readonly T[] | undefined,
  combine: (a: T, b: T) => T = (_a, b) => structuredClone(b),
): T[] | undefined {
  if (!preset?.length && !own?.length) return undefined;
  const order: string[] = [];
  const map = new Map<string, T>();
  for (const item of preset ?? []) {
    order.push(item.id);
    map.set(item.id, structuredClone(item));
  }
  for (const item of own ?? []) {
    const prev = map.get(item.id);
    if (prev) map.set(item.id, combine(prev, item));
    else {
      order.push(item.id);
      map.set(item.id, structuredClone(item));
    }
  }
  return order.map((id) => map.get(id)).filter((item): item is T => item !== undefined);
}

/** Merges a population preset with a project's own overrides, field by field and entry by id. */
export function mergePopulation(
  preset: PopulationSettings | undefined,
  own: PopulationSettings | undefined,
): PopulationSettings {
  const categories = mergeById<TraitCategory>(preset?.categories, own?.categories);
  const groups = mergeById<PopulationGroup>(preset?.groups, own?.groups, mergeGroupEntry);
  const visitors = mergeById<VisitorStream>(preset?.visitors, own?.visitors);
  const outings = mergeById<PopulationOuting>(preset?.outings, own?.outings);
  const sources = own?.sources ?? preset?.sources;
  const planner = preset?.planner || own?.planner ? { ...preset?.planner, ...own?.planner } : undefined;
  const excluded: Record<string, number[]> = {};
  for (const id of new Set([...Object.keys(preset?.excluded ?? {}), ...Object.keys(own?.excluded ?? {})])) {
    excluded[id] = [...new Set([...(preset?.excluded?.[id] ?? []), ...(own?.excluded?.[id] ?? [])])].sort((a, b) => a - b);
  }
  const seed = own?.seed ?? preset?.seed;
  const scale = own?.scale ?? preset?.scale;
  const footDetail = own?.footDetail ?? preset?.footDetail;
  const walkingDay = own?.walkingDay ?? preset?.walkingDay;
  const flowGroups = own?.flowGroups ?? preset?.flowGroups;
  return {
    ...(seed !== undefined ? { seed } : {}),
    ...(scale !== undefined ? { scale } : {}),
    ...(planner ? { planner } : {}),
    ...(footDetail !== undefined ? { footDetail } : {}),
    ...(walkingDay && { walkingDay }),
    ...(flowGroups !== undefined ? { flowGroups } : {}),
    ...(categories ? { categories } : {}),
    ...(groups ? { groups } : {}),
    ...(visitors ? { visitors } : {}),
    ...(outings ? { outings } : {}),
    ...(sources ? { sources } : {}),
    ...(Object.keys(excluded).length ? { excluded } : {}),
  };
}

/** Points a project at a population preset (population/<slug>), or clears it when empty. */
export function setPopulation(project: PopulationSource, ref: string | undefined): void {
  if (ref) project.population = populationRefSchema.parse(ref);
  else delete project.population;
}

/** Resolves a project's effective population: its preset, merged with its own settings and validated. */
export function projectPopulation(project: PopulationSource, presets: PopulationPresets): PopulationSettings | undefined {
  if (project.population === undefined && project.populationSettings === undefined) return undefined;
  let preset: PopulationSettings | undefined;
  if (project.population !== undefined) {
    const match = populationRefPattern.exec(project.population);
    if (!match) throw new Error("Reference a population preset as population/<slug>.");
    const [, slug = "", version] = match;
    preset = presets(slug, version);
    if (!preset) throw new Error("No population preset named " + project.population + ".");
  }
  return validatePopulation(mergePopulation(preset, project.populationSettings));
}

function patchActivity(existing: PopulationActivity, change: Exclude<ActivityChange, { remove: true }>): PopulationActivity {
  const cloned = structuredClone(change);
  return {
    ...existing,
    ...(cloned.need !== undefined ? { need: cloned.need } : {}),
    ...(cloned.at !== undefined ? { at: cloned.at } : {}),
    ...(cloned.start !== undefined ? { start: cloned.start } : {}),
    ...(cloned.stay !== undefined ? { stay: cloned.stay } : {}),
    ...(cloned.notBefore !== undefined ? { notBefore: cloned.notBefore } : {}),
    ...(cloned.earlyMinutes !== undefined ? { earlyMinutes: cloned.earlyMinutes } : {}),
    ...(cloned.lateMinutes !== undefined ? { lateMinutes: cloned.lateMinutes } : {}),
    ...(cloned.giveUpMinutes !== undefined ? { giveUpMinutes: cloned.giveUpMinutes } : {}),
    ...(cloned.takes !== undefined ? { takes: cloned.takes } : {}),
    ...(cloned.through !== undefined ? { through: cloned.through } : {}),
    ...(cloned.chance !== undefined ? { chance: cloned.chance } : {}),
    ...(cloned.days !== undefined ? { days: cloned.days } : {}),
    ...(cloned.when !== undefined ? { when: cloned.when } : {}),
  };
}

function applyActivityChanges(inherited: readonly PopulationActivity[], changes: readonly ActivityChange[] | undefined, groupId: string): PopulationActivity[] {
  const order = inherited.map((a) => a.id);
  const byId = new Map<string, PopulationActivity>(inherited.map((a) => [a.id, structuredClone(a)]));
  for (const change of changes ?? []) {
    if ("remove" in change) {
      byId.delete(change.id);
      continue;
    }
    const existing = byId.get(change.id);
    if (existing) {
      byId.set(change.id, patchActivity(existing, change));
    } else if (isFullActivity(change)) {
      order.push(change.id);
      byId.set(change.id, structuredClone(change));
    } else {
      throw new Error(`Group ${groupId} patches activity ${change.id}, which no ancestor defines.`);
    }
  }
  return order.map((id) => byId.get(id)).filter((a): a is PopulationActivity => a !== undefined);
}

// Largest-remainder rounding so subgroup integer counts always sum to their parent's exact count.
function partitionCounts(total: number, shares: readonly { id: string; share: number }[]): Map<string, number> {
  const exact = shares.map((item, index) => {
    const raw = total * item.share;
    const whole = Math.floor(raw);
    return { id: item.id, whole, rem: raw - whole, index };
  });
  let left = total - exact.reduce((acc, item) => acc + item.whole, 0);
  const byRemainder = [...exact].sort((a, b) => b.rem - a.rem || a.index - b.index);
  for (const item of byRemainder) {
    if (left <= 0) break;
    item.whole += 1;
    left -= 1;
  }
  return new Map(exact.map((item) => [item.id, item.whole]));
}

/** Walks the validated group tree root-to-leaf, inheriting fields, traits, routines and exact counts. */
export function resolvePopulationGroups(input: PopulationSettings): ResolvedLeafGroup[] {
  const settings = validatePopulation(input);
  const groups = settings.groups ?? [];
  const children = new Map<string, PopulationGroup[]>();
  const roots: PopulationGroup[] = [];
  for (const group of groups) {
    if (group.parent === undefined) roots.push(group);
    else {
      const list = children.get(group.parent) ?? [];
      list.push(group);
      children.set(group.parent, list);
    }
  }
  const leaves: ResolvedLeafGroup[] = [];
  function walk(group: PopulationGroup, count: number, inherited: Omit<ResolvedLeafGroup, "id" | "label" | "count">): void {
    const traits: Record<string, Record<string, number>> = { ...inherited.traits };
    for (const [catId, shares] of Object.entries(group.traits ?? {})) traits[catId] = { ...shares };
    const activities = applyActivityChanges(inherited.activities, group.routine?.activities, group.id);
    const modes = inherited.modes || group.modes ? { ...inherited.modes, ...group.modes } : undefined;
    const addons = inherited.addons || group.addons ? { ...inherited.addons, ...group.addons } : undefined;
    const railOrigin = group.railOrigin ?? inherited.railOrigin;
    const railDepart = group.railDepart ?? inherited.railDepart;
    const next: Omit<ResolvedLeafGroup, "id" | "label" | "count"> = {
      lineage: [...inherited.lineage, group.id],
      traits,
      activities,
      ...(railOrigin ? { railOrigin } : {}),
      ...(railDepart ? { railDepart } : {}),
      ...(!railOrigin && (group.home ?? inherited.home) ? { home: group.home ?? inherited.home } : {}),
      ...(group.work ?? inherited.work ? { work: group.work ?? inherited.work } : {}),
      ...(group.dress ?? inherited.dress ? { dress: group.dress ?? inherited.dress } : {}),
      ...((group.flowWindowSeconds ?? inherited.flowWindowSeconds) !== undefined && { flowWindowSeconds: group.flowWindowSeconds ?? inherited.flowWindowSeconds }),
      ...(group.walkSpeed ?? inherited.walkSpeed ? { walkSpeed: group.walkSpeed ?? inherited.walkSpeed } : {}),
      ...(group.marginMinutes ?? inherited.marginMinutes ? { marginMinutes: group.marginMinutes ?? inherited.marginMinutes } : {}),
      ...(group.learn ?? inherited.learn !== undefined ? { learn: group.learn ?? inherited.learn } : {}),
      ...(modes ? { modes } : {}),
      ...(group.replan ?? inherited.replan !== undefined ? { replan: group.replan ?? inherited.replan } : {}),
      ...((group.travelGroups ?? inherited.travelGroups) !== undefined
        ? { travelGroups: structuredClone(group.travelGroups ?? inherited.travelGroups!) }
        : {}),
      ...(addons ? { addons } : {}),
    };
    const subs = children.get(group.id);
    if (!subs?.length) {
      if (count > 0) leaves.push({ id: group.id, label: group.label, count, ...next });
      return;
    }
    const counts = partitionCounts(count, subs.map((sub) => ({ id: sub.id, share: "share" in sub.size ? sub.size.share : 0 })));
    for (const sub of subs) walk(sub, counts.get(sub.id) ?? 0, next);
  }
  for (const root of roots) {
    const count = "count" in root.size ? root.size.count : 0;
    walk(root, count, { lineage: [], traits: {}, activities: [] });
  }
  return leaves;
}
