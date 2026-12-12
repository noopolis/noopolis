// The parts of a Simfile world document that Noopolis reads and writes. Authored worlds may hold more.
import { isAlias, isMap, isScalar, parseDocument, stringify, visit, type Document, type Pair, type YAMLMap } from "yaml";

export const SIMFILE_VERSIONS = ["0.1", "0.2", "0.3"] as const;
export type SimfileVersion = (typeof SIMFILE_VERSIONS)[number];
export const CURRENT_SIMFILE_VERSION: SimfileVersion = "0.2";
export const isSimfileVersion = (value: unknown): value is SimfileVersion => value === "0.1" || value === "0.2" || value === "0.3";

export interface SimClock { seed?: string; tick?: string; sim_per_tick?: string; speed?: number; [key: string]: unknown }
export interface SimAccessSet {
  senses?: string[];
  affordances?: string[];
  profile?: string;
  classes?: string[];
  [key: string]: unknown;
}
export interface SimMovementProfile {
  speed?: number;
  size?: [number, number, number];
  classes?: string[];
  rest_classes?: string[];
  yield_priority?: number;
  altitude?: [number, number];
  switch_to?: string[];
  flow_groups?: boolean;
  /** Route cost per metre by link class for flow groups on this profile (unlisted classes cost 1). */
  class_costs?: Record<string, number>;
  [key: string]: unknown;
}
export interface SimOpening {
  section?: string;
  node?: number;
  cycle_ticks: number;
  open_ticks: number;
  offset_ticks?: number;
  classes?: string[];
  [key: string]: unknown;
}
export interface SimActor {
  policy?: string;
  entity?: string;
  access?: string;
  profile?: string;
  classes?: string[];
  speed?: number;
  senses?: string[];
  affordances?: string[];
  walk_speed?: number;
  goals?: Record<string, unknown>[];
  [key: string]: unknown;
}
export interface SimInstrument {
  kind: string;
  latency?: string;
  refresh?: string;
  error?: string;
  [key: string]: unknown;
}
export interface SimPolicy {
  kind: string;
  estimate?: "habit" | "planner";
  planner?: string;
  margin?: unknown;
  learn?: number;
  modes?: Record<string, number>;
  replan?: boolean;
  [key: string]: unknown;
}
export type SimGroupSplit = "never" | "on_capacity" | "on_wait";
export type SimGroupRejoin = "at_destination" | "next_node" | "manual";
export type SimCohortGroupSize = number | { uniform: [number, number] };
export interface SimGroup {
  members: string[];
  leader?: string;
  cohesion?: number;
  split?: SimGroupSplit;
  rejoin?: SimGroupRejoin;
  [key: string]: unknown;
}
export interface SimCohort {
  count?: number;
  seed?: string;
  policy?: string;
  start?: string;
  access?: string;
  profile?: string;
  classes?: string[];
  senses?: string[];
  affordances?: string[];
  flow_window_seconds?: number;
  group_size?: SimCohortGroupSize;
  cohesion?: number;
  split?: SimGroupSplit;
  rejoin?: SimGroupRejoin;
  params?: Record<string, unknown>;
  anchors?: Record<string, string[] | Record<string, number>>;
  goals?: Record<string, unknown>[];
  [key: string]: unknown;
}
export interface SimVariable {
  scope?: string;
  range?: string;
  initial?: number;
  derive?: { eq: string };
  fed_by?: string;
  [key: string]: unknown;
}
export interface SimGenerator {
  kind: string;
  variable: string;
  set_eq?: string;
  delta_eq?: string;
  uniform?: number[];
  [key: string]: unknown;
}
export interface SimPlace {
  label?: string;
  at?: number;
  classes?: string[];
  rest_capacity?: Record<string, number>;
  [key: string]: unknown;
}
// A walking route's gates: [fraction along the path, node] pairs, optionally per walker.
export type SimGate = [number, unknown];
export interface SimWalk { via: SimGate[]; reverse_via?: SimGate[]; by_agent?: Record<string, { via: SimGate[] }> }
export interface SimRoute {
  from: string;
  to: string;
  mode?: string;
  direction?: string;
  travel_ticks?: number;
  walk?: SimWalk;
  [key: string]: unknown;
}
export interface SimRule { do?: { route?: string | undefined; [key: string]: unknown }[] | undefined; [key: string]: unknown }
export interface SimOuting {
  id: string;
  share: number;
  at: string;
  spread_minutes: number;
  stay_minutes: number;
  from?: "start" | "away";
}
export interface SimNavigation {
  links?: unknown[][];
  changes?: unknown[];
  openings?: SimOpening[];
  foot_detail?: "adaptive" | "full";
  detail_radius?: number;
  trip_detail?: "crowd" | "everyone";
  flow_groups?: boolean;
  outings?: SimOuting[];
  [key: string]: unknown;
}
export const SIM_DATA_SECTIONS = ["places", "navigation", "routes", "services", "bodies"] as const;
export type SimDataSection = (typeof SIM_DATA_SECTIONS)[number];
export interface SimDataRef { path: string; sha256: string }
export type SimData = Partial<Record<SimDataSection, SimDataRef>>;

