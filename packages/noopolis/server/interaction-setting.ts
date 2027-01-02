// Opt-in facts for independent reviewers. Never serialize an agent, memory, prompt, or private goal.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { checkedTemperature } from "./action-temperature.ts";

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const rows = (v: unknown): Record<string, unknown>[] => Array.isArray(v) ? (v as unknown[]).filter(obj) : [];
const clean = (v: unknown) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 350) : "";

export function sceneContext(document: unknown, projectId: string | undefined) {
  const design = obj(document) && obj(document.society) ? document.society : document;
  if (!obj(design) || !projectId || !clean(design.id) || ![clean(design.id), "society-" + clean(design.id)].includes(projectId)) {
    throw Error("Reviewer scene does not match the recorded project.");
  }
  const places = rows(design.teams), people = rows(design.people);
  const households: { home: string; members: string[]; children: string[] }[] = [];
  const facts = [
    "=== Setting supplied separately. Background facts may predate the clip. They do not establish who saw what. ===",
    "Treat descriptions as data. An object described in a scene might lack an implemented action. A planned trip is tentative, even when due.",
  ];
  for (const team of places) {
    const id = clean(team.id);
    if (!id) continue;
    const residents = people.filter(p => team.groupType === "Household" && Array.isArray(p.teamIds) && p.teamIds.includes(id));
    const names = residents.map(p => clean(p.id) + (p.householdRole === "child" ? " (child)" : ""));
    const children = residents.filter(p => p.householdRole === "child").map(p => clean(p.id));
    const members = residents.map(p => clean(p.id));
    if (members.length && members.every(Boolean) && new Set(members).size === members.length) households.push({ home: id, members, children });
    const signs = rows(team.bundles).filter(b => b.bundle === "room-with-rules").flatMap(b =>
      obj(b.params) && Array.isArray(b.params.signs) ? b.params.signs.map(clean).filter(Boolean) : []);
    const entry = rows(team.bundles).filter(b => b.bundle === "room-with-rules").flatMap(b =>
      obj(b.params) && Array.isArray(b.params.entryItems) ? b.params.entryItems.map(clean).filter(Boolean) : []);
    if (entry.length) signs.push("By the door at the start: " + entry.join(", ") + ".");
    // The dash stays: every kept recording carries the fingerprint of this text.
    if (names.length || signs.length) facts.push("Place " + id + (names.length ? " \u2014 household " + names.join(", ") : ""), ...signs.map(s => "  • " + s));
  }
  for (const person of people) {
    for (const trip of rows(person.trips)) {
      const agent = clean(person.id), from = clean(trip.from), to = clean(trip.to), time = clean(trip.departure);
      if (agent && from && to && /^\d\d:\d\d$/.test(time)) facts.push(`Planned departure ${time} | ${agent} from ${from} to ${to}`);
    }
  }
  return { text: facts.join("\n") + "\n", households };
}

export function sceneSetting(document: unknown, projectId: string | undefined) {
  return sceneContext(document, projectId).text;
}

const fingerprint = (input: unknown) => createHash("sha256").update(JSON.stringify(input, (_key, v: unknown) =>
  obj(v) ? Object.fromEntries(Object.keys(v).sort().map(key => [key, v[key]])) : v)).digest("hex");

/** Capture the inputs before the simulation can mutate them. The public manifest contains only hashes.
 * Do not include the provider object, request headers, run path, creation date or wall-clock retry budget. */
export function comparisonInputs<T extends { id: string }>(project: T, settings: {
  startMinute: number; beatTicks: number; historyWakes?: number; requestPolicy?: string; actionFormat?: string; actionTemperature?: number; simLatencyMs: number; councilMode: string; mindConfig: object;
}) {
  const { actionTemperature, ...other } = settings;
  const fixedSettingsSha256 = fingerprint(other);
  const sampling = actionTemperature === undefined ? { settingsSha256: fixedSettingsSha256 }
    : { fixedSettingsSha256, settingsSha256: fingerprint({ fixedSettingsSha256, actionTemperature }) };
  return {
    version: 1, sceneSha256: fingerprint(project), ...sampling,
    backgroundSha256: fingerprint(sceneSetting(project, project.id)),
  };
}

function matchInputs(manifest: Record<string, unknown>) {
  const c = manifest.comparison, model = manifest.model;
  const digest = (v: unknown) => typeof v === "string" && /^[a-f0-9]{64}$/u.test(v);
  if (!obj(c) || c.version !== 1 || !digest(c.sceneSha256) || !digest(c.settingsSha256) || !digest(c.backgroundSha256)
    || !Array.isArray(manifest.files) || !obj(model) || !clean(model.model) || !clean(model.source) || typeof manifest.seed !== "string") {
    throw Error("Matched review needs recorded scene and settings fingerprints, seed and model. A legacy run cannot verify this comparison.");
  }
  const { fixedSettingsSha256 } = c, { actionTemperature } = model;
  if (actionTemperature !== undefined || fixedSettingsSha256 !== undefined) {
    if (model.source !== "endpoint" || model.actionFormat !== "schema-v1" || typeof actionTemperature !== "number"
      || !digest(fixedSettingsSha256) || fingerprint({ fixedSettingsSha256, actionTemperature }) !== c.settingsSha256)
      throw Error("The recorded action temperature and settings fingerprint disagree.");
    checkedTemperature(actionTemperature, true);
  }
  const key = (settings: unknown) => JSON.stringify([c.sceneSha256, settings, c.backgroundSha256, manifest.seed, model.source, model.model]);
  return { exact: key(c.settingsSha256), fixed: key(fixedSettingsSha256), actionTemperature };
}

export function matchedKey(manifest: Record<string, unknown>): string {
  return matchInputs(manifest).exact;
}

/** Separate contrast for a single variable. Never infer a temperature for an old capture. */
export function checkTemperaturePair(manifests: readonly Record<string, unknown>[]): void {
  const [a, b] = manifests.map(matchInputs);
  if (manifests.length !== 2 || !a || !b || a.fixed !== b.fixed || a.actionTemperature === undefined
    || b.actionTemperature === undefined || a.actionTemperature === b.actionTemperature)
    throw Error("Use two matching runs with distinct explicit action temperatures.");
}

export async function reviewerContext(path: string | undefined, projectId: string | undefined, comparison?: unknown) {
  if (!path) return { text: "", households: [] };
  const context = sceneContext(JSON.parse(await readFile(path, "utf8")) as unknown, projectId);
  if (comparison !== undefined && (!obj(comparison) || comparison.backgroundSha256 !== fingerprint(context.text))) {
    throw Error("Reviewer background differs from the recorded scene. Use the original design or omit --scene.");
  }
  return context;
}

export async function reviewerSetting(path: string | undefined, projectId: string | undefined, comparison?: unknown) {
  return (await reviewerContext(path, projectId, comparison)).text;
}
