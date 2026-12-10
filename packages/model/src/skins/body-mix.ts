// Which look each body in a world wears: a person's own look, else the world's mix, else today's robot. Looks only.
// The mix is deterministic for a seed (the project id): named people split exactly by the declared shares (largest
// remainder over a seeded order), and the unnamed crowd, drawn on demand, by a seeded hash of each member's id, so the
// same member always wears the same look and a large crowd matches the shares.
import { bodyLook, bodyLookIds, familyLooks, isBodyFamilyId, isBodyLookId, type BodyLookId, type BodyLooks, type BodyMixEntry } from "./body-looks.ts";

export type BodyLookOf = (id: string) => BodyLookId;

// FNV-1a then a murmur finaliser: a well spread 32-bit hash of the seed and id, as a number in [0, 1).
export function seededUnit(seed: string, id: string): number {
  let h = 2166136261;
  const text = seed + "\u0000" + id;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Each look's share of everyone, families spread evenly over their looks, normalised; empty when nothing has a share. */
export function bodyMixShares(mix: readonly BodyMixEntry[]): [BodyLookId, number][] {
  const shares = new Map<BodyLookId, number>();
  for (const entry of mix) {
    if (!(entry.share > 0)) continue;
    const looks = isBodyFamilyId(entry.look) ? familyLooks(entry.look) : isBodyLookId(entry.look) ? [entry.look] : [];
    const weight = (look: BodyLookId): number => looks.length > 1 ? bodyLook(look).weight ?? 1 : 1;
    const total = looks.reduce((sum, look) => sum + weight(look), 0);
    for (const look of looks) shares.set(look, (shares.get(look) ?? 0) + entry.share * weight(look) / total);
  }
  const total = [...shares.values()].reduce((sum, share) => sum + share, 0);
  // Catalog order, so the order shares were written in never changes who wears what.
  return total > 0 ? bodyLookIds.filter((id) => shares.has(id)).map((id) => [id, shares.get(id)! / total]) : [];
}

function pick(shares: readonly [BodyLookId, number][], unit: number): BodyLookId {
  let edge = 0;
  for (const [look, share] of shares) if (unit < (edge += share)) return look;
  return shares[shares.length - 1]?.[0] ?? "robot";
}

/** The look of one crowd member in a mix, by a seeded hash of its id. */
export function mixLookOf(shares: readonly [BodyLookId, number][], seed: string, id: string): BodyLookId {
  return shares.length ? pick(shares, seededUnit(seed, id)) : "robot";
}

/** Exact split of named ids over the shares: each look gets its largest-remainder count, ids taken in a seeded order. */
export function splitByShares(shares: readonly [BodyLookId, number][], seed: string, ids: readonly string[]): Map<string, BodyLookId> {
  const out = new Map<string, BodyLookId>();
  if (!shares.length) return out;
  const counts = shares.map(([, share]) => Math.floor(share * ids.length));
  const order = shares.map(([, share], i) => [share * ids.length - counts[i]!, i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let left = ids.length - counts.reduce((a, b) => a + b, 0), k = 0; left > 0; left--, k++) counts[order[k]![1]]! += 1;
  const ranked = [...ids].sort((a, b) => seededUnit(seed, a) - seededUnit(seed, b) || (a < b ? -1 : 1));
  let at = 0;
  shares.forEach(([look], i) => { for (let n = 0; n < counts[i]!; n++) out.set(ranked[at++]!, look); });
  return out;
}

interface LookedProject {
  id: string;
  people: readonly { id: string; bodyLook?: BodyLookId | undefined }[];
  bodyLooks?: BodyLooks | undefined;
}

/**
 * Who wears what in a project: undefined when nobody wears anything but today's robot, so engines keep their
 * plain path. Otherwise a function from any body's id (named person or crowd member) to its look.
 */
export function bodyLookResolver(project: LookedProject): BodyLookOf | undefined {
  const shares = bodyMixShares(project.bodyLooks?.mix ?? []);
  const own = new Map<string, BodyLookId>();
  for (const person of project.people) if (person.bodyLook && isBodyLookId(person.bodyLook)) own.set(person.id, person.bodyLook);
  const onlyRobots = shares.every(([look]) => look === "robot");
  if (onlyRobots && [...own.values()].every((look) => look === "robot")) return undefined;
  const named = splitByShares(shares, project.id, project.people.filter((person) => !own.has(person.id)).map((person) => person.id));
  // The crowd is drawn every frame: each member's look is worked out once (bounded, dropped wholesale when full).
  const crowd = new Map<string, BodyLookId>();
  return (id) => {
    const fixed = own.get(id) ?? named.get(id);
    if (fixed) return fixed;
    let look = crowd.get(id);
    if (!look) {
      if (crowd.size >= 100000) crowd.clear();
      crowd.set(id, look = mixLookOf(shares, project.id, id));
    }
    return look;
  };
}

/** A short label of a mix, such as "70% People, 20% Dogs, 10% Robots". */
export function bodyMixLabel(mix: readonly BodyMixEntry[] | undefined): string {
  const total = (mix ?? []).reduce((sum, entry) => sum + Math.max(0, entry.share), 0);
  if (!mix?.length || total <= 0) return "All robots";
  return mix.filter((entry) => entry.share > 0).map((entry) => {
    const name = isBodyFamilyId(entry.look) ? entry.look[0]!.toUpperCase() + entry.look.slice(1) : bodyLook(entry.look).name;
    return Math.round(entry.share / total * 100) + "% " + name;
  }).join(", ");
}
