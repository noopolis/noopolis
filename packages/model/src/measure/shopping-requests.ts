import type { BehaviorTrace, GoodsChange } from "./behavior-types.ts";
import type { followItems } from "./item-follow-through.ts";
import type { textEvidence } from "./text-evidence.ts";
import { availableTo } from "./hearing-evidence.ts";
import { formatClock } from "./trace-clock.ts";

type History = ReturnType<typeof followItems>;
export type Directed = { line: string; to: string; status: string; content: string | null };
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
  if (/\b(?:dont|do not|didnt|wont|never|cannot|cant|i(?:ll| can)|we(?:ll| can)|going to)\b/u.test(before)) return "mentioned";
  if (/\b(?:please|yes)\b/u.test(part) || /\b(?:(?:i|we) could use|need|want|bring|buy|pick up)\b|(?:^|,\s*)get\s|(?:^|,\s*)just\s+$/u.test(before.trimStart())) return "requested";
  return "mentioned";
}

export const products = (s: string) => [...new Set(lower(s).match(food) ?? [])];

/** Only content actually available to this reader. Message time, presentation
 * time and the timestamp of the transaction can all be different. */
export function presentedGroceries(trace: BehaviorTrace, directed: readonly Directed[], texts: ReturnType<typeof textEvidence>) {
  const facts: (Mention & { agent: string; from: string; product: string })[] = [];
  for (const d of directed) {
    if (d.status !== "presented" || d.content !== "verified" || !d.line) continue;
    const s = trace.speech.find(r => r.line === d.line && r.kind === "say");
    if (!s || s.heardBy?.[d.to] !== "clear") continue;
    const seen = trace.sense.find(w => w.agent === d.to && w.heardLines?.includes(d.line) && w.t >= availableTo(s, d.to));
    if (!seen) continue;
    for (const product of products(s.text)) {
      const meaning = stance(s.text, product);
      if (meaning) facts.push({ agent: d.to, from: s.agent, product, words: s.text, t: seen.t, seq: seen.seq ?? 0,
        clock: seen.clock, via: "speech", saidAt: s.clock, stance: meaning });
    }
  }
  for (const msg of trace.textPresentations ?? []) {
    const link = texts.records.find(r => r.messageId && r.messageId === msg.messageId && r.status === "presented");
    if (!link) continue;
    for (const product of products(msg.text)) {
      const meaning = stance(msg.text, product);
      if (meaning) facts.push({ agent: msg.agent, from: msg.from, product, words: msg.text, t: msg.t, seq: msg.seq,
        clock: msg.clock, via: "text", saidAt: link.clock, stance: meaning });
    }
  }
  return facts.sort((a, b) => a.t - b.t || a.seq - b.seq);
}

export function quotedAt(trace: BehaviorTrace, known: Mention | undefined, event: { t: number; seq: number; agent: string }) {
  if (!known || !after(event, known)) return null;
  const w = trace.sense.findLast(w => w.agent === event.agent && after(event, { t: w.t, seq: w.seq ?? 0 }));
  return w?.promptRecorded && w.t >= known.t ? w.text.includes("“" + known.words + "”") : null;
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
export function shoppingRequests(trace: BehaviorTrace, history: History, available: ReturnType<typeof presentedGroceries>) {
  const rows = [];
  for (const purchase of trace.stockChanges ?? []) {
    const name = /^for\s+(.+)$/iu.exec(purchase.note)?.[1]?.trim();
    if (purchase.kind !== "purchased" || !name) continue;
    const { agent, item, clock, t, seq } = purchase;
    const who = identify(trace, purchase, name);
    const words = lower(item).match(food) ?? [];
    const product = words.length === 1 ? words[0] : undefined;
    const facts = available.filter(f => f.agent === agent && f.from === who && f.product === product);
    const known = facts.findLast(m => after(purchase, m));
    const later = facts.find(m => after(m, purchase)) ?? null;
    const pick = trace.action.findLast(a => a.agent === agent && a.place === purchase.place && a.verb === "pick"
      && a.item === item && a.ok && a.result.startsWith("collected reserved ") && after(purchase, { t: a.t, seq: a.seq ?? 0 }));
    const atCollection = pick && purchase.reserved ? quotedAt(trace, known, { agent, t: pick.t, seq: pick.seq ?? 0 }) : null;
    const batches = history.filter(b => b.steps[0]?.seq === seq && b.item === item && b.note === purchase.note);
    const steps = batches.flatMap(b => b.steps).sort((a, b) => a.t - b.t || a.seq - b.seq);
    const ambiguous = batches.length !== 1 || batches.some(b => b.ambiguous);
    const receipt = steps.find(s => s.kind === "received" && s.agent === who);
    const stored = steps.find(s => s.kind === "unpacked");
    const last = steps.at(-1);
    const outcome = ambiguous ? "ambiguous" : !who ? "unknown-beneficiary" : receipt ? "received"
      : stored ? "stored-without-receipt" : last?.kind === "deposited" ? "deposited" : "no-recorded-receipt";
    rows.push({ agent, t, clock, name, who, item, latest: known ?? null, later, outcome, atCollection, atPayment: quotedAt(trace, known, purchase), receipt: ambiguous ? null : receipt?.clock ?? null,
      storedAt: stored?.place ?? null, storedBy: stored?.agent ?? null, last: last?.t ?? t, lastClock: formatClock(last?.t ?? t) });
  }
  return rows;
}
