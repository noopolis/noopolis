// The voice sheets of a scene, for whoever writes them.
//   node --conditions=noopolis-source voice-sheet.ts card  <scene folder> [person] [--lives lives.json]
//       what the writer of one sheet may see: one card and the checked life record of that person
//   node --conditions=noopolis-source voice-sheet.ts check <scene folder> <sheets.json> [--lives lives.json] [--claims claims.json] [--write voices.json] [--counts]
//       every line against the gates. A bad line is left out and named. A line with a word that neither the card nor everyday speech holds
//       is kept and marked. --claims takes out the lines that a reader named by number. --write saves what holds, to stand beside the scene.
//   node --conditions=noopolis-source voice-sheet.ts lines <scene folder> <sheets.json> [person] [--lives lives.json]
//       for the reader of claims: each card with the numbered lines that passed the gates
//   node --conditions=noopolis-source voice-sheet.ts add <scene folder> <sheets.json> <more.json> --write <sheets with the new moves.json>
//       adds the moves of a later round ({ person, moves } for each person) to the sheets as they were written. Check the result after.
// check ends with 1 when a line was left out. --counts prints no text.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { openDesign } from "@noopolis/builder/export";
import { addMoves, checkVoice, headlessSocietyInput, sheetLines, type VoiceCard } from "@noopolis/builder/society";
import { readContained } from "@noopolis/model/folder";
import { voicesIn } from "../server/saved-voices.ts";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { counts: { type: "boolean", default: false }, write: { type: "string" }, lives: { type: "string" }, claims: { type: "string" } } });
const [order, folder, rest, who] = positionals;
if (!folder || !["card", "check", "lines", "add"].includes(order ?? "") || order !== "card" && !rest) throw Error("Use: voice-sheet.ts card <scene folder> [person] | check <scene folder> <sheets.json> | lines <scene folder> <sheets.json> [person] | add <scene folder> <sheets.json> <more.json> --write <file>");
const bytes = await readContained(resolve(folder), "noopolis.json", 20 * 1024 * 1024);
if (!bytes) throw Error("Missing noopolis.json in " + folder);
const input = headlessSocietyInput(await openDesign(new File([bytes.toString("utf8")], "noopolis.json"))), names = new Map(input.residents.map(r => [r.id, r.name]));
const row = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const rows = (file: string | undefined, key: string) => { const data: unknown = file ? JSON.parse(readFileSync(resolve(file), "utf8")) : []; return (row(data) && Array.isArray(data[key]) ? data[key] as unknown[] : Array.isArray(data) ? data as unknown[] : [data]).filter(row); };
const lives = new Map(rows(values.lives, "lives").map(l => [String(l.person), l]));
// What a reader of claims named: { person, lines: [{ n, why }] } for each person.
const claims = new Map(rows(values.claims, "claims").map(c => [String(c.person), new Map((Array.isArray(c.lines) ? c.lines as unknown[] : []).filter(row).map(l => [Number(l.n), String(l.why ?? "")]))]));

const people = new Map(input.agents.map(a => {
  const tied = new Set(a.ties?.map(t => t.other));
  const card = { person: a.id, name: a.name, age: a.age, role: a.role, goal: a.goal, story: a.story, memories: input.seeds[a.id], traits: a.traits,
    ties: a.ties?.map(t => ({ id: t.other, name: names.get(t.other), tie: (t.inward ? names.get(t.other) + ": " : "I: ") + t.type, note: t.note })),
    knows: a.knows?.filter(id => !tied.has(id)).map(id => ({ id, name: names.get(id) })) };
  const life = lives.get(a.id), secrets = ["aims", "worries", "mind"].flatMap(part => (Array.isArray(life?.[part]) ? life[part] as unknown[] : []).filter(row).filter(e => e.secret === true).map(e => String(e.quote)));
  const texts = [card.name, card.role, card.goal, card.story, card.memories, ...card.traits ?? [], ...card.ties?.flatMap(t => [t.name, t.tie, t.note]) ?? [], ...card.knows?.map(k => k.name) ?? []].filter((t): t is string => !!t);
  const check: VoiceCard = { texts, ids: [...tied, ...a.knows ?? []], secrets };
  return [a.id, { card, life, check }];
}));

if (order === "add") {
  if (!who || !values.write) throw Error("Use: voice-sheet.ts add <scene folder> <sheets.json> <more.json> --write <file>");
  const more = new Map(voicesIn(readFileSync(resolve(who), "utf8")).map(m => [String(m.person), m]));
  const sheets = voicesIn(readFileSync(resolve(rest!), "utf8")), strangers = [...more.keys()].filter(id => !sheets.some(s => s.person === id));
  if (strangers.length) throw Error("New moves for somebody without a sheet: " + strangers.join(", "));
  writeFileSync(resolve(values.write), JSON.stringify({ form: "voice-1", voices: sheets.map(s => more.has(String(s.person)) ? addMoves(s, more.get(String(s.person))!) : s) }, null, 1) + "\n");
  console.log(JSON.stringify({ sheets: sheets.length, extended: sheets.filter(s => more.has(String(s.person))).length }));
} else if (order === "card") {
  const wanted = [...people.values()].filter(p => !rest || p.card.person === rest).map(p => ({ card: p.card, record: p.life ?? null }));
  if (!wanted.length) throw Error("Nobody here has the id " + rest);
  console.log(JSON.stringify(rest ? wanted[0] : wanted, null, 1));
} else {
  const good: unknown[] = [], reasons: Record<string, number> = {}, numbered: unknown[] = [];
  let kept = 0, left = 0, marks = 0;
  const say = (kind: string, f: { person: string; where: string; line: string; why: string }) => { if (!values.counts && order === "check") console.log(`${kind} ${f.person} ${f.where}: ${f.why}${f.line ? " | " + f.line : ""}`); };
  for (const raw of voicesIn(readFileSync(resolve(rest!), "utf8"))) {
    const person = people.get(String(raw.person));
    const found = person ? checkVoice(raw, person.check) : { left: [{ person: String(raw.person), where: "sheet", line: "", why: "nobody in the scene has this id" }], marked: [] };
    const named = claims.get(String(raw.person));
    if (found.sheet) {
      const lines = sheetLines(found.sheet, named && new Set(named.keys()));
      for (const l of lines) if (named?.has(l.n)) found.left.push({ person: found.sheet.person, where: l.where, line: l.line, why: "a reader found a fact that the card does not hold: " + named.get(l.n) });
      good.push(found.sheet);
      kept += lines.length - (named ? lines.filter(l => named.has(l.n)).length : 0);
      if (!who || who === found.sheet.person) numbered.push({ card: person?.card, lines: lines.map(l => l.n + ". " + l.line) });
    }
    const gone = new Set(found.left.map(f => f.line));
    for (const f of found.left) { left++; reasons[f.why.split(":")[0]!] = (reasons[f.why.split(":")[0]!] ?? 0) + 1; say("left", f); }
    for (const f of found.marked.filter(m => !gone.has(m.line))) { marks++; say("mark", f); }
  }
  if (order === "lines") console.log(JSON.stringify(who ? numbered[0] : numbered, null, 1));
  else console.log(JSON.stringify({ sheets: good.length, missing: people.size - good.length, kept, left, marked: marks, reasons }));
  if (order === "check" && values.write) writeFileSync(resolve(values.write), JSON.stringify({ form: "voice-1", voices: good }, null, 1) + "\n");
  if (order === "check" && left) process.exitCode = 1;
}