export interface SimWorld {
  simfile_version?: string;
  name?: string;
  spawnfile?: string;
  clock: SimClock;
  data?: SimData;
  movement?: { walk_speed?: number; [key: string]: unknown };
  movement_profiles?: Record<string, SimMovementProfile>;
  instruments?: Record<string, SimInstrument>;
  access?: Record<string, SimAccessSet>;
  policies?: Record<string, SimPolicy>;
  actors?: Record<string, SimActor>;
  groups?: Record<string, SimGroup>;
  cohorts?: Record<string, SimCohort>;
  variables?: Record<string, SimVariable>;
  generators?: Record<string, SimGenerator>;
  places?: Record<string, SimPlace>;
  presence?: Record<string, string>;
  routes?: Record<string, SimRoute>;
  rules?: Record<string, SimRule>;
  probes?: Record<string, Record<string, unknown>>;
  world?: { id?: string; [key: string]: unknown };
  navigation?: SimNavigation;
  [key: string]: unknown;
}
// Declarations a world package adds to a Simfile.
export interface SimDeclarations {
  variables: Record<string, SimVariable>;
  generators?: Record<string, SimGenerator>;
}

type LooseRecord = Record<string, unknown>;
const SIMFILE_IDENTIFIER = /^[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*$/;
const isRecord = (value: unknown): value is LooseRecord => typeof value === "object" && value !== null && !Array.isArray(value);

const uniqueStrings = (...lists: unknown[]): string[] => {
  const seen = new Set<string>();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) seen.add(String(item));
  }
  return [...seen];
};

function hasLegacyGrants(raw: LooseRecord): boolean {
  if (isRecord(raw.world) && Object.hasOwn(raw.world, "grants")) return true;
  for (const section of ["actors", "cohorts"] as const) {
    const holders = raw[section];
    if (!isRecord(holders)) continue;
    for (const holder of Object.values(holders)) {
      if (isRecord(holder) && Object.hasOwn(holder, "grants")) return true;
    }
  }
  return false;
}

/** Agent ids seated in the world server or declared with `policy: agent` (plus any unlowered 0.1 `world.grants`). */
export function simfileAgentIds(world: Pick<SimWorld, "actors" | "world">): string[] {
  const ids = new Set<string>();
  if (isRecord(world.world) && isRecord(world.world.grants)) {
    for (const id of Object.keys(world.world.grants)) ids.add(id);
  }
  if (isRecord(world.actors)) {
    for (const [id, actor] of Object.entries(world.actors)) {
      if (isRecord(actor) && (actor.policy === "agent" || actor.entity !== undefined)) ids.add(id);
    }
  }
  return [...ids];
}

