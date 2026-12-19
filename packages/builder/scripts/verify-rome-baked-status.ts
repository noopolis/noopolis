// A baked building label can never be stronger than its plan: a typological plan caps at "reconstructed", a plan
// reconstructed from a published plan caps at "attested_fur", only an excavated plan may bake "excavated".

/** The fields of a source record that the status checks read. */
interface BaseRecord {
  id?: string;
  status?: string;
  plan_basis?: string;
  baked_names?: string[];
}

const STATUS_RANK: Readonly<Record<string, number>> = { guessed: 0, reconstructed: 1, attested_fur: 2, excavated: 3 };
const BASIS_CAP: Readonly<Record<string, number>> = {
  guess: 0, typological: 1, "reconstructed from a published plan": 2, excavated: 3,
};

export interface BakedMapNames {
  names: readonly string[];
  buildings: { named: readonly number[]; status?: readonly number[] };
}

const STATUS_BY_INDEX = ["excavated", "attested_fur", "reconstructed", "guessed"] as const;

/** Reads every named building of a baked map.json as name to status (undefined when unlabelled). */
export function bakedStatuses(map: BakedMapNames): Map<string, string | undefined> {
  const out = new Map<string, string | undefined>();
  const { named, status = [] } = map.buildings;
  for (let i = 0; i + 1 < named.length; i += 2) {
    const index = named[i]!, name = map.names[named[i + 1]!];
    const code = status[index] ?? -1;
    if (name !== undefined) out.set(name, code >= 0 ? STATUS_BY_INDEX[code] : undefined);
  }
  return out;
}

/** Plans may list `baked_names`; each must exist in the baked map and carry a label no stronger than its plan allows. */
export function checkBakedStatuses(plans: readonly BaseRecord[], baked: ReadonlyMap<string, string | undefined>): string[] {
  const errors: string[] = [];
  for (const plan of plans) {
    const cap = BASIS_CAP[plan.plan_basis ?? ""];
    if (cap === undefined || !plan.baked_names) continue;
    for (const name of plan.baked_names) {
      if (!baked.has(name)) {
        errors.push(`${plan.id}: baked name "${name}" is missing from the baked map`);
        continue;
      }
      const label = baked.get(name);
      const rank = label === undefined ? 0 : STATUS_RANK[label] ?? 0;
      if (rank > cap) {
        errors.push(`${plan.id}: "${name}" is baked "${label}", stronger than its plan_basis "${plan.plan_basis}" allows`);
      }
    }
  }
  return errors;
}

/** A place record may not claim a status stronger than the plan with the same id suffix. */
export function checkPlaceStatuses(places: readonly BaseRecord[], plans: readonly BaseRecord[]): string[] {
  const byId = new Map(plans.map((p) => [p.id, p]));
  const errors: string[] = [];
  for (const place of places) {
    const plan = byId.get(`plan-${place.id}`);
    const cap = BASIS_CAP[plan?.plan_basis ?? ""];
    if (cap === undefined) continue;
    if ((STATUS_RANK[place.status ?? ""] ?? 0) > cap) {
      errors.push(`${place.id}: place status "${place.status}" is stronger than ${plan?.id} plan_basis "${plan?.plan_basis}"`);
    }
  }
  return errors;
}
