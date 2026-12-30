import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";
import { availableTo, type promptEvidence } from "./hearing-evidence.ts";
import type { ContextLine } from "./reply-pairs.ts";

const words = (text: string) => text.toLowerCase().normalize("NFC").replace(/’/gu, "'").match(/[\p{L}\p{N}\p{M}]+(?:'[\p{L}\p{N}\p{M}]+)*/gu) ?? [];
const details = (text: string) => new Set(words(text).filter(w => /^\p{L}{5,}$/u.test(w)));

/** Compare local speaker changes, including in transcripts without addressees,
 * punctuation or listener records. The same answer may be quite appropriate. */
export function repeatedExchanges<T extends ContextLine>(lines: readonly T[]) {
  const previous = new Map<string, T>();
  const prior = new Map<string, { opening: T; reply: T; topics: Set<string> }[]>();
  const links = [], eligible = [];
  let changes = 0, answerMatches = 0;
  for (const reply of lines) {
    const opening = previous.get(reply.room);
    previous.set(reply.room, reply);
    if (!opening || opening.speaker === reply.speaker || reply.start < opening.start || reply.start - opening.start > 30) continue;
    changes++;
    const phrase = words(reply.text), topics = details(opening.text);
    if (phrase.length < 4 || topics.size < 2) continue;
    eligible.push({ opening, reply });
    const key = JSON.stringify([opening.speaker, reply.speaker, phrase]);
    const rows = prior.get(key) ?? [];
    let counted = false;
    for (let i = rows.length - 1; i >= 0; i--) {
      const row = rows[i];
      if (!row || opening.start - row.reply.start < 300) continue;
      if (!counted) { answerMatches++; counted = true; }
      const shared = [...topics].filter(t => row.topics.has(t));
      if (shared.length < 2) continue;
      links.push({ first: row.opening, answer: row.reply, opening, reply, shared });
      break;
    }
    rows.push({ opening, reply, topics });
    prior.set(key, rows);
  }
  return { changes, eligible, answerMatches, links };
}

type Point = { t: number; seq?: number | undefined };
const before = (a: Point, b: Point) => a.t < b.t || (a.t === b.t && a.seq !== undefined && b.seq !== undefined && a.seq < b.seq);

export function exchangeEvidence(trace: BehaviorTrace, prompts: ReturnType<typeof promptEvidence>) {
  const spoken = trace.speech.filter(s => s.kind === "say" && s.place);
  const lines = spoken.map(s => ({ s, speaker: s.agent, start: s.t, room: JSON.stringify([s.place, s.room]), text: s.text }));
  const { changes, eligible, answerMatches, links } = repeatedExchanges(lines);
  const ids = new Set<string>(), duplicates = new Set<string>();
  for (const { s } of lines) if (s.line) {
    if (ids.has(s.line)) duplicates.add(s.line);
    ids.add(s.line);
  }
  // A delayed receipt after the question is asked again does not establish prior exposure.
  function shown(s: SpeechEvent, to: string, until?: SpeechEvent) {
    if (!s.line || duplicates.has(s.line) || s.to !== to || s.heardBy?.[to] !== "clear" || s.receipts?.[to]?.invalid) return null;
    return prompts.rows.find(r => r.status === "verified" && r.line === s.line && r.agent === to
      && before(s, r) && r.t >= availableTo(s, to) && (!until || before(r, until)))?.clock ?? null;
  }
  return { changes, eligible: eligible.length, answerMatches, rows: links.map(l => {
    const { s: a } = l.first, { s: b } = l.answer, { s: c } = l.opening, { s: d } = l.reply;
    return { earlier: a.t, t: c.t, agent: a.agent, to: b.agent, shared: l.shared, first: a.clock, answer: b.clock, clock: c.clock, reply: d.clock,
      firstPresented: shown(a, b.agent, b), answerPresented: shown(b, a.agent, c),
      secondPresented: shown(c, d.agent, d), replyPresented: shown(d, c.agent) };
  }) };
}
