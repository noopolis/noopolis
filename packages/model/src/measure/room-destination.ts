import type { SpeechEvent } from "./behavior-types.ts";

// A narrow English review cue. Someone may mean another kitchen, or a
// different part of the same room. Never reject or rewrite these lines.
export function roomDestination(text: string) {
  const words = text.toLowerCase().replaceAll("’", "'").replace(/\s+/gu, " ").trim();
  if (/["“”]/u.test(words)) return;
  for (const sentence of words.split(/(?<=[.!?]) /u)) {
    if (/\?|\b(?:if|once|when|later|tomorrow|after|unless|until|said|says|pretend|suppose)\b/u.test(sentence)) continue;
    const match = /(?:^|[,:\u2014] )(?:(let's|let us|i'll|i will) (?:go|head|walk|move)|i(?:'m| am) (?:going|heading|walking|moving)) (?:back |over )?(?:to|into) the (kitchen|bedroom|bathroom|living room)(?=[.!;,]|$| (?:and|for|to|now|first|since|so)\b)/u.exec(sentence);
    if (match?.[2]) return { destination: match[2], form: match[1]?.startsWith("let") ? "invitation" : "self" };
  }
  return;
}

export function roomPosition(destination: string, observed: string | null, event?: string) {
  if (!observed || !["kitchen", "living room", "bathroom", "bedroom"].includes(observed)
    || (event !== undefined && observed !== event)) return "unknown";
  return observed === destination ? "here" : "elsewhere";
}

/** A named listener can hear partial words or nothing. Keep position at
 * the start of the line separate from any subsequent receipt. */
export function roomProposal(s: SpeechEvent, area: string, position: (agent: string) => string | null) {
  const match = roomDestination(s.text);
  if (!match) return;
  const named = new Set(s.called);
  if (s.to) named.add(s.to);
  named.delete(s.agent);
  const listeners = [...named].map(agent => ({ agent, band: s.heardBy?.[agent] ?? "unknown",
    position: roomPosition(match.destination, position(agent)) }));
  return { ...match, agent: s.agent, place: s.place, line: s.line ?? null, earlier: s.t, t: s.t, clock: s.clock,
    speaker: roomPosition(match.destination, position(s.agent), area), listeners };
}
