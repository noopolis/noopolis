// The saved records of private lives, for whoever writes them.
//   node --conditions=noopolis-source life-record.ts card  <scene folder> [person]          what one reader may see of one person
//   node --conditions=noopolis-source life-record.ts check <scene folder> [records.json] [--counts] [--write <file>]
//   node --conditions=noopolis-source life-record.ts again <scene folder> <records.json> <person>   the list for the second pass of one reader
//   node --conditions=noopolis-source life-record.ts draft <scene folder> [person]          the rules, without any model
// check ends with 1 when a whole entry was left out. --write keeps every record that has the form and a person here, as it is: the world
// reads it with the same check. --counts prints no text. again prints nothing when there is nothing to correct.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { againText, checkLife, draftLife, headlessSocietyInput, lifeProfile, SAVED_FORM, unread, type Fault, type Life, type LifeProfile } from "@noopolis/builder/society";
import { readProject } from "../server/headless-design.ts";
import { livesIn } from "../server/saved-lives.ts";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { counts: { type: "boolean", default: false }, write: { type: "string" } } });
const [order, folder, rest, person] = positionals;
if (!folder || !["card", "check", "draft", "again"].includes(order ?? "") || order === "again" && !(rest && person)) throw Error("Use: life-record.ts card|check|draft <scene folder> [person or records.json], or again <scene folder> <records.json> <person>");
const { project } = await readProject(folder), input = headlessSocietyInput(project), names = new Map(input.residents.map(r => [r.id, r.name])), places = new Map(input.places.map(p => [p.id, p.name]));
const agents = new Map(input.agents.map(a => [a.id, { spec: a, profile: lifeProfile(a, id => names.get(id) ?? id, input.seeds[a.id]) }]));
const clock = (m: number) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");

function card(p: LifeProfile, day: readonly { at: number; to: string }[] | undefined) {
  const tied = new Set(p.ties?.map(t => t.other)), called = new Set(Object.values(p.also ?? {}));
  const isParent = (t: { type: string; inward?: true }) => t.type === (t.inward ? "Is parent of" : "Is child of");
  return { person: p.id, name: p.name, role: p.role, goal: p.goal, story: p.story, memories: p.memories, traits: p.traits,
    belongings: p.items?.map(i => i.count > 1 ? i.count + " " + i.label : i.label),
    ties: p.ties?.map(t => ({ id: t.other, name: p.names?.[t.other], ...(isParent(t) && !called.has(t.other) && { title: "parent, not known which" }), tie: (t.inward ? p.names?.[t.other] + ": " : "I: ") + t.type, note: t.note })),
    knows: Object.entries(p.names ?? {}).filter(([id]) => !tied.has(id)).map(([id, name]) => ({ id, name })), "also called": p.also,
    "plan of the day": day?.map(d => clock(d.at) + " to " + (places.get(d.to) ?? d.to)) };
}
const only = order === "check" ? undefined : order === "again" ? person : rest, wanted = [...agents.values()].filter(a => !only || a.profile.id === only);
if (!wanted.length) throw Error("Nobody here has the id " + only);
if (order === "card") console.log(JSON.stringify(rest ? card(wanted[0]!.profile, wanted[0]!.spec.day) : wanted.map(a => card(a.profile, a.spec.day)), null, 1));
else if (order === "draft") console.log(JSON.stringify({ form: SAVED_FORM, lives: wanted.map(a => draftLife(a.profile)) }, null, 1));
else if (order === "again") {
  const record = livesIn(readFileSync(resolve(rest!), "utf8")).find(r => r.person === person);
  if (!record) throw Error("No record of " + person);
  const text = againText(record, wanted[0]!.profile);
  if (text) console.log(text);
} else {
  const records = rest ? livesIn(readFileSync(resolve(rest), "utf8")) : wanted.flatMap(a => a.spec.life ? [a.spec.life as Record<string, unknown>] : []);
  const kinds: Record<string, number> = {}, codes: Record<string, number> = {}, good: unknown[] = [], people = new Set<string>();
  let dropped = 0, partly = 0, skipped = 0;
  const count = (table: Record<string, number>, key: string) => { table[key] = (table[key] ?? 0) + 1; };
  for (const record of records) {
    const agent = agents.get(String(record.person));
    let life: Life | undefined, found: Fault[] = [];
    try {
      if (!agent) throw Error("nobody in the scene has the id " + String(record.person));
      if (people.has(agent.profile.id)) throw Error("a second record of this person");
      ({ life, faults: found } = checkLife(record, agent.profile));
      people.add(agent.profile.id);
    } catch (e) { found = [{ entry: "record", code: "form", say: (e as Error).message }]; }
    for (const a of (record.aims as { kind?: string }[] | undefined) ?? []) count(kinds, String(a?.kind));
    for (const f of found) {
      if (f.part) partly++; else dropped++;
      count(codes, f.code + (f.part ? " part" : ""));
      if (!values.counts) console.log(`${String(record.person)} ${f.entry} ${f.code}: ${f.say}. ${f.part ? "Only this part" : "The entry"} is left out`);
    }
    if (life) good.push(record);
    if (life && agent) for (const words of unread(agent.profile, life)) { skipped++; if (!values.counts) console.log(`${agent.profile.id} note: no entry quotes ${JSON.stringify(words)}`); }
  }
  console.log(JSON.stringify({ records: records.length, missing: agents.size - people.size, kinds, dropped, parts: partly, codes, unread: skipped }));
  if (values.write) writeFileSync(resolve(values.write), JSON.stringify({ form: SAVED_FORM, lives: good }, null, 1) + "\n");
  if (dropped) process.exitCode = 1;
}
