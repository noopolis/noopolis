// Opt-in facts for independent reviewers. Never serialize an agent, memory, prompt, or private goal.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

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
    if ((children.length || members.length > 1) && members.every(Boolean) && new Set(members).size === members.length) households.push({ home: id, members, children });
    const signs = rows(team.bundles).filter(b => b.bundle === "room-with-rules").flatMap(b =>
      obj(b.params) && Array.isArray(b.params.signs) ? b.params.signs.map(clean).filter(Boolean) : []);
    const entry = rows(team.bundles).filter(b => b.bundle === "room-with-rules").flatMap(b =>
      obj(b.params) && Array.isArray(b.params.entryItems) ? b.params.entryItems.map(clean).filter(Boolean) : []);
    if (entry.length) signs.push("By the door at the start: " + entry.join(", ") + ".");
    if (names.length || signs.length) facts.push("Place " + id + (names.length ? " — household " + names.join(", ") : ""), ...signs.map(s => "  • " + s));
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
  startMinute: number; beatTicks: number; historyWakes?: number; simLatencyMs: number; councilMode: string; mindConfig: object;
}) {
  return {
    version: 1, sceneSha256: fingerprint(project), settingsSha256: fingerprint(settings),
    backgroundSha256: fingerprint(sceneSetting(project, project.id)),
  };
}

export function matchedKey(manifest: Record<string, unknown>): string {
  const c = manifest.comparison, model = manifest.model;
  const digest = (v: unknown) => typeof v === "string" && /^[a-f0-9]{64}$/u.test(v);
  if (!obj(c) || c.version !== 1 || !digest(c.sceneSha256) || !digest(c.settingsSha256) || !digest(c.backgroundSha256)
    || !Array.isArray(manifest.files) || !obj(model) || !clean(model.model) || !clean(model.source) || typeof manifest.seed !== "string") {
    throw Error("Matched review needs recorded scene and settings fingerprints, seed and model. A legacy run cannot verify this comparison.");
  }
  return JSON.stringify([c.sceneSha256, c.settingsSha256, c.backgroundSha256, manifest.seed, model.source, model.model]);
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
