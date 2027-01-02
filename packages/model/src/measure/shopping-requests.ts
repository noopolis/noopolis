import type { BehaviorTrace, GoodsChange, SpeechEvent } from "./behavior-types.ts";
import type { followItems } from "./item-follow-through.ts";
import type { textEvidence } from "./text-evidence.ts";
import { availableTo } from "./hearing-evidence.ts";
import { formatClock } from "./trace-clock.ts";

type History = ReturnType<typeof followItems>;
export type Directed = { line: string; to: string; status: string; content: string | null };
type Mention = { context: ReturnType<typeof earlierInputs>; words: string; t: number; seq: number; clock: string; via: "speech" | "text"; saidAt: string; stance: string; basis: string };
const lower = (text: string) => text.trim().normalize("NFC").toLowerCase();
const after = (a: { t: number; seq: number }, b: { t: number; seq: number }) => a.t > b.t || (a.t === b.t && a.seq > b.seq);
const normalize = (s: string) => lower(s).replace(/['’]/gu, "").replace(/\s+/gu, " ");
export const proposingErrand = /\b(?:want me to|shall i|should i|can i|do you want me to|would you like me to)\s+(?:also\s+)?(?:bring|buy|grab|get|pick up)\b/iu;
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

/** Capture who is expected to act before looking at action words.
 * Limit direct commands to the part before the item. A reason can start
 * with "I" without turning the errand into the speaker's own plan. */
function directedErrand(part: string, prefix: string) {
  if (/\b(?:asked|told|reminded|promised|said|wants me to)\b/u.test(prefix)
    || /^leave\b.*\bto (?:me|us)\b/u.test(part)
    || /\b(?:from|out of|in) (?:the |your |my )?(?:fridge|freezer|pantry|cupboard)\b/u.test(part)) return "mentioned";
  if (/\b(?:not|instead of|but|rather than|except|besides|without|if (?:we|i) (?:need|want))\b/u.test(prefix)) return;
  const request = /(?:^|,\s*)(?:please )?(?:(?:could|would|can|will) you (?:please )?)?(?:grab|bring|buy|pick up|fetch|get|go back for|stop for)\b/u;
  const favor = /\b(?:would|could|can) you (?:mind (?:grabbing|bringing|picking up|getting|buying)|add|do me a favou?r and (?:get|grab|buy))\b/u;
  if (request.test(prefix) || favor.test(prefix)) return "requested";
  return;
}

type Presented = { voice: Map<string, number>; messages: Set<string> };
const receipt = (line: string, person: string) => JSON.stringify([line, person]);

type ContextLine = { agent: string; kind: "say" | "phone"; text: string; full: boolean; own: boolean; named: boolean };

// A question can supply context only if the respondent had it before
// speaking or starting a draft. Never fill in a masked word. Keep the
// respondent's own turns for reviewers, not as evidence of an offer.
function earlierInputs(trace: BehaviorTrace, agent: string, original: SpeechEvent, seen: Presented) {
  const composed = original.kind === "phone" && original.composed;
  const drafts = composed && original.messageId ? trace.drafts?.filter(d => d.kind === "phone-draft"
    && d.messageId === original.messageId && d.agent === original.agent && d.to === original.to
    && d.seq < (original.seq ?? 0) && d.t <= original.t) : [];
  const choice = composed ? (drafts?.length === 1 ? drafts[0] : undefined) : original;
  if (!choice?.seq) return null;
  const cutoff = choice.seq;
  const prior = trace.speech.filter(s => s.kind !== "post" && s.t >= choice.t - 120 && s.t <= choice.t
    && s.seq !== undefined && s.seq < cutoff && ((s.agent === agent && s.to === original.agent)
      || (s.agent === original.agent && s.to === agent))).slice(-3);
  const lines = prior.flatMap((s): ContextLine[] => {
    if (s.kind === "post") return [];
    const line = { agent: s.agent, kind: s.kind, text: s.text, full: true, own: s.agent === original.agent, named: true };
    if (line.own) return [line];
    if (s.kind === "phone") {
      const opened = s.messageId && seen.messages.has(s.messageId) && trace.textPresentations?.some(p => p.agent === original.agent && p.messageId
        && p.messageId === s.messageId && p.from === s.agent && p.text === s.text && p.seq < cutoff && p.t <= choice.t);
      return opened ? [line] : [];
    }
    if (!s.line || availableTo(s, original.agent) > choice.t
      || (seen.voice.get(receipt(s.line, original.agent)) ?? Infinity) >= cutoff) return [];
    const heard = s.receipts?.[original.agent], band = s.heardBy?.[original.agent];
    if (heard?.invalid || (band !== "clear" && band !== "partial")) return [];
    const full = band === "clear", named = !!heard?.as && lower(heard.as) !== "someone";
    const text = full ? s.text : heard?.words;
    return text ? [{ ...line, agent: named ? s.agent : "someone", text, full, named }] : [];
  });
  return { at: composed ? "draft" : original.kind === "phone" ? "send" : "speech", lines };
}

/** Intention is a review cue. An answer can be a two-word list with no
 * imperative. Look back only at the pair's three preceding directed turns.
 * A speech act by a third party, later purchase or future response cannot
 * supply the question. */
function meaningAt(original: SpeechEvent, product: string, context: Mention["context"]) {
  const words = original.text, literal = stance(words, product);
  if (!literal) return;
  const pieces = normalize(words).split(/[.;!?\n–\u2014]|(?:,\s*|\s+)(?:but|instead|however|though)\b/u);
  const part = pieces.findLast(s => s.match(food)?.includes(product))?.trim() ?? "";
  const direct = (stance: string) => ({ stance, basis: "wording" });
  const prefix = part.slice(0, part.lastIndexOf(product));
  const availability = /\bif (?:they(?:ve)? (?:have|got)|there(?:s| is| are) any|you (?:can )?(?:find|see|have room))\b/u;
  if (/\b(?:dont|do not) forget\b/u.test(prefix)) return direct("requested");
  if (/\b(?:not|isnt|instead of|other than|something besides|anything but)\s+(?:a |more )?$/u.test(prefix)
    || /^no .+ (?:or|and) $/u.test(prefix)) return direct("declined");
  if (literal === "declined") return direct(literal);
  const explicit = directedErrand(part, prefix);
  if (explicit) return direct(explicit);
  // Even if the listener could not identify a voice, its actual words
  // are available. Preserve the uncertainty in the reviewer's view.
  const heard = context?.lines.filter(r => !r.own) ?? [];
  const incoming = heard.filter(r => r.full), priorQuestion = heard.at(-1)?.text ?? "";
  const previous = heard.at(-1)?.full ? normalize(priorQuestion) : "";
  if (/^lets go with\b/u.test(prefix) && /\b(?:get|buy|bring|grab|pick up)\b/u.test(previous)
    && products(priorQuestion).includes(product) && /\b(?:which|or|either)\b/u.test(previous)) return direct("requested");
  if (/^make (?:it|that)\b/u.test(prefix)
    && /\b(?:(?:can|would|could) you (?:buy|grab|get|bring|pick up)|instead,? please)\b/u.test(normalize(words)))
    return direct("requested");
  // Offers, ongoing work and reports don't turn into a request just
  // because they follow a shopping question.
  if (proposingErrand.test(part) || /\b(?:(?:i|we) (?:already )?have|(?:start|make|bake|cook|heat|pour|eat|drink|making|baking|cooking|heating|pouring|eating|drinking)|if \p{L}+ sees)\b/u.test(part)
    || /\b(?:i(?:ll| can)|we(?:ll| can)|dont|do not|who wants|do you (?:need|want)|can i get|heres|my own|for you|sick of|tell me theres)\b/u.test(part)
    || /\b(?:your|my) (?:\w+ )?list\b|\b(?:need|want) (?:anything|something)\b/u.test(part)
    || (/\?/u.test(words) && /^(?:want |you (?:get|got) |what |where |how much |did |does |do |would you mind )/u.test(part))
    || (/\b(?:aisle|shelf|shelves)\b/u.test(normalize(words)) && /^just /u.test(part))) return direct("mentioned");
  // A report of what is on a shelf, or of another person's list,
  // can also sound like an affirmative reply to a shopping question.
  if (/\b(?:aisle|shelves|shelf)\b/iu.test(priorQuestion) && /^(?:just|only) /u.test(part)
    || /^(?:not here|none here|nothing here)[.!\u2014]/u.test(normalize(words)) && /^(?:just|only) /u.test(part)
    || /(?:['’]s|\bher|\bhis|\btheir) (?:shopping )?list\b.*\?/iu.test(priorQuestion) && !/\b(?:bring|grab|buy|get|pick up|fetch|please)\b/u.test(prefix)) return direct("mentioned");
  const offered = incoming.some(s =>
    (/[?¿]/u.test(s.text) && products(s.text).includes(product)
      && /\b(?:want|need|or whatevers?|or anything|or something)\b/u.test(normalize(s.text))
      && !/\b(?:do (?:we|i) have|did|already|pour|make|cook|eat|drink|serve|fridge|breakfast|lunch|dinner|for you)\b/u.test(normalize(s.text)))
    || /\b(?:anything (?:else|besides)|(?:need|want) (?:anything|something|me to)|what (?:else|do (?:we|you) need)|(?:give me|send me) the list)\b/u.test(normalize(s.text))
    || (/[?¿]/u.test(s.text) && products(s.text).length && /\b(?:usual|right|just|still|same as)\b/u.test(normalize(s.text))
      && !/\b(?:grab|bring|pick up|buy|till we)\b/u.test(normalize(s.text))));
  // Reporting a personal list and placing an order can use the same nouns.
  const conditional = /\bif you (?:go|head|stop|leave|walk|pass)\b/u.test(part);
  if (!offered && !conditional && /\b(?:i (?:just )?|still )need\b/u.test(normalize(words)))
    return direct("mentioned");
  if (literal === "requested") return direct(literal);
  if (availability.test(part.slice(part.lastIndexOf(product)))) return { stance: "requested", basis: "availability" };
  if (/\b(?:grab|fetch|bring|pick up|buy|get)\b/u.test(prefix)
      && !/\b(?:cant|cannot|wont|didnt|never|going to|did you|just got|i|we)\b/u.test(part)) return direct("requested");
  const low = /\b(?:low|running out|ran out|out of|nearly out)\b/u.test(part)
    || (/\btoo\b/u.test(part) && /\bthe last of\b/u.test(normalize(words)));
  const trip = incoming.some(s => /\b(?:going|off|head|heading|walking) (?:down |out )?to (?:día|the (?:store|market|shop))\b/u.test(normalize(s.text)));
  if (trip && /\btoo\b/u.test(part) && part.split(/\s+/u).length <= 5) return { stance: "requested", basis: "shopping-reply" };
  if (low && (offered || trip || /\bif you(?:re| are) still (?:there|out|shopping)\b/u.test(part) || availability.test(normalize(words)) || /\b(?:heading|going) (?:out|down|to)\b[^?]*\?/u.test(normalize(words)))) return { stance: "requested", basis: "stock-reply" };
  const list = part.split(/\s+/u).length <= 14 && !/\b(?:is|was|are (?!down|low)|in the|still have|going to|already|got|waiting|there|theres|your|my|took|left|wants|need it)\b/u.test(part);
  return offered && list ? { stance: "requested", basis: "shopping-reply" } : direct("mentioned");
}

/** Only content actually available to this reader. Message time, presentation
 * time and the timestamp of the transaction can all be different. */
export function presentedGroceries(trace: BehaviorTrace, directed: readonly Directed[], texts: ReturnType<typeof textEvidence>) {
  const exposure: Presented = { voice: new Map(),
    messages: new Set(texts.records.flatMap(r => r.status === "presented" && r.messageId ? [r.messageId] : [])) };
  for (const d of directed) {
    if (d.status !== "presented" || d.content !== "verified" || !d.line) continue;
    const shown = trace.sense.find(w => w.agent === d.to && w.heardLines?.includes(d.line));
    if (shown?.seq !== undefined) exposure.voice.set(receipt(d.line, d.to), shown.seq);
  }
  const facts: (Mention & { agent: string; from: string; product: string })[] = [];
  for (const d of directed) {
    if (d.status !== "presented" || d.content !== "verified" || !d.line) continue;
    const s = trace.speech.find(r => r.line === d.line && r.kind === "say");
    if (!s || s.heardBy?.[d.to] !== "clear") continue;
    const seen = trace.sense.find(w => w.agent === d.to && w.heardLines?.includes(d.line) && w.t >= availableTo(s, d.to));
    if (!seen) continue;
    const context = earlierInputs(trace, d.to, s, exposure);
    for (const product of products(s.text)) {
      const meaning = meaningAt(s, product, context);
      if (meaning) facts.push({ context, agent: d.to, from: s.agent, product, words: s.text, t: seen.t, seq: seen.seq ?? 0,
        clock: seen.clock, via: "speech", saidAt: s.clock, ...meaning });
    }
  }
  for (const msg of trace.textPresentations ?? []) {
    const link = texts.records.find(r => r.messageId && r.messageId === msg.messageId && r.status === "presented");
    if (!link) continue;
    const sent = trace.speech.find(s => s.kind === "phone" && s.messageId === msg.messageId);
    if (!sent) continue;
    const context = earlierInputs(trace, msg.agent, sent, exposure);
    for (const product of products(msg.text)) {
      const meaning = meaningAt(sent, product, context);
      if (meaning) facts.push({ context, agent: msg.agent, from: msg.from, product, words: msg.text, t: msg.t, seq: msg.seq,
        clock: msg.clock, via: "text", saidAt: link.clock, ...meaning });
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
