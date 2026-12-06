// Validation for population shares, category conditioning, group trees, spreads and activities.
import {
  populationSettingsSchema,
  type ActivityChange,
  type DurationSpread,
  type PopulationGroup,
  type PopulationSettings,
  type SpeedSpread,
  type TimeSpread,
  type TraitCategory,
} from "./schema.ts";

const SHARE_TOLERANCE = 1e-6;

const clockMinutes = (time: string): number => {
  const [h = 0, m = 0] = time.split(":").map(Number);
  return h * 60 + m;
};

const sum = (values: Iterable<number>): number => {
  let total = 0;
  for (const value of values) total += value;
  return total;
};

function checkTimeSpread(spread: TimeSpread | undefined, label: string): void {
  if (!spread || typeof spread === "string") return;
  if ("from" in spread) {
    if (clockMinutes(spread.from) > clockMinutes(spread.to))
      throw new Error(`${label} uniform time range runs backwards (${spread.from} to ${spread.to}).`);
    return;
  }
  if (spread.min && spread.max && clockMinutes(spread.min) > clockMinutes(spread.max))
    throw new Error(`${label} time bounds run backwards (${spread.min} to ${spread.max}).`);
}

function checkDurationSpread(spread: DurationSpread | undefined, label: string): void {
  if (spread === undefined || typeof spread === "number") return;
  if ("from" in spread) {
    if (spread.from > spread.to) throw new Error(`${label} uniform duration range runs backwards (${spread.from} to ${spread.to}).`);
    return;
  }
  if (spread.min !== undefined && spread.max !== undefined && spread.min > spread.max)
    throw new Error(`${label} duration bounds run backwards (${spread.min} to ${spread.max}).`);
}

function checkSpeedSpread(spread: SpeedSpread | undefined, label: string): void {
  if (spread === undefined || typeof spread === "number" || "mean" in spread) return;
  if (spread.from > spread.to) throw new Error(`${label} uniform walkSpeed range runs backwards (${spread.from} to ${spread.to}).`);
}

function checkCategories(categories: readonly TraitCategory[]): Map<string, TraitCategory> {
  const byId = new Map<string, TraitCategory>();
  for (const category of categories) {
    if (byId.has(category.id)) throw new Error(`Duplicate trait category: ${category.id}.`);
    byId.set(category.id, category);
    const seenValues = new Set<string>();
    for (const value of category.values) {
      if (seenValues.has(value.id)) throw new Error(`Trait category ${category.id} repeats value ${value.id}.`);
      seenValues.add(value.id);
    }
    if (category.pick === "one") {
      const total = sum(category.values.map((v) => v.share));
      if (Math.abs(total - 1) > SHARE_TOLERANCE)
        throw new Error(`Trait category ${category.id} (pick: "one") shares must sum to 1 (got ${total.toFixed(6)}).`);
    }
  }
  for (const category of categories) {
    if (!category.given) continue;
    const parent = byId.get(category.given.category);
    if (!parent) throw new Error(`Trait category ${category.id} conditions on unknown category ${category.given.category}.`);
    if (parent.id === category.id) throw new Error(`Trait category ${category.id} cannot condition on itself.`);
    const visited = new Set([category.id]);
    let cursor: TraitCategory | undefined = parent;
    while (cursor?.given) {
      if (visited.has(cursor.id)) throw new Error(`Trait category ${category.id} has a cycle in its given chain.`);
      visited.add(cursor.id);
      cursor = byId.get(cursor.given.category);
    }
    const parentValues = new Set(parent.values.map((v) => v.id));
    const ownValues = new Set(category.values.map((v) => v.id));
    for (const [parentValue, row] of Object.entries(category.given.shares)) {
      if (!parentValues.has(parentValue))
        throw new Error(`Trait category ${category.id} given row names unknown ${parent.id} value ${parentValue}.`);
      for (const valueId of Object.keys(row)) {
        if (!ownValues.has(valueId))
          throw new Error(`Trait category ${category.id} given row for ${parentValue} names unknown value ${valueId}.`);
      }
      if (category.pick === "one") {
        const total = sum(Object.values(row));
        if (Math.abs(total - 1) > SHARE_TOLERANCE)
          throw new Error(`Trait category ${category.id} given ${parent.id}=${parentValue} shares must sum to 1 (got ${total.toFixed(6)}).`);
      }
    }
  }
  return byId;
}

function checkActivity(change: ActivityChange, groupId: string, categories: ReadonlyMap<string, TraitCategory>): void {
  if ("remove" in change) return;
  const label = `Group ${groupId} activity ${change.id}`;
  checkTimeSpread(change.start, `${label} start`);
  checkTimeSpread(change.notBefore, `${label} notBefore`);
  checkDurationSpread(change.stay, `${label} stay`);
  if (change.giveUpMinutes !== undefined && change.lateMinutes !== undefined && change.giveUpMinutes < change.lateMinutes)
    throw new Error(`${label} giveUpMinutes (${change.giveUpMinutes}) must be at least lateMinutes (${change.lateMinutes}).`);
  if (change.when) {
    for (const [catId, wanted] of Object.entries(change.when)) {
      const category = categories.get(catId);
      if (!category) throw new Error(`${label} when references unknown trait category ${catId}.`);
      const known = new Set(category.values.map((v) => v.id));
      for (const valueId of wanted) {
        if (!known.has(valueId)) throw new Error(`${label} when references unknown ${catId} value ${valueId}.`);
      }
    }
  }
}

