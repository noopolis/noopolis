import { physicalHistory } from "./reply-physical.ts";
import { replyAccess } from "./reply-access.ts";
import { spokenWords, type BehaviorTrace } from "@noopolis/model";

const flat = (s: string) => s.replace(/\s+/gu, " ").trim();
type Spoken = ReturnType<typeof replyAccess>["lines"][number];
const toward = (x: Spoken, y: Spoken) => !x.to || x.to === y.speaker;
const said = (s: Spoken) => flat(s.speaker + (s.to ? " to " + s.to : "") + " “" + s.text + "”");

/** Do not remove trailing words from a sentence or present a fragment that this recipient didn't hear. */
export function shortAlternative(text: string) {
  const lead = /^([^.!?…]+[.!?]) +(.+)$/u.exec(flat(text))?.[1];
  if (!lead || /\b(?:Mr|Ms|Dr|Mrs|Prof|St|etc|[A-Z])\.$/u.test(lead)) return;
  const n = spokenWords(lead);
  if (n > 0 && n <= 3 && spokenWords(text) >= 7) return lead;
}

export function lengthOptions(trace: BehaviorTrace, source: string) {
  const access = replyAccess(trace);
  const exchange = new Set(access.middle[0]?.rows.filter(r => r.linked && r.id &&
    (r.modeled === "separate" || r.modeled === "margin")).map(r => r.id));
  const channels = new Map<string, Spoken[]>(), candidates = [];
  for (const s of access.lines) {
    const local = channels.get(s.room) ?? [];
    local.push(s);
    channels.set(s.room, local);
  }
  for (const lines of channels.values()) for (const [i, b] of lines.entries()) {
    if (!b.id || !exchange.has(b.id)) continue;
    const a = lines[i - 1], next = lines[i + 1], short = shortAlternative(b.text);
    if (!a || !next || !short || !toward(a, b) || !toward(b, a) || !toward(next, b)
      || !access.known(a, b) || !access.known(b, next)) continue;
    const before = lines.slice(Math.max(0, i - 3), i).filter(v => v.start >= b.start - 45
      && (v.speaker === b.speaker || access.known(v, b))).map(said);
    const physical = physicalHistory(trace, b.speaker, b.start, b.seq).map(e =>
      (e.secondsBefore ? e.secondsBefore + "s earlier" : "just before speaking") + " " + flat(b.speaker) + " " + e.fact);
    candidates.push({ physical, source, clock: b.clock, id: b.id, agent: b.speaker, words: spokenWords(b.text), opening: spokenWords(short),
      before: before.join(" / "), full: flat(b.text), short, after: said(next) });
  }
  return candidates;
}

type Candidate = ReturnType<typeof lengthOptions>[number];
export function lengthSheets(sample: Candidate[], draw: (max: number) => number) {
  const key = sample.map(({ source, clock, id, agent, words, opening }, i) => ({
    n: i + 1, source, clock, id, agent, words, opening, full: draw(2) === 0 ? "A" : "B",
  }));
  function sheet(reverse: boolean, view: "lead" | "next" | "action") {
    const rows = sample.map((s, i) => {
      const [a, b] = (key[i]?.full === "A") !== reverse ? [s.full, s.short] : [s.short, s.full];
      const extra = view === "action" && s.physical.length ? "\nActions · " + s.physical.join(" / ") : "";
      return `${i + 1}. ${s.before}${extra}\n${flat(s.agent)}\nA “${a}”\nB “${b}”` + (view === "next" ? "\nNext " + s.after : "");
    });
    return (reverse ? rows.reverse() : rows).join("\n\n") + "\n";
  }
  return { key, sheet };
}
