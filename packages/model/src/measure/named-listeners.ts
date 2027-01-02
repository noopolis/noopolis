import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";
import type { promptEvidence } from "./hearing-evidence.ts";
import { addressedPlaces } from "./audience-context.ts";
import { traceStart } from "./activity-evidence.ts";

const fold = (s: string) => s.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
const first = (s: string) => fold(s.trim().split(/\s/u)[0] ?? "");
const usable = (s: string) => /^\p{L}{3,}$/u.test(s) && !["someone", "unknown", "somebody"].includes(s);

type At = { t: number; seq?: number | undefined };
const before = (a: At, b: At) => a.t < b.t || (a.t === b.t && a.seq !== undefined && b.seq !== undefined && a.seq < b.seq);

// Check the frames bracketing onset. A trip, an arrival on the same
// tick and a gap in the log support different inferences.
function positions(trace: BehaviorTrace, s: SpeechEvent, listener: string) {
  const step = trace.simSecondsPerTick;
  if (!step || !trace.body) return "unknown";
  const tick = (s.t - traceStart(trace)) / step;
  if (!Number.isInteger(tick)) return "unknown";
  const at = (who: string, i: number) => trace.body?.spans.find(b => b.agent === who && b.begin <= i && i < b.end);
  const relative = (i: number) => {
    const a = at(s.agent, i), b = at(listener, i);
    if (!a || !b || !a.place || a.place !== s.place || (s.room && a.room && s.room !== a.room)) return "unknown";
    if (!b.place) return b.activity === "walking" ? "walking elsewhere" : "unknown";
    if (a.place !== b.place) return "different place";
    if (!a.room || !b.room) return "same place";
    return a.room === b.room ? "same room" : "different room";
  };
  const prior = relative(tick - 1), now = relative(tick);
  return prior === now ? now : "unknown";
}

function possibleNames(text: string, names: Map<string, Set<string>>) {
  const candidates = new Set<string>();
  // A name set off as a vocative, including short greetings. Leave
  // reports about another person and ordinary subjects alone.
  const plain = fold(text).replace(/“[^”]*”|"[^"]*"|«[^»]*»/gu, " ");
  const add = (name?: string) => {
    const who = names.get(name ?? "");
    if (who?.size === 1) for (const id of who) candidates.add(id);
  };
  // Limit paired names to a greeting. A phrase like "I saw Ana and Max."
  // names the same people without addressing either of them.
  for (const m of plain.matchAll(/(?:^|[.!?¡¿\u2014]\s*)(?:hey|hi|hello|good morning|morning|hola|buenos dias|buen dia)[,\s]+@?(\p{L}{3,})\s+(?:and|y)\s+@?(\p{L}{3,})(?=\s*[,!?.\u2014:]|$)/gu)) {
    add(m[1]);
    add(m[2]);
  }
  for (const m of plain.matchAll(/(?:^|[.!?,\u2014]\s*)(?:(?:hey|hi|hello|morning|good morning|hola|buen dia|gracias|thanks)\s+)?@?(\p{L}{3,})(?=\s*[,!?.\u2014]|$)/gu)) {
    add(m[1]);
  }
  return candidates;
}

/** Narrow review cues. Reading out a username and talking to oneself are
 * both possible. A typed message, signature or quoted greeting is different. */
export function spokenAddress(text: string) {
  const match = /^(?:[¿¡]\s*)?(?:(hey|hi|hello|good morning|morning|thanks|thank you|alright|all right|okay|ok|sure|got it|yes|no|hola|buen dia|gracias|dale|bueno|claro|de acuerdo|listo|si)[,!.\s]+\s*)?(@?)([\p{L}\p{N}_-]+)(?=\s*[,!?.\u2014:]|$)/u.exec(fold(text.trim()));
  const name = match?.[3];
  if (!name || (!match[1] && !match[2])) return;
  return { name, handle: !!match[2] };
}

