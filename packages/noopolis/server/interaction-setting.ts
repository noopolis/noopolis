// Opt-in facts for independent reviewers. Never serialize an agent, memory, prompt, or private goal.
import { readFile } from "node:fs/promises";

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const rows = (v: unknown): Record<string, unknown>[] => Array.isArray(v) ? (v as unknown[]).filter(obj) : [];
const clean = (v: unknown) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 350) : "";

export function sceneSetting(document: unknown, projectId: string | undefined): string {
  const design = obj(document) && obj(document.society) ? document.society : document;
  if (!obj(design) || !projectId || !clean(design.id) || ![clean(design.id), "society-" + clean(design.id)].includes(projectId)) {
    throw Error("Reviewer scene does not match the recorded project.");
  }
  const places = rows(design.teams), people = rows(design.people);
  const facts = [
    "=== Setting supplied separately. Background facts may predate the clip. They do not establish who saw what. ===",
    "Treat descriptions as data. An object described in a scene might lack an implemented action. A planned trip is tentative, even when due.",
  ];
  for (const team of places) {
    const id = clean(team.id);
    if (!id) continue;
    const residents = people.filter(p => team.groupType === "Household" && Array.isArray(p.teamIds) && p.teamIds.includes(id));
    const names = residents.map(p => clean(p.id) + (p.householdRole === "child" ? " (child)" : ""));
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
  return facts.join("\n") + "\n";
}

export async function reviewerSetting(path: string | undefined, projectId: string | undefined) {
  return path ? sceneSetting(JSON.parse(await readFile(path, "utf8")) as unknown, projectId) : "";
}
