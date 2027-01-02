import { offerDisplays } from "./offer-displays.ts";
import { itemKey } from "./request-language.ts";
import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";
import type { transferEvidence } from "./interaction-continuity.ts";

// A phrase can be a greeting, point out a location, invite action or
// accompany a transfer. It is a search cue, never proof of any of these.
export function handoffPhrase(text: string) {
  const words = text.trim().replace(/\s+/gu, " ");
  if (/^(?:here you (?:go|are)|there you go)(?:[.,!?;:]|$)/iu.test(words)) return "presentation";
  if (/^here(?:[.,!?;:]|$)/iu.test(words)) return "here";
  if (/^(?:(?:can|could|will|would) you )?(?:please )?(?:pass|hand) (?:me )?(?:one|it|this|that)(?: over| here| to me)?(?:,? please)?(?:[.,!?;:]|$)/iu.test(words))
    return "request";
}

// This is a lexical cross-check. A named item can be on a counter or
// bought at a till with no person-to-person transfer at all.
export function presentedWord(text: string) {
  const phrase = /^here(?:['’]s| is| are) ([^.,!?:;\u2014]+)(?=[.,!:;\u2014]|$)/iu.exec(text.trim().normalize("NFC").replace(/\s+/gu, " "))?.[1];
  if (!phrase) return;
  const nounPhrase = phrase.trim().split(/ (?:if|unless) /iu, 1)[0] ?? "";
  const words = nounPhrase.replace(/ for (?:you|me|us|them|\p{Lu}[\p{L}'’-]*)$/u, "").replace(/ too$/iu, "").split(" ");
  const last = words.pop();
  if (!last || words.length > 4 || !words.every(w =>
    /^(?:the|a|an|some|my|our|your|whole|fresh|hot|cold|colou?red|drawing|shopping|cloth|paper|plastic|\p{L}+['’]s|\d+)$/iu.test(w)
    || /^\p{Lu}[\p{L}\d-]*$/u.test(w))) return;
  if (/^(?:pencils?|pens?|markers?|books?|notebooks?|keys?|bags?|totes?|masks?|cups?|mugs?|plates?|glasses|forks?|spoons?|towels?|phones?|chargers?|bottles?|water|milk|coffee|tea|bread|butter|salt|sugar|rice|flour|eggs?|yerba|mate|noodles|cheese|apples?|oranges?)$/iu.test(last))
    return last.toLowerCase();
}

const includes = (s: SpeechEvent, person: string) => s.to === person || s.called?.includes(person) || (!s.to && !s.called?.length);
const addressed = (s: SpeechEvent) => s.to || (s.called?.length === 1 ? s.called[0] : null) || null;
const before = (a: { t: number; seq?: number }, b: { t: number; seq?: number }) =>
  a.t < b.t || a.t === b.t && (a.seq ?? Infinity) < (b.seq ?? -Infinity);
type Transfers = ReturnType<typeof transferEvidence>;

/** Two independent samples. Start with every physical offer, including the
 * silent ones. Also start with the words, including those with no offer.
 * Adjacent speech does not identify the item or prove an intention. */
export function handoffContext(trace: BehaviorTrace, transfers: Transfers) {
  const start = traceStart(trace), end = start + trace.durationSec;
  const near = 5;
  const speech = trace.speech.filter(s => s.kind === "say" && s.t >= start && s.t < end);
  const cues = speech.flatMap(s => {
    const cue = handoffPhrase(s.text);
    return cue ? [{ s, cue }] : [];
  });
  const offers = transfers.records.filter(r => r.kind === "hand" && r.t >= start && r.t < end).map(r => {
    const invalid = transfers.inconsistent.some(v => v.seq === r.seq || (r.transferId && r.transferId === v.transferId));
    const receipt = !invalid && r.receiptSeq !== null && r.afterSec !== null && r.afterSec >= 0 && r.t + r.afterSec < end
      && r.to && r.receivedBy === r.to && trace.transfers?.find(e => e.kind === "take" && e.seq === r.receiptSeq && before(r, e));
    return { agent: r.agent, to: r.to, item: r.item, t: r.t, seq: r.seq, clock: r.clock, place: r.place,
      observedSec: end - r.t, status: invalid ? "inconsistent" : receipt ? "received" : "unconfirmed",
      pickup: receipt ? { clock: receipt.clock, t: receipt.t, delaySec: receipt.t - r.t } : null };
  });
  const contexts = offers.map(r => {
    const words = speech.flatMap(s => {
      if (Math.abs(s.t - r.t) > near || !r.place || s.place !== r.place || !r.to || r.to === r.agent) return [];
      const other = s.agent === r.agent ? r.to : s.agent === r.to ? r.agent : null;
      const to = addressed(s);
      if (!other || !includes(s, other)) return [];
      return [{ agent: s.agent, clock: s.clock, to, offsetSec: s.t - r.t, line: s.line ?? null,
        cue: handoffPhrase(s.text) ?? null, hearing: s.heardBy?.[other] ?? null }];
    });
    return { ...r, words, fullWindow: r.t - near >= start && r.t + near < end };
  });
  const mentions = cues.map(({ s, cue }) => {
    const to = addressed(s);
    const clear = Object.keys(s.heardBy ?? {}).filter(id => id !== s.agent && s.heardBy?.[id] === "clear");
    const other = to && s.called?.some(person => person !== to) ? null
      : to || (!s.called?.length && clear.length === 1 ? clear[0] : null) || null;
    const eligible = offers.filter(r => r.place && r.place === s.place && r.agent && r.to && r.agent !== r.to
      && ((r.agent === s.agent && includes(s, r.to))
        || (r.to === s.agent && includes(s, r.agent))));
    const adjacent = eligible.filter(r => Math.abs(r.t - s.t) <= near);
    // No guessed referent for "it" or "one". Keep the first later offer
    // and the first return phrase separate, even if they never coincide.
    const until = Math.min(s.t + 1800, end);
    const reply = cue === "request" && other ? cues.find(({ s: back, cue: form }) =>
      form !== "request" && back.agent === other && includes(back, s.agent) && s.place && back.place === s.place && before(s, back) && back.t < until
      && (addressed(back) || back.heardBy?.[s.agent] === "clear"))?.s : null;
    const offer = cue === "request" && other ? eligible.find(r => r.agent === other && before(s, r) && r.t < until) : null;
    const prompts = cue === "request" && other ? trace.sense.filter(w => w.agent === other && before(s, w) && w.t < until) : [];
    return { agent: s.agent, t: s.t, line: s.line ?? null, clock: s.clock, place: s.place, cue, to, other,
      hearing: other ? s.heardBy?.[other] ?? null : null, fullWindow: s.t - near >= start && s.t + near < end,
      adjacent: adjacent.map(r => r.seq), request: cue !== "request" ? null : {
        observedSec: until - s.t, firstPromptSec: prompts[0] ? prompts[0].t - s.t : null,
        firstReturnSec: reply ? reply.t - s.t : null, firstOfferSec: offer ? offer.t - s.t : null,
        pickupSec: offer?.pickup && offer.pickup.t < until ? offer.pickup.t - s.t : null } };
  });
  const presentations = speech.flatMap(s => {
    const item = presentedWord(s.text);
    if (!item) return [];
    const sameTime = offers.filter(o => o.agent === s.agent && o.place && o.place === s.place && o.t === s.t
      && o.to && o.to !== s.agent && (!s.to || s.to === o.to) && (!s.called?.length || s.called.includes(o.to)));
    return [{ agent: s.agent, line: s.line ?? null, clock: s.clock, t: s.t, place: s.place, item,
      offers: sameTime.map(o => ({ seq: o.seq, to: o.to, item: o.item, status: o.status, pickup: o.pickup,
        labelIncludesWord: o.item.normalize("NFC").split(/[^\p{L}\p{N}]+/u).some(w => itemKey(w) === itemKey(item)),
        order: before(o, s) ? "before" : before(s, o) ? "after" : "unknown" })) }];
  });
  return { displayed: offerDisplays(trace), nearSec: near, offers: contexts, mentions, presentations };
}