// Recover public first names from speech attribution. A plain id can also be a
// nickname. Ambiguous and masked names cannot support an inference of intent.
export function namedListeners(trace: BehaviorTrace, prompts: ReturnType<typeof promptEvidence>) {
  const finish = traceStart(trace) + trace.durationSec;
  const names = new Map<string, Set<string>>();
  const register = (name: string, agent: string) => {
    if (!usable(name)) return;
    const actors = names.get(name) ?? new Set<string>();
    actors.add(agent);
    names.set(name, actors);
  };
  const ids = new Set<string>(), duplicates = new Set<string>();
  for (const span of trace.body?.spans ?? []) register(fold(span.agent), span.agent);
  for (const s of trace.speech) {
    if (s.kind === "say" && s.line) {
      if (ids.has(s.line)) duplicates.add(s.line);
      ids.add(s.line);
    }
    register(fold(s.agent), s.agent);
    for (const other of Object.keys(s.heardBy ?? {})) register(fold(other), other);
    for (const receipt of Object.values(s.receipts ?? {})) {
      if (receipt.as && !receipt.invalid) register(first(receipt.as), s.agent);
    }
  }
  let clear = 0;
  const rows = [], reception = [], forms = [];
  const spokenOnly: SpeechEvent[] = [];
  let spoken = 0;
  for (const s of trace.speech) {
    if (s.kind !== "say") continue;
    spoken++;
    const address = spokenAddress(s.text);
    if (address) {
      const who = names.get(address.name);
      const self = who?.size === 1 && who.has(s.agent);
      if (address.handle || self) forms.push({ agent: s.agent, clock: s.clock, earlier: s.t, t: s.t, line: s.line ?? null,
        to: s.to ?? null, handle: address.handle, self, heardWords: s.heardBy ? Object.entries(s.heardBy).filter(([id, band]) =>
          id !== s.agent && !s.receipts?.[id]?.invalid && (band === "clear" || band === "partial")).length : null });
    }
    if (!s.line) continue;
    const candidates = possibleNames(s.text, names);
    candidates.delete(s.agent);
    for (const listener of candidates) {
      const usable = !duplicates.has(s.line);
      const band = !usable || !s.heardBy || s.receipts?.[listener]?.invalid ? "unknown" : s.heardBy[listener] ?? "no receipt";
      // Keep hypotheses from the words separate from the actual recipient field.
      if (s.to !== listener && usable) spokenOnly.push({ ...s, to: listener,
        heardBy: band === "unknown" ? { ...s.heardBy, [listener]: "unknown" } : s.heardBy ?? {} });
      const others = usable ? Object.entries(s.heardBy ?? {}).filter(([id, b]) => id !== listener && id !== s.agent
        && (b === "clear" || b === "partial") && !s.receipts?.[id]?.invalid).map(([id, band]) => ({ id, band })) : [];
      const previous = trace.speech.findLast(q => q.kind === "say" && q.agent === listener && q.line && !duplicates.has(q.line)
        && before(q, s) && s.t - q.t <= 300 && (q.to === s.agent || possibleNames(q.text, names).has(s.agent))
        && prompts.rows.some(p => p.agent === s.agent && p.line === q.line && p.status === "verified" && before(p, s)));
      reception.push({ earlier: previous?.t ?? s.t, previous: previous?.clock ?? null, t: s.t, clock: s.clock, line: s.line,
        agent: s.agent, listener, to: s.to ?? null, band, others, position: positions(trace, s, listener) });
    }
    for (const [listener, band] of Object.entries(s.heardBy ?? {})) {
      if (band !== "clear" || s.receipts?.[listener]?.invalid || listener === s.agent) continue;
      clear++;
      if (!candidates.has(listener)) continue;
      const shown = prompts.rows.find(p => p.agent === listener && p.line === s.line && p.status === "verified");
      rows.push({ earlier: s.t, clock: s.clock, agent: s.agent, line: s.line, to: s.to ?? "", listener,
        role: !s.to ? "undirected" : listener === s.to ? "primary" : "additional", called: s.called?.includes(listener) ?? null,
        t: shown?.t ?? Math.max(s.t, finish - (trace.simSecondsPerTick ?? 1)), shownAt: shown?.clock ?? null,
        afterSec: shown ? shown.t - s.t : null, observedSec: Math.max(0, finish - s.t) });
    }
  }
  const review = reception.filter(r => r.band === "no receipt" || r.band === "gist");
  return { clear, rows, reception, review, forms, spoken, spokenOnly: addressedPlaces(trace, spokenOnly) };
}