function lowerRecord(
  raw: LooseRecord,
  sharedAccess: Record<string, SimAccessSet> = {},
  holderSets: ReadonlyMap<string, string> = new Map(),
): LooseRecord {
  const next = structuredClone(raw);
  next.simfile_version = CURRENT_SIMFILE_VERSION;
  if (Object.keys(sharedAccess).length > 0) {
    next.access = { ...(isRecord(next.access) ? (next.access as Record<string, SimAccessSet>) : {}), ...sharedAccess };
  }
  for (const section of ["actors", "cohorts"] as const) {
    const holders = next[section];
    if (!isRecord(holders)) continue;
    for (const [id, holder] of Object.entries(holders)) {
      if (!isRecord(holder) || !Object.hasOwn(holder, "grants")) continue;
      const grants = isRecord(holder.grants) ? holder.grants : {};
      delete holder.grants;
      const setName = holderSets.get(section + ":" + id);
      if (setName !== undefined) {
        holder.access = setName;
      } else {
        const senses = uniqueStrings(holder.senses, grants.senses);
        if (senses.length > 0) holder.senses = senses;
        else delete holder.senses;
        const affordances = uniqueStrings(holder.affordances, grants.affordances);
        if (affordances.length > 0) holder.affordances = affordances;
        else delete holder.affordances;
      }
    }
  }
  if (isRecord(next.world) && Object.hasOwn(next.world, "grants")) {
    const participants = isRecord(next.world.grants) ? next.world.grants : {};
    delete next.world.grants;
    if (Object.keys(next.world).length === 0) delete next.world;
    const presence = isRecord(next.presence) ? next.presence : {};
    const accessSets = isRecord(next.access) ? next.access : {};
    for (const [id, grant] of Object.entries(participants)) {
      if (!isRecord(grant)) continue;
      const actors = isRecord(next.actors) ? next.actors : (next.actors = {});
      const actor: LooseRecord = isRecord(actors[id]) ? { ...actors[id] } : {};
      if (actor.policy === undefined && !Object.hasOwn(presence, id)) actor.policy = "agent";
      if (grant.entity !== undefined) actor.entity = String(grant.entity);
      const accessEntry = typeof actor.access === "string" ? accessSets[actor.access] : undefined;
      const fromSet = isRecord(accessEntry) ? accessEntry : undefined;
      for (const kind of ["senses", "affordances"] as const) {
        const inherited = new Set(uniqueStrings(fromSet?.[kind]));
        const inline = uniqueStrings(actor[kind], grant[kind]).filter((ref) => !inherited.has(ref));
        if (inline.length > 0) actor[kind] = inline;
        else delete actor[kind];
      }
      actors[id] = actor;
    }
  }
  const ordered: LooseRecord = { simfile_version: CURRENT_SIMFILE_VERSION };
  for (const [key, value] of Object.entries(next)) {
    if (key === "simfile_version") continue;
    if ((key === "actors" || key === "cohorts") && next.access !== undefined && !Object.hasOwn(ordered, "access")) {
      ordered.access = next.access;
    }
    if (key === "access" && Object.hasOwn(ordered, "access")) continue;
    ordered[key] = value;
  }
  return ordered;
}

/** Upgrades a parsed 0.1 Simfile (or any world still holding `grants`) to Simfile 0.2. */
export function upgradeSimfileWorld(world: SimWorld): SimWorld {
  if (!isRecord(world)) return world;
  if (world.simfile_version === "0.1" && world.data !== undefined) {
    throw Error('data is a 0.2 key; this file declares simfile_version "0.1" (run simfile migrate).');
  }
  if (world.simfile_version !== "0.1" && !hasLegacyGrants(world)) return world;
  return lowerRecord(world) as SimWorld;
}

const keyOf = (pair: Pair): string => String(isScalar(pair.key) ? pair.key.value : pair.key);
const mapAt = (doc: Document, map: YAMLMap, key: string): YAMLMap | undefined => {
  const pair = map.items.find((entry) => keyOf(entry) === key);
  const resolved = isAlias(pair?.value) ? pair.value.resolve(doc) : pair?.value;
  return isMap(resolved) ? resolved : undefined;
};

