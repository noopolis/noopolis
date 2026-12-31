import { bandOf, hear, mergedGist, reachOf, spotDistance, type Earshot, type Listener, type Utterance } from "@noopolis/model";
import type { WorldView } from "./society-bodies.ts";
import { addressWords, greetsPair } from "./society-spoken-address.ts";
import { clockSec } from "./society-walking-party.ts";
import type { AgentState, HeardLine } from "./society-world-types.ts";

/** Hold the initial crowd and hearing constant. Crossing a wall or walking
 * away can cut a sentence. Walking closer never restores missing words. */
export function placedVoice(home: boolean, line: Utterance, listener: Listener, quiet: number, seed: string) {
  const shared = (a: Earshot, b: Earshot) =>
    home && line.volume === "normal" && a.room === b.room && !a.outside && !b.outside;
  const sameRoom = shared(line.at, listener.at);
  const got = sameRoom && listener.hearing.body !== "dog"
    ? { band: "clear" as const, text: line.text, speaker: line.speaker, who: line.speaker }
    : hear(line, listener, quiet, seed);
  if (!got) return undefined;
  const reach = reachOf(line.volume, listener.hearing.hearing, quiet);
  const original = spotDistance(line.at, listener.at);
  function carries(a: Earshot, b: Earshot) {
    if (shared(a, b)) return true;
    const distance = spotDistance(a, b);
    const band = bandOf(distance, reach);
    if (got?.band === "clear") return band === "clear";
    // An initial partial mask is only safe to reuse at least as close.
    if (got?.band === "partial") return distance <= original;
    return band !== "nothing";
  }
  return { got, sameRoom, carries };
}

/** Model a visible address only among people together at the same spot.
 * Passing speech, a remote recipient and a masked line carry no such cue. */
export function visibleAddress(speaker: string, observer: string, to: string | undefined,
  nextTo: (a: string, b: string) => boolean, nameOf: (id: string) => string) {
  return to && to !== observer && to !== speaker && nextTo(speaker, observer) && nextTo(speaker, to)
    ? { toward: { id: to, name: nameOf(to) } } : {};
}
export function addressCue(line: Pick<HeardLine, "toward">) {
  return line.toward ? " (to " + line.toward.name + ")" : "";
}