function checkGroups(groups: readonly PopulationGroup[], categories: ReadonlyMap<string, TraitCategory>): Map<string, PopulationGroup> {
  const byId = new Map<string, PopulationGroup>();
  const children = new Map<string, PopulationGroup[]>();
  for (const group of groups) {
    if (byId.has(group.id)) throw new Error(`Duplicate population group: ${group.id}.`);
    byId.set(group.id, group);
  }
  for (const group of groups) {
    if (group.parent === undefined) {
      if (!("count" in group.size)) throw new Error(`Root population group ${group.id} must declare a count, not a share.`);
    } else {
      if (!byId.has(group.parent)) throw new Error(`Population group ${group.id} names unknown parent ${group.parent}.`);
      if (!("share" in group.size)) throw new Error(`Subgroup ${group.id} must declare a share of its parent, not a count.`);
      const list = children.get(group.parent) ?? [];
      list.push(group);
      children.set(group.parent, list);
    }
    const seen = new Set([group.id]);
    let parent = group.parent;
    while (parent !== undefined) {
      if (seen.has(parent)) throw new Error(`Population group ${group.id} has a cycle in its parent chain.`);
      seen.add(parent);
      parent = byId.get(parent)?.parent;
    }
    checkSpeedSpread(group.walkSpeed, `Group ${group.id}`);
    checkDurationSpread(group.marginMinutes, `Group ${group.id} marginMinutes`);
    if (group.traits) {
      for (const [catId, shares] of Object.entries(group.traits)) {
        const category = categories.get(catId);
        if (!category) throw new Error(`Group ${group.id} overrides unknown trait category ${catId}.`);
        const known = new Set(category.values.map((v) => v.id));
        for (const valueId of Object.keys(shares)) {
          if (!known.has(valueId)) throw new Error(`Group ${group.id} overrides unknown ${catId} value ${valueId}.`);
        }
        if (category.pick === "one") {
          const total = sum(Object.values(shares));
          if (Math.abs(total - 1) > SHARE_TOLERANCE)
            throw new Error(`Group ${group.id} override for ${catId} (pick: "one") shares must sum to 1 (got ${total.toFixed(6)}).`);
        }
      }
    }
    const activityIds = new Set<string>();
    for (const change of group.routine?.activities ?? []) {
      if (activityIds.has(change.id)) throw new Error(`Group ${group.id} repeats activity ${change.id}.`);
      activityIds.add(change.id);
      checkActivity(change, group.id, categories);
    }
    if (group.travelGroups?.length) {
      const seenTravel = new Set<string>();
      let shareTotal = 0;
      for (const spec of group.travelGroups) {
        if (seenTravel.has(spec.id)) throw new Error(`Group ${group.id} repeats travelGroup ${spec.id}.`);
        seenTravel.add(spec.id);
        shareTotal += spec.share;
        if (typeof spec.size !== "number" && spec.size.from > spec.size.to) {
          throw new Error(`Group ${group.id} travelGroup ${spec.id} size range runs backwards (${spec.size.from} to ${spec.size.to}).`);
        }
      }
      if (shareTotal > 1 + SHARE_TOLERANCE) {
        throw new Error(`Group ${group.id} travelGroup shares exceed 1 (got ${shareTotal.toFixed(6)}).`);
      }
    }
  }
  for (const [parentId, subs] of children) {
    const total = sum(subs.map((sub) => ("share" in sub.size ? sub.size.share : 0)));
    if (Math.abs(total - 1) > SHARE_TOLERANCE)
      throw new Error(`Subgroups of ${parentId} must partition it (shares sum to ${total.toFixed(6)}, expected 1).`);
  }
  return byId;
}

/** Parses and validates a population definition: shares, tree partition, cycles and references. */
export function validatePopulation(input: PopulationSettings): PopulationSettings {
  const settings = populationSettingsSchema.parse(input);
  const categories = checkCategories(settings.categories ?? []);
  const groups = checkGroups(settings.groups ?? [], categories);
  const streamIds = new Set<string>();
  for (const stream of settings.visitors ?? []) {
    if (streamIds.has(stream.id)) throw new Error(`Duplicate visitor stream: ${stream.id}.`);
    streamIds.add(stream.id);
    if (!groups.has(stream.group)) throw new Error(`Visitor stream ${stream.id} names unknown group ${stream.group}.`);
    if (sum(stream.byHour) <= 0) throw new Error(`Visitor stream ${stream.id} byHour weights must sum above 0.`);
    checkDurationSpread(stream.stay, `Visitor stream ${stream.id} stay`);
    if (stream.regulars) checkDurationSpread(stream.regulars.everyDays, `Visitor stream ${stream.id} regulars.everyDays`);
  }
  return settings;
}
