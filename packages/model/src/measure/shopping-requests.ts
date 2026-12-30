import type { BehaviorTrace, GoodsChange } from "./behavior-types.ts";
import type { followItems } from "./item-follow-through.ts";
import type { textEvidence } from "./text-evidence.ts";
import { availableTo } from "./hearing-evidence.ts";
import { formatClock } from "./trace-clock.ts";

type History = ReturnType<typeof followItems>;
type Directed = { line: string; to: string; status: string; content: string | null };
type Mention = { words: string; t: number; seq: number; clock: string; via: "speech" | "text"; saidAt: string; stance: string };
const lower = (text: string) => text.trim().normalize("NFC").toLowerCase();
const after = (a: { t: number; seq: number }, b: { t: number; seq: number }) => a.t > b.t || (a.t === b.t && a.seq > b.seq);
const normalize = (s: string) => lower(s).replace(/['’]/gu, "").replace(/\s+/gu, " ");
const food = /\b(?:milk|bread|eggs?|butter|yogurt|rice|coffee|tea|flour|sugar|salt|pasta|lentils?|apples?|oranges?|yerba|soap|leche|huevos?|pan|harina)\b/giu;

/** Conservative, English-language review cue. A mention alone, or a request for a
 * different staple, doesn't prove either agreement or refusal. */
function stance(text: string, product: string) {
  const parts = normalize(text).split(/[.;!?\n]|(?:,\s*|\s+)(?:but|instead|however|though)\b|,\s*(?=(?:please (?:bring|buy|get)|no (?!thanks)|skip|just)\b)/u);
  const part = parts.findLast(piece => piece.match(food)?.includes(product));
  if (!part) return;
  const before = part.slice(0, part.lastIndexOf(product));
  if (/\b(?:do (?:i|you|we) (?:need|want)|did (?:i|you|we)|is there|can you see|if (?:i|we|you) need)\b/u.test(before)) return "mentioned";
  if (/\b(?:we(?:re| are)|im|i am) (?:fine|good|all set) (?:for|on|without)\b|\b(?:dont|do not) (?:need|want|bring|buy|get)\b|\b(?:skip|no need for|no more|enough)\b/iu.test(before)
      || /(?:^|,\s*)no\s*$/iu.test(before.trimStart()) || /\b(?:no thanks|not today)\b/iu.test(part)) return "declined";
  if (/\b(?:please|yes)\b/u.test(part) || /\b(?:need|want|bring|get|buy|just|pick up)\b/u.test(before)) return "requested";
  return "mentioned";
}

/** Resolve only an explicit beneficiary label. Names heard in a future conversation
 * cannot retroactively identify a recipient at the time of purchase. */
function identify(trace: BehaviorTrace, row: GoodsChange, name: string) {
  if (row.forAgent) return row.forAgent;
  const speakers = new Set(trace.speech.filter(s => s.kind === "say" && after(row, { t: availableTo(s, row.agent), seq: s.seq ?? 0 })
    && s.heardBy?.[row.agent] === "clear" && lower(s.receipts?.[row.agent]?.as ?? "") === lower(name)).map(s => s.agent));
  return speakers.size === 1 ? [...speakers][0] ?? null : null;
}

/** Relate a marked purchase to information actually available to its shopper and to
 * later possession. A till reservation is neither a current instruction nor a receipt. */
export function shoppingRequests(trace: BehaviorTrace, history: History, directed: readonly Directed[], texts: ReturnType<typeof textEvidence>) {
  const rows = [];
  for (const purchase of trace.stockChanges ?? []) {
    const name = /^for\s+(.+)$/iu.exec(purchase.note)?.[1]?.trim();
    if (purchase.kind !== "purchased" || !name) continue;
    const { agent, item, clock, t, seq } = purchase;
    const who = identify(trace, purchase, name);
    const words = lower(item).match(food) ?? [];
    const product = words.length === 1 ? words[0] : undefined;
    const facts: Mention[] = [];
    if (who && product) {
      for (const s of trace.speech) {
        if (s.agent !== who || s.kind !== "say" || s.heardBy?.[agent] !== "clear" || !s.line) continue;
        const meaning = stance(s.text, product);
        if (!meaning || !directed.some(d => d.to === agent && d.line === s.line && d.status === "presented" && d.content === "verified")) continue;
        const seen = trace.sense.find(w => w.agent === agent && s.line && w.heardLines?.includes(s.line) && w.t >= availableTo(s, agent));
        if (seen) facts.push({ words: s.text, t: seen.t, seq: seen.seq ?? 0, clock: seen.clock, via: "speech", saidAt: s.clock, stance: meaning });
      }
      for (const msg of trace.textPresentations ?? []) {
        if (msg.from !== who || msg.agent !== agent) continue;
        const meaning = stance(msg.text, product);
        const link = texts.records.find(r => r.messageId && r.messageId === msg.messageId && r.status === "presented");
        if (meaning && link) facts.push({ words: msg.text, t: msg.t, seq: msg.seq, clock: msg.clock, via: "text", saidAt: link.clock, stance: meaning });
      }
    }
    facts.sort((a, b) => a.t - b.t || a.seq - b.seq);
    const known = facts.findLast(m => after(purchase, m));
    const later = facts.find(m => after(m, purchase)) ?? null;
    const inDecision = (event: { t: number; seq: number }) => {
      if (!known || !after(event, known)) return null;
      const w = trace.sense.findLast(w => w.agent === agent && after(event, { t: w.t, seq: w.seq ?? 0 }));
      return w?.promptRecorded && w.t >= known.t ? w.text.includes("“" + known.words + "”") : null;
    };
    const pick = trace.action.findLast(a => a.agent === agent && a.place === purchase.place && a.verb === "pick"
      && a.item === item && a.ok && a.result.startsWith("collected reserved ") && after(purchase, { t: a.t, seq: a.seq ?? 0 }));
    const atCollection = pick && purchase.reserved ? inDecision({ t: pick.t, seq: pick.seq ?? 0 }) : null;
    const batches = history.filter(b => b.steps[0]?.seq === seq && b.item === item && b.note === purchase.note);
    const steps = batches.flatMap(b => b.steps).sort((a, b) => a.t - b.t || a.seq - b.seq);
    const ambiguous = batches.length !== 1 || batches.some(b => b.ambiguous);
    const receipt = steps.find(s => s.kind === "received" && s.agent === who);
    const stored = steps.find(s => s.kind === "unpacked");
    const last = steps.at(-1);
    const outcome = ambiguous ? "ambiguous" : !who ? "unknown-beneficiary" : receipt ? "received"
      : stored ? "stored-without-receipt" : last?.kind === "deposited" ? "deposited" : "no-recorded-receipt";
    rows.push({ agent, t, clock, name, who, item, latest: known ?? null, later, outcome, atCollection, atPayment: inDecision(purchase), receipt: ambiguous ? null : receipt?.clock ?? null,
      storedAt: stored?.place ?? null, storedBy: stored?.agent ?? null, last: last?.t ?? t, lastClock: formatClock(last?.t ?? t) });
  }
  return rows;
}