export interface HeardDetail extends Pick<HeardLine, "toward"> { agent: string; band: string; text: string; speaker?: string | undefined; who: string }
export interface Delivery {
  id: string; listener: AgentState; line: HeardLine; voiceOnly: boolean;
  calledByWords?: (heard: string) => boolean;
  additional?: boolean; why?: string | undefined; ambient?: boolean; inRange: () => boolean;
}
const firstName = (name: string) => (name.trim().split(/\s/u)[0] ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/** A single utterance can start with an answer to A and end with a
 * question for B. Keep the primary to field. Use a punctuated first
 * name and skip ambiguous matches among the listeners. */
export function alsoAddressed(words: string, listener: string, names: readonly string[]) {
  const target = firstName(listener);
  if (!/^\p{L}{3,}$/u.test(target) || names.filter(n => firstName(n) === target).length !== 1) return false;
  const text = addressWords(words);
  if (greetsPair(text, target)) return true;
  for (const m of text.matchAll(/(?:^|[.!?,—]\s*)(\p{L}+)(?=\s*[,!?—.]|$)/gu)) {
    if (m[1] !== target) continue;
    const tail = text.slice(m.index + m[0].length);
    if (/^\s*,\s*(and|or)\s+/u.test(tail)) continue;
    return true;
  }
  return false;
}

export function directedDeliveries(deliveries: Delivery[], to: string | undefined, nameOf: (id: string) => string) {
  if (!to || deliveries.length < 2) return deliveries;
  const names = deliveries.map(d => nameOf(d.id));
  for (const d of deliveries) {
    if (d.id === to || d.voiceOnly || d.line.band !== "clear" || !alsoAddressed(d.line.text, nameOf(d.id), names)) continue;
    d.additional = true;
    delete d.line.toward;
  }
  return deliveries;
}

type Remember = (heard: HeardDetail) => void;
type Waiting = Delivery & { memories: Remember[]; addressed: boolean; end: number };
const detailOf = (agent: string, { band, text, speaker, who, toward }: HeardLine): HeardDetail => ({
  agent, band, text, speaker: speaker ?? undefined, who, ...(toward && { toward }),
});

/** If the listener leaves before the estimated end, keep only a prefix. Never infer missing
 * words from a partially masked line. The onset, pace and cut are simulation estimates. */
function heardPrefix(line: HeardLine, now: number, end: number): HeardLine | undefined {
  if (line.band === "gist" || now >= end) return line;
  const start = line.startedSec ?? now;
  // A partial mask can collapse multiple missing words into a single ellipsis.
  // Without their positions we cannot tell which remaining words were audible before the cut.
  if (line.band !== "clear") return undefined;
  const words = line.text.trim().split(/\s+/u);
  const text = words.slice(0, Math.floor(words.length * (now - start) / (end - start))).join(" ");
  if (!/[\p{L}\p{N}]/u.test(text)) return undefined;
  return { ...line, band: "partial", text: text + " ...", untilSec: now };
}

/** Keep pending lines outside the agent's history and memory. A listener can still react to
 * other events. The detail returned to the caller identifies that particular pending receipt. */
export function speechDelivery(view: WorldView, log: (kind: string, fields: Record<string, unknown>) => void,
  wake: (id: string, why: string) => void, onHeard?: Remember) {
  const pending = new Map<HeardDetail, Waiting>();
  let last = -Infinity;
  function deliver(item: Waiting, now: number) {
    const { id, listener, voiceOnly, why, ambient, addressed, end } = item;
    const line = heardPrefix(item.line, now, end) ?? { ...item.line, band: "gist" as const,
      text: item.line.who + " talking", called: false, untilSec: now };
    if (now < end && line.called && item.calledByWords) line.called = item.calledByWords(line.text);
    if (line.band !== "clear") delete line.toward;
    // An address at the end of a sentence may be lost on the way out.
    else if (item.additional) line.called = true;
    listener.heard.push(line);
    if (listener.heard.length > 120) listener.heard.splice(0, listener.heard.length - 120);
    log("heard", { agent: id, line: line.line, band: line.band, text: line.text, as: line.speaker ?? line.who, ...(!line.speaker && { unidentified: true }),
      called: line.called, ...(line.toward && { toward: line.toward.id, towardName: line.toward.name }), ...(voiceOnly && { voiceOnly }), ...(now < end && { interrupted: true }) });
    onHeard?.(detailOf(id, line));
    for (const remember of item.memories) remember(detailOf(id, line));
    if (now < end) {
      if (line.called) wake(id, "called");
    } else if (item.additional && line.called) wake(id, line.text.includes("?") ? "called?" : "called");
    else if (why && (!ambient || !addressed || listener.waitingFor)) wake(id, why);
  }
  function advance(reset = false) {
    const now = clockSec(view);
    if (reset || now < last) pending.clear();
    last = now;
    if (!pending.size) return;
    for (const [key, item] of [...pending].sort((a, b) => a[1].end - b[1].end)) {
      // The first word and the start of a departure can share a tick. Use
      // the first later position, preserving a short greeting on the way out.
      if (item.end > now && (now <= (item.line.startedSec ?? -Infinity) || item.inRange())) continue;
      pending.delete(key);
      deliver(item, now);
    }
  }
  function receive(d: Delivery, addressed = false) {
    const receipt = detailOf(d.id, d.line);
    const end = d.line.untilSec ?? clockSec(view);
    const item: Waiting = { ...d, end, addressed, memories: [] };
    // Minute-only transcripts cannot drive a sub-minute queue.
    if (view.simTimeSec === undefined && !(view.simSecondsPerTick && view.tick !== undefined)) deliver(item, end);
    else {
      advance();
      log("listening", { agent: d.id, line: d.line.line });
      pending.set(receipt, item);
    }
    return receipt;
  }
  function whenHeard(details: readonly HeardDetail[], remember: Remember) {
    for (const detail of details) {
      const item = pending.get(detail);
      if (item) item.memories.push(remember);
      else remember(detail);
    }
  }
  function dialogue(id: string, text: string, details: readonly HeardDetail[] | undefined, remember: (id: string, text: string) => void) {
    remember(id, 'said "' + text + '"');
    whenHeard(details ?? [], h => {
      if (h.band !== "gist") remember(h.agent, (h.speaker ?? h.who) + ' said "' + h.text + '"' + addressCue(h));
    });
  }
  /** An unrelated wake may happen mid-sentence. The listener can perceive a
   * voice, without getting the words, identity, destination or future end time. */
  function inProgress(id: string) {
    const now = clockSec(view);
    return [...pending.values()].flatMap(item => item.id === id && (item.line.startedSec ?? now) < now &&
      now < item.end && item.inRange() ? [item.line.line] : []);
  }
  return { advance, receive, whenHeard, dialogue, inProgress };
}
export type SpeechDelivery = ReturnType<typeof speechDelivery>;

/** The heard lines an agent has not read, as read prints them; gist from one spot within a minute merged. */
export function digest(heard: readonly HeardLine[]): string[] {
  const out: string[] = [];
  const gists = new Map<string, HeardLine[]>();
  for (const line of heard) {
    if (line.band !== "gist") { out.push((line.speaker ?? line.who) + (line.band === "partial" ? " (partly heard)" : "") + ": “" + line.text + "”" + addressCue(line)); continue; }
    const key = (line.spot ?? "") + "/" + Math.floor(line.minute);
    gists.set(key, [...gists.get(key) ?? [], line]);
  }
  for (const group of gists.values()) out.push("You hear " + mergedGist(group) + ".");
  return out;
}
