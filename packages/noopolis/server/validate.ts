// `noopolis validate <folder>`: reads a project folder's effective design without writing anything and reports every
// independent problem in source order, each with its file, JSON Pointer, line, column, code, message and fix.
import { createRequire } from "node:module";
import { promises as fs } from "node:fs";
import {
  designInputSchema, dynamicsIssues, sceneDynamicsSchema, expandSociety, knownLayout, layoutRegistry, readSociety, societyInputSchema, personInputSchema, teamInputSchema,
  type AppliedDefault, type Society,
} from "@noopolis/model";
import { readContained, sha256 } from "@noopolis/model/folder";
import { locate, syntaxPosition, type Position } from "./json-locate.ts";

export interface Issue { file: string; pointer: string; line: number; column: number; code: string; severity: "error" | "warning"; message: string; fix: string }
export interface Validation { valid: boolean; file: string; revision: string; defaults: AppliedDefault[]; issues: Issue[]; society?: Society }

type Loose = Record<string, unknown>;
const record = (value: unknown): value is Loose => !!value && typeof value === "object" && !Array.isArray(value);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const pointerOf = (parts: readonly PropertyKey[]): string => parts.map((p) => "/" + String(p).replace(/~/g, "~0").replace(/\//g, "~1")).join("");

/** How many single-character edits turn one string into the other. */
export function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min((row[j] ?? 0) + 1, (next[j - 1] ?? 0) + 1, (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length] ?? 0;
}
/** The known value nearest a misspelt one, when it is close enough to be the likely meaning. */
export function nearest(value: string, known: readonly string[]): string | undefined {
  let best: string | undefined, score = Infinity;
  for (const option of known) {
    const d = distance(value, option);
    if (d < score) [best, score] = [option, d];
  }
  return best !== undefined && score <= Math.max(2, Math.floor(value.length / 4)) ? best : undefined;
}
const use = (value: string | undefined, fallback: string): string => (value ? `Use "${value}".` : fallback);

interface Context { file: string; positions: Map<string, Position>; issues: Issue[] }
function report(c: Context, pointer: string, code: string, message: string, fix: string, severity: Issue["severity"] = "error"): void {
  // A missing value is reported where its parent starts.
  let at = pointer;
  while (!c.positions.has(at) && at) at = at.slice(0, at.lastIndexOf("/"));
  const { line, column } = c.positions.get(at) ?? { line: 1, column: 1 };
  c.issues.push({ file: c.file, pointer, line, column, code, severity, message, fix });
}

function schemaIssues(c: Context, doc: unknown, base: string): void {
  // A design document's issue paths start at its root; a bare revision society has no "/society" prefix.
  const parsed = (base ? designInputSchema : societyInputSchema).safeParse(doc);
  if (parsed.success) return;
  for (const issue of parsed.error.issues) {
    const at = pointerOf(issue.path);
    if (issue.code === "unrecognized_keys") {
      for (const key of issue.keys) report(c, at + pointerOf([key]), "unknown_field", `"${key}" is not part of a design document.`, use(nearest(key, ["format", "society"]), "Remove it."));
    } else if (issue.code === "invalid_value" && "values" in issue) {
      const allowed = issue.values.map(String);
      const given = issue.path.reduce<unknown>((v, k) => (record(v) || Array.isArray(v) ? (v as Loose)[String(k)] : undefined), doc);
      report(c, at, "invalid_value", `${JSON.stringify(given)} is not allowed here.`, use(nearest(String(given), allowed), `Use one of ${allowed.map((v) => `"${v}"`).join(", ")}.`));
    } else report(c, at, "schema_" + issue.code, issue.message, "Fix the value to match the schema.");
  }
}

// Fields an author probably meant: an unknown key one or two letters from a known one.
function typoIssues(c: Context, society: Loose, base: string): void {
  const check = (node: unknown, at: string, known: string[]): void => {
    if (!record(node)) return;
    for (const key of Object.keys(node)) {
      if (known.includes(key)) continue;
      const meant = nearest(key, known);
      if (meant) report(c, at + "/" + key, "likely_typo", `"${key}" is not a known field.`, use(meant, "Remove it."), "warning");
    }
  };
  check(society, base, Object.keys(societyInputSchema.shape));
  list(society.teams).forEach((t, i) => check(t, `${base}/teams/${i}`, Object.keys(teamInputSchema.shape)));
  list(society.people).forEach((p, i) => check(p, `${base}/people/${i}`, Object.keys(personInputSchema.shape)));
}

function referenceIssues(c: Context, society: Loose, base: string, cities: (layout: string) => Loose | undefined): void {
  const teams = list(society.teams).filter(record), people = list(society.people).filter(record);
  const teamIds = teams.map((t) => String(t.id)), personIds = people.map((p) => String(p.id));
  if (society.dynamics !== undefined) {
    const parsed = sceneDynamicsSchema.safeParse(society.dynamics);
    const places = [...teamIds, ...list(society.outdoorPlaces).filter(record).map(p => String(p.id))];
    if (parsed.success) for (const i of dynamicsIssues(parsed.data, record(society.liveSession) ? society.liveSession : {},
      places, [String(society.id), ...places, ...personIds]))
      report(c, base + i.path, i.code, i.message, i.choices && i.value ? use(nearest(i.value, i.choices), i.fix) : i.fix);
  }
  const seen = new Map<string, string>();
  const entities: [unknown, string][] = [[society.id, base], ...teams.map((t, i): [unknown, string] => [t.id, `${base}/teams/${i}`]),
    ...people.map((p, i): [unknown, string] => [p.id, `${base}/people/${i}`])];
  for (const [id, at] of entities) {
    if (typeof id !== "string") continue;
    const first = seen.get(id);
    if (first) report(c, at + "/id", "duplicate_id", `"${id}" is already the id at ${first}.`, "Give each project, group and person its own id.");
    else seen.set(id, at);
  }
  const team = (id: unknown, at: string): void => {
    if (typeof id === "string" && !teamIds.includes(id))
      report(c, at, "unknown_team", `"${id}" is missing.`, use(nearest(id, teamIds), "Name a group of this design."));
  };
  const person = (id: unknown, at: string): void => {
    if (typeof id === "string" && !personIds.includes(id))
      report(c, at, "unknown_person", `"${id}" is missing.`, use(nearest(id, personIds), "Name a person of this design."));
  };
  teams.forEach((t, i) => {
    const at = `${base}/teams/${i}`;
    if (t.parentId !== null) team(t.parentId, at + "/parentId");
    if (t.leadId !== null) person(t.leadId, at + "/leadId");
    const chain = new Set([t.id]);
    for (let p = t.parentId; typeof p === "string"; p = teams.find((x) => x.id === p)?.parentId) {
      if (chain.has(p)) {
        report(c, at + "/parentId", "parent_cycle", `"${String(t.id)}" is inside itself through "${p}".`, "Break the cycle: give one group parentId null.");
        break;
      }
      chain.add(p);
    }
  });
  const homes = teams.filter((t) => t.groupType === "Household");
  people.forEach((p, i) => {
    const at = `${base}/people/${i}`;
    if (p.teamIds === undefined && homes.length !== 1)
      report(c, at, "missing_team_ids", `"${String(p.id)}" belongs to no group.`, `Add "teamIds": ${homes.length ? "one of " + homes.map((h) => `"${String(h.id)}"`).join(", ") : "a household id"}.`);
    list(p.teamIds).forEach((id, j) => team(id, `${at}/teamIds/${j}`));
    if (p.home !== undefined) team(p.home, at + "/home");
    if (p.work !== undefined && p.work !== null) team(p.work, at + "/work");
  });
  list(society.relations).filter(record).forEach((r, i) => { person(r.from, `${base}/relations/${i}/from`); person(r.to, `${base}/relations/${i}/to`); });
  if (record(society.worldFocus)) {
    const place = society.worldFocus.place;
    if (typeof place === "string" && place !== society.id) team(place, base + "/worldFocus/place");
    list(society.worldFocus.people).forEach((id, j) => person(id, `${base}/worldFocus/people/${j}`));
  }
  const layout = society.worldLayout;
  if (typeof layout === "string" && !knownLayout(layout))
    report(c, base + "/worldLayout", "unknown_layout", `"${layout}" is not a known layout.`, use(nearest(layout, layoutRegistry.all.map((l) => l.id)), "Name a registry layout."));
  const anchors = typeof layout === "string" ? cities(layout)?.anchors : undefined;
  if (record(anchors)) homes.forEach((h) => {
    const i = teams.indexOf(h);
    if (typeof h.id === "string" && !Object.hasOwn(anchors, h.id) && h.mapBuilding === undefined)
      report(c, `${base}/teams/${i}/id`, "no_city_anchor", `"${h.id}" has no address on the ${layout} map; it takes a free building.`,
        use(nearest(h.id, Object.keys(anchors)), "Use an anchored id or set mapBuilding."), "warning");
  });
  eventIssues(c, society, teams, base);
}

const minuteOf = (time: unknown): number | undefined => {
  const m = typeof time === "string" ? /^(\d\d):(\d\d)$/u.exec(time) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
};
// A household moment the session never reaches is a scene that cannot show it.
function eventIssues(c: Context, society: Loose, teams: Loose[], base: string): void {
  const session = record(society.liveSession) ? society.liveSession : {};
  const start = typeof session.startMinute === "number" ? session.startMinute : undefined;
  const span = typeof session.ticks === "number" && typeof session.simSecondsPerTick === "number" ? session.ticks * session.simSecondsPerTick / 60 : undefined;
  teams.forEach((t, i) => {
    const moments = record(t.homeDay) ? list(t.homeDay.moments) : [];
    moments.filter(record).forEach((m, j) => {
      const at = minuteOf(m.at), minutes = typeof m.minutes === "number" ? m.minutes : 0;
      if (at === undefined || start === undefined || span === undefined) return;
      const day = (n: number): number => ((n % 1440) + 1440) % 1440;
      const from = day(at - start);
      if (from >= span && day(at + minutes - start) >= span && from + minutes < 1440)
        report(c, `${base}/teams/${i}/homeDay/moments/${j}/at`, "event_outside_session",
          `The moment at ${String(m.at)} falls outside the session (${String(Math.floor(start / 60)).padStart(2, "0")}:${String(start % 60).padStart(2, "0")} for ${span} minutes).`,
          "Move liveSession.startMinute before the moment or raise liveSession.ticks.");
    });
  });
}

/** The registry city a layout draws on, read from @noopolis/registry when it has one. */
async function cityOf(layout: string): Promise<Loose | undefined> {
  try {
    const file = createRequire(import.meta.url).resolve(`@noopolis/registry/cities/${layout}/city.json`);
    return JSON.parse(await fs.readFile(file, "utf8")) as Loose;
  } catch { return undefined; }
}

/** Which file holds a folder's effective design: its saved revision when it has one, else noopolis.json. */
async function designFile(root: string): Promise<{ rel: string; base: string }> {
  const marker = await readContained(root, ".noopolis/current.json");
  if (!marker) return { rel: "noopolis.json", base: "/society" };
  const revision = (JSON.parse(marker.toString("utf8")) as { revision?: unknown }).revision;
  if (typeof revision !== "string" || !/^[a-f0-9]{64}$/u.test(revision)) throw new Error("This folder has an unrecognised Noopolis revision.");
  return { rel: `.noopolis/revisions/${revision}/society.json`, base: "" };
}

/** Validates a folder's design. `exportCheck` compiles the export in memory and throws on failure. */
export async function validateFolder(root: string, exportCheck?: (society: Society) => Promise<void>): Promise<Validation> {
  const { rel, base } = await designFile(root);
  const bytes = await readContained(root, rel, 5_000_000);
  if (!bytes) throw new Error(`No design in ${root}: write ${rel}.`);
  const text = bytes.toString("utf8"), c: Context = { file: rel, positions: new Map(), issues: [] };
  const result = (society?: Society, defaults: AppliedDefault[] = []): Validation => {
    const issues = c.issues.sort((a, b) => a.line - b.line || a.column - b.column);
    return { valid: !issues.some((i) => i.severity === "error"), file: rel, revision: sha256(text), defaults, issues, ...(society ? { society } : {}) };
  };
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch (error) {
    const { line, column } = syntaxPosition(text, error);
    c.issues.push({ file: rel, pointer: "", line, column, code: "invalid_json", severity: "error",
      message: error instanceof Error ? error.message : "Invalid JSON.", fix: "Fix the JSON syntax." });
    return result();
  }
  c.positions = locate(text);
  schemaIssues(c, doc, base);
  const society = base ? (record(doc) ? doc.society : undefined) : doc;
  if (!record(society)) return result();
  typoIssues(c, society, base);
  const city = typeof society.worldLayout === "string" ? await cityOf(society.worldLayout) : undefined;
  referenceIssues(c, society, base, () => city);
  if (c.issues.some((i) => i.severity === "error")) return result();
  const { applied } = expandSociety(society);
  let full: Society;
  try {
    full = readSociety(society);
  } catch (error) {
    report(c, base, "invalid_design", error instanceof Error ? error.message : String(error), "Check the fields the design rules name.");
    return result(undefined, applied);
  }
  try {
    await exportCheck?.(full);
  } catch (error) {
    report(c, base, "export_failed", error instanceof Error ? error.message : String(error), "Fix the design so it compiles.");
  }
  return result(full, applied.map((d) => ({ ...d, pointer: base ? d.pointer : d.pointer.replace(/^\/society/u, "") })));
}

/** One issue as a line of text: `noopolis.json:12:5 /society/people/0/teamIds/0  unknown_team  "x" is missing. Use "y".` */
export const issueLine = (i: Issue): string => `${i.file}:${i.line}:${i.column} ${i.pointer}  ${i.code}  ${i.message} ${i.fix}`;
