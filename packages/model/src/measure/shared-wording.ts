import { sharedWorkEvidence } from "./shared-work.ts";
import { firstPersonEvidence } from "./first-person-reuse.ts";
import { severalEvidence } from "./several-speakers.ts";
import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";
import type { promptEvidence } from "./hearing-evidence.ts";
import { heardPhrase, joinedContributions, phraseParts as parts } from "./phrase-reuse.ts";
import type { ContextLine } from "./reply-pairs.ts";

/** A later speaker uses six words of a different voice in the same
 * channel. Keep every possible predecessor. A quotation, an ordinary
 * repair or two people with a shared plan can give the same result. */
export function crossSpeakerPhrases<T extends ContextLine>(lines: readonly T[]) {
  type Point = ReturnType<typeof parts<T>>;
  const recent = new Map<string, Point[]>();
  const rows: { next: T; matches: { first: T; identical: boolean; phrases: string[] }[] }[] = [];
  const ties = new Set<string>();
  let last = -Infinity, eligible = 0, opportunities = 0;
  for (const line of lines) {
    if (!Number.isFinite(line.start) || line.start < last) throw Error("Expected chronological speech");
    last = line.start;
    const current = parts(line);
    if (!line.room || !line.speaker || !current.phrases.size) continue;
    eligible++;
    const prior = (recent.get(line.room) ?? []).filter(p => line.start - p.line.start <= 30);
    const other = prior.filter(p => p.line.speaker !== line.speaker);
    const earlier = other.filter(p => p.line.start < line.start);
    if (earlier.length) opportunities++;
    if (earlier.length < other.length) ties.add(JSON.stringify([line.room, line.start]));
    const matches = earlier.flatMap(p => {
      const phrases = [...current.phrases].filter(phrase => p.phrases.has(phrase));
      return phrases.length ? [{ first: p.line, identical: p.normalized === current.normalized, phrases }] : [];
    });
    if (matches.length) rows.push({ next: line, matches });
    recent.set(line.room, [...prior, current]);
  }
  return { eligible, opportunities, simultaneous: ties.size, rows };
}

export function sharedCounts(lines: readonly ContextLine[]) {
  const { rows, ...counts } = crossSpeakerPhrases(lines);
  return { ...counts, hits: rows.length, identical: rows.filter(r => r.matches.some(m => m.identical)).length };
}

const before = (p: { t: number; seq?: number | undefined }, line: SpeechEvent) => p.t < line.t ||
  (p.t === line.t && p.seq !== undefined && line.seq !== undefined && p.seq < line.seq);

/** Delivery-based sample, independent of room labels. Only include
 * phrases the listener received together and was shown in time. A
 * bystander can legitimately quote a line addressed to someone else. */
function afterReceipt(speech: readonly SpeechEvent[], prompts: ReturnType<typeof promptEvidence>, duplicate: ReadonlySet<string>) {
  const ordered = speech.filter(s => s.agent && Number.isFinite(s.t)).map(s => parts({
    s, start: s.t, speaker: s.agent, room: s.room, text: s.text,
  })).filter(p => p.phrases.size).sort((a, b) => a.line.start - b.line.start);
  const known = new Map(ordered.flatMap(p => p.line.s.line && !duplicate.has(p.line.s.line) ? [[p.line.s.line, p] as const] : []));
  type Exposure = { source: typeof ordered[number]; phrases: string[]; cue: typeof prompts.rows[number] };
  const exposures = new Map<string, Exposure[]>();
  for (const cue of prompts.rows) {
    const source = known.get(cue.line);
    if (cue.status !== "verified" || !source || source.line.speaker === cue.agent) continue;
    const phrases = [...source.phrases].filter(phrase => heardPhrase(source.line.s, cue.agent, phrase) === "whole");
    if (!phrases.length) continue;
    const list = exposures.get(cue.agent) ?? [];
    if (!list.some(e => e.source === source)) list.push({ source, phrases, cue });
    exposures.set(cue.agent, list);
  }
  let opportunities = 0;
  const rows = [];
  for (const current of ordered) {
    const s = current.line.s;
    const candidates = (exposures.get(s.agent) ?? []).filter(({ source, cue }) =>
      s.t > source.line.start && s.t - source.line.start <= 30 && before(cue, s));
    if (!candidates.length) continue;
    opportunities++;
    const sources = candidates.flatMap(({ source, phrases, cue }) => {
      if (!phrases.some(phrase => current.phrases.has(phrase))) return [];
      const p = source.line.s;
      const across = p.place && p.room && s.place && s.room ? p.place !== s.place || p.room !== s.room : null;
      const other = p.to && p.to !== s.agent && !p.called?.includes(s.agent) ? p.to : null;
      const targetBand = other && p.heardBy ? p.heardBy[other] ?? "no receipt" : null;
      return [{ agent: p.agent, t: p.t, clock: p.clock, shown: cue.clock, across, other, targetBand,
        identical: source.normalized === current.normalized, clear: p.heardBy?.[s.agent] === "clear" }];
    });
    if (sources.length) rows.push({ agent: s.agent, clock: s.clock, t: s.t, earlier: Math.min(...sources.map(v => v.t)), sources });
  }
  return { eligible: ordered.length, opportunities, hits: rows.length,
    identical: rows.filter(r => r.sources.some(p => p.identical)).length,
    across: rows.filter(r => r.sources.some(p => p.across)).length,
    thirdParty: rows.filter(r => r.sources.some(p => p.other)).length, rows };
}

/** Verify the actual shared span before the next line. A cue does not
 * prove causation. A matching line without a cue still counts as shared. */
export function sharedEvidence(trace: BehaviorTrace, prompts: ReturnType<typeof promptEvidence>) {
  const speech = trace.speech.filter(s => s.kind === "say");
  const seen = new Set<string>(), duplicate = new Set<string>();
  for (const s of speech) if (s.line) {
    if (seen.has(s.line)) duplicate.add(s.line);
    seen.add(s.line);
  }
  const lines = speech.filter(s => s.place && s.room && Number.isFinite(s.t)).map(s => ({
    s, room: JSON.stringify([s.place, s.room]), start: s.t, speaker: s.agent, text: s.text,
  })).sort((a, b) => a.start - b.start || (a.s.seq ?? 0) - (b.s.seq ?? 0));
  const { rows, ...counts } = crossSpeakerPhrases(lines);
  const evidence = rows.map(({ next: { s }, matches }) => {
    const sources = matches.map(({ first: { s: earlier }, identical, phrases }) => {
      const unique = earlier.line && !duplicate.has(earlier.line);
      const words = unique && phrases.some(phrase => heardPhrase(earlier, s.agent, phrase) === "whole");
      const cue = words ? prompts.rows.find(p => p.line === earlier.line && p.agent === s.agent &&
        p.status === "verified" && before(p, s)) : undefined;
      return { agent: earlier.agent, t: earlier.t, clock: earlier.clock, identical, shown: cue?.clock ?? null };
    });
    return { agent: s.agent, t: s.t, clock: s.clock, earlier: Math.min(...sources.map(p => p.t)), sources,
      identical: sources.some(p => p.identical), shown: sources.some(p => p.shown !== null) };
  });
  return { ...counts, actionPhrase: sharedWorkEvidence(lines, prompts, duplicate), firstPerson: firstPersonEvidence(speech, prompts, duplicate),
    sameWork: firstPersonEvidence(speech, prompts, duplicate, "work"), several: severalEvidence(speech, prompts, duplicate), heard: afterReceipt(speech, prompts, duplicate), unlocated: speech.length - lines.length, joined: sharedCounts(joinedContributions(lines)), rows: evidence };
}
