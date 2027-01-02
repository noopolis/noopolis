import type { ContextLine } from "./reply-pairs.ts";
import type { BehaviorTrace, SenseEvent, SpeechEvent } from "./behavior-types.ts";
import { availableTo } from "./hearing-evidence.ts";
import { spokenWords } from "./conversation-timing.ts";

export const SPEECH_UNDERWAY = "You can hear someone speaking right now.";
const normalize = (s: string) => s.normalize("NFC").toLowerCase().replace(/’/gu, "'").match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu)?.join(" ") ?? "";

/** A second speaker starts within three seconds of a line of at least five
 * words. Count all eligible pairs, including ties and intervening voices. */
export function sharedWording<T extends ContextLine>(lines: readonly T[]) {
  const channels = new Map<string, T[]>(), same: { first: T; next: T }[] = [];
  let opportunities = 0;
  for (const next of lines.toSorted((a, b) => a.start - b.start)) {
    if (!next.room || !next.speaker || !Number.isFinite(next.start)) continue;
    const prior = (channels.get(next.room) ?? []).filter(first => next.start - first.start <= 3);
    for (const first of prior) {
      if (first.speaker === next.speaker) continue;
      opportunities++;
      if (spokenWords(next.text) >= 5 && normalize(first.text) === normalize(next.text)) same.push({ first, next });
    }
    if (spokenWords(next.text) >= 5) prior.push(next);
    channels.set(next.room, prior);
  }
  return { same, opportunities };
}

export function sharedReplies(trace: BehaviorTrace, timed: SpeechEvent[], prompt: ReadonlyMap<string, SenseEvent>) {
  const lines = timed.map(s => ({ speaker: s.agent, room: [s.place, s.room || s.spot].join("/"), start: s.t, text: s.text, s }));
  const { same, opportunities } = sharedWording(lines);
  const links = same.map(({ first: { s: a }, next: { s: b } }) => {
    const one = a.line && prompt.get(a.line), two = b.line && prompt.get(b.line);
    const common = one && two && one.heardLines && two.heardLines
      ? one.heardLines.filter(line => two.heardLines?.includes(line)) : null;
    return { earlier: a.t, t: b.t, clock: b.clock, first: a.agent, next: b.agent, words: a.words, text: a.text,
      sameTarget: a.to && b.to ? a.to === b.to : null, commonLines: common?.length ?? null,
      beforeAvailable: a.heardBy?.[b.agent] && (a.estimatedSpeechSec !== undefined || a.endSec !== undefined) ? b.t < availableTo(a, b.agent) : null,
      promptedWithFirst: two && two.heardLines && a.line ? two.heardLines.includes(a.line) : null,
      inProgressCue: two && two.speakingLines && a.line ? two.speakingLines.includes(a.line) && two.text.includes(SPEECH_UNDERWAY) : null };
  });
  const notices = trace.sense.filter(s => s.speakingLines?.length && s.text.includes(SPEECH_UNDERWAY));
  return { opportunities, links, notices: notices.length, recorded: trace.sense.some(s => s.speakingLines !== undefined) };
}
