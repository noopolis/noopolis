// The civic order as Simfile world state and events. Simfile holds numbers, not text, and records one
// generic agent act, `world.act` (variable:set on a variable fed by exactly one agent). So each rule is a global
// variable holding the version in force (0 when not in force), each officer who reports violations has a counter,
// and every agenda item is a browser agent decision that sets one of them at the tick of its clock time. The ledger
// then records the change as a `world.act` event whose act id ends in `civic.<agenda id>`, and the history reads the
// text from the agenda.
import type { Society } from "../project/schema.ts";
import { upgradeSimfileWorld, type SimVariable, type SimWorld } from "../project/simfile.ts";
import { yamlText } from "../project/project-config.ts";
import { parse } from "yaml";
import { civicRuleIds, holders, lawHistory, type LawEvent } from "./civics-rules.ts";
import { lawTick } from "./civics-effects.ts";
import type { LawChange } from "./civics-schema.ts";

const simfileId = /^[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*$/;
const words = (id: string): string => id.replaceAll("-", "_");

export const lawVariable = (ruleId: string): string => "law_" + words(ruleId);
export const reportVariable = (agentId: string): string => "civic_reports_" + words(agentId);
export const civicDecisionId = (changeId: string): string => "civic." + changeId;

// A decision in browser-agents.json: the agent sets one variable at one tick.
export interface CivicDecision {
  id: string;
  agent: string;
  tick: number;
  choices: { weight: number; action: { type: "set"; variable: string; value: number } }[];
}

function writer(id: string, what: string): string {
  if (!simfileId.test(id)) throw Error("Simfile names agents by lowercase ids; rename " + id + " to " + what + ".");
  return id;
}

/** The one agent who writes each rule's variable: the author of its agenda changes, else the senior lawmaker. */
function lawWriters(project: Society): Map<string, string | undefined> {
  const civics = project.civics;
  const writers = new Map<string, string | undefined>();
  if (!civics) return writers;
  const senior = holders(project, "enact")[0]?.id;
  for (const id of civicRuleIds(civics)) {
    const authors = new Set(civics.agenda.flatMap((change) =>
      change.kind !== "report" && (change.kind === "repeal" ? change.ruleId : change.rule.id) === id ? [change.by] : []));
    if (authors.size > 1)
      throw Error("Simfile lets one agent write each law (fed_by), so let one member make every change to rule " + id + ".");
    writers.set(id, [...authors][0] ?? senior);
  }
  return writers;
}

/** The Simfile variables of the civic order: one per rule and one per reporting officer. Empty without civics. */
export function civicVariables(project: Society): Record<string, SimVariable> {
  const civics = project.civics;
  if (!civics) return {};
  const variables: Record<string, SimVariable> = {};
  const opening = new Map(civics.rulebook.rules.map((rule) => [rule.id, rule.version]));
  for (const [id, by] of lawWriters(project))
    variables[lawVariable(id)] = { scope: "global", range: "0..999", initial: opening.get(id) ?? 0,
      ...(by === undefined ? {} : { fed_by: writer(by, "make laws") }) };
  for (const officer of new Set(civics.agenda.flatMap((change) => (change.kind === "report" ? [change.by] : []))))
    variables[reportVariable(officer)] = { scope: "global", range: "0..100000", initial: 0, fed_by: writer(officer, "report violations") };
  return variables;
}

/** Adds the civic variables to a parsed world. Returns whether anything changed; a name already taken is an error. */
export function installCivicVariables(world: SimWorld, project: Society): boolean {
  let changed = false;
  for (const [id, variable] of Object.entries(civicVariables(project))) {
    const known = world.variables?.[id];
    if (known && JSON.stringify(known) === JSON.stringify(variable)) continue;
    if (known) throw Error("The world already has a variable named " + id + "; rename that rule or variable.");
    (world.variables ??= {})[id] = variable;
    changed = true;
  }
  return changed;
}

/** A Simfile's text with the civic variables added; the same text when the project has none. */
export function civicSimfile(source: string, project: Society): string {
  if (!project.civics) return source;
  const world = parse(source) as SimWorld;
  return installCivicVariables(world, project) ? yamlText(upgradeSimfileWorld(world)) : source;
}

/** The browser agent decisions that play the agenda, one per change, in agenda order, each at the first tick of its
 * clock time in a session opening at `startMinute` with ticks of `minutesPerTick`. */
export function civicDecisions(project: Society, clock: { startMinute: number; minutesPerTick: number }): CivicDecision[] {
  const civics = project.civics;
  if (!civics) return [];
  const reports = new Map<string, number>();
  const set = (variable: string, value: number) => [{ weight: 100, action: { type: "set" as const, variable, value } }];
  const decisions = new Map<string, CivicDecision>();
  for (const { change, version } of lawHistory(civics)) {
    const count = (reports.get(change.by) ?? 0) + 1;
    if (change.kind === "report") reports.set(change.by, count);
    const choices = change.kind === "report" ? set(reportVariable(change.by), count) : set(lawVariable(ruleOf(change)), version);
    decisions.set(change.id, { id: civicDecisionId(change.id), agent: change.by, tick: lawTick(change, clock.startMinute, clock.minutesPerTick), choices });
  }
  return civics.agenda.flatMap((change) => {
    const decision = decisions.get(change.id);
    return decision ? [decision] : [];
  });
}

const ruleOf = (change: LawChange): string => (change.kind === "enact" || change.kind === "amend" ? change.rule.id : change.ruleId);

// The parts of a ledger event the history reads.
export interface CivicLedgerEvent { kind: string; payload?: unknown }

const actId = (payload: unknown): string | undefined =>
  typeof payload === "object" && payload !== null && "act_id" in payload && typeof payload.act_id === "string" ? payload.act_id : undefined;

/** The law change a `world.act` ledger event records, or nothing for any other event. */
export function civicEventOf(project: Pick<Society, "civics">, event: CivicLedgerEvent): LawEvent | undefined {
  if (event.kind !== "world.act" || !project.civics) return undefined;
  const match = /(?:^|:)civic\.([a-z][a-z0-9]*(?:-[a-z0-9]+)*)$/u.exec(actId(event.payload) ?? "");
  if (!match) return undefined;
  return lawHistory(project.civics).find(({ change }) => change.id === match[1]);
}

/** The law history a recorded session holds: every civic `world.act` in its JSONL lines, with its tick. */
export function civicRecording(project: Pick<Society, "civics">, jsonl: string): { tick: number; event: LawEvent }[] {
  const found: { tick: number; event: LawEvent }[] = [];
  for (const line of jsonl.split("\n")) {
    if (!line.trim()) continue;
    const parsed: unknown = JSON.parse(line);
    if (typeof parsed !== "object" || parsed === null || !("sample" in parsed) || !("events" in parsed) || !Array.isArray(parsed.events)) continue;
    const sample: unknown = parsed.sample;
    const tick = typeof sample === "object" && sample !== null && "tick" in sample && typeof sample.tick === "number" ? sample.tick : -1;
    for (const raw of parsed.events as unknown[]) {
      if (typeof raw !== "object" || raw === null || !("kind" in raw) || typeof raw.kind !== "string") continue;
      const event = civicEventOf(project, { kind: raw.kind, payload: "payload" in raw ? raw.payload : undefined });
      if (event) found.push({ tick, event });
    }
  }
  return found;
}