function anchoredAccessSets(doc: Document, raw: LooseRecord): {
  sharedAccess: Record<string, SimAccessSet>;
  holderSets: Map<string, string>;
} {
  const sharedAccess: Record<string, SimAccessSet> = {};
  const holderSets = new Map<string, string>();
  if (!isMap(doc.contents)) return { sharedAccess, holderSets };
  const aliasUses = new Map<string, number>();
  visit(doc, { Alias: (_, alias) => { aliasUses.set(alias.source, (aliasUses.get(alias.source) ?? 0) + 1); } });
  const holdersByAnchor = new Map<string, { key: string; grants: LooseRecord }[]>();
  for (const section of ["actors", "cohorts"] as const) {
    const entries = mapAt(doc, doc.contents, section);
    const sectionRaw = isRecord(raw[section]) ? raw[section] : {};
    for (const pair of entries?.items ?? []) {
      if (isAlias(pair.value) || !isMap(pair.value)) continue;
      const id = keyOf(pair);
      const grantsPair = pair.value.items.find((entry) => keyOf(entry) === "grants");
      if (!grantsPair) continue;
      const valueNode = grantsPair.value;
      const anchor = isAlias(valueNode)
        ? valueNode.source
        : valueNode && typeof valueNode === "object" && "anchor" in valueNode && typeof valueNode.anchor === "string"
          ? valueNode.anchor
          : undefined;
      const holderRaw = sectionRaw[id];
      const grantsRaw = isRecord(holderRaw) && isRecord(holderRaw.grants) ? holderRaw.grants : undefined;
      if (!anchor || !grantsRaw) continue;
      const list = holdersByAnchor.get(anchor) ?? [];
      list.push({ key: section + ":" + id, grants: grantsRaw });
      holdersByAnchor.set(anchor, list);
    }
  }
  for (const [anchor, holders] of holdersByAnchor) {
    const first = holders[0];
    if (!first || holders.length < 2 || (aliasUses.get(anchor) ?? 0) !== holders.length - 1 || !SIMFILE_IDENTIFIER.test(anchor)) continue;
    const senses = uniqueStrings(first.grants.senses);
    const affordances = uniqueStrings(first.grants.affordances);
    sharedAccess[anchor] = {
      ...(senses.length > 0 ? { senses } : {}),
      ...(affordances.length > 0 ? { affordances } : {}),
    };
    for (const holder of holders) holderSets.set(holder.key, anchor);
  }
  return { sharedAccess, holderSets };
}

/** Upgrades a Simfile YAML or JSON text to 0.2, keeping 0.2 files and comment-only 0.1 upgrades intact. */
export function upgradeSimfileSource(source: string): string {
  const doc = parseDocument(source);
  if (doc.errors.length > 0 || !isMap(doc.contents)) return source;
  const raw: unknown = doc.toJS();
  if (!isRecord(raw)) return source;
  if (raw.simfile_version === "0.1" && raw.data !== undefined) {
    throw Error('data is a 0.2 key; this file declares simfile_version "0.1" (run simfile migrate).');
  }
  const legacyGrants = hasLegacyGrants(raw);
  if (raw.simfile_version === CURRENT_SIMFILE_VERSION && !legacyGrants) return source;
  if (raw.simfile_version !== "0.1" && !legacyGrants) return source;
  if (!legacyGrants) {
    const versionNode = doc.get("simfile_version", true);
    if (isScalar(versionNode) && !versionNode.anchor && versionNode.range) {
      const [start, end] = versionNode.range;
      const token = source.slice(start, end);
      const updated = token.replace(/0\.1/u, CURRENT_SIMFILE_VERSION);
      if (updated !== token) return source.slice(0, start) + updated + source.slice(end);
    }
  }
  const { sharedAccess, holderSets } = anchoredAccessSets(doc, raw);
  const lowered = lowerRecord(raw, sharedAccess, holderSets);
  const leading = /^(?:\s*#[^\n]*\n)+/u.exec(source)?.[0] ?? "";
  return leading + stringify(lowered, { lineWidth: 0 });
}
