// The hearing rule (TOOLS_DESIGN.md section 3), one function for every body. When someone speaks, each listener's
// band is worked out once: reach = voice x hearing x quiet, and distance / reach picks clear, partial, gist or
// nothing. A partial line keeps words by a mask seeded by run, line and listener, so a replay hears the same.
import type { BodyKind, Senses } from "./bundle-schema.ts";

export const VOICE = { whisper: 2, normal: 10, shout: 30 } as const;
export type Volume = keyof typeof VOICE;
export const isVolume = (value: unknown): value is Volume => value === "whisper" || value === "normal" || value === "shout";

export type Band = "clear" | "partial" | "gist" | "nothing";

/** A body's hearing numbers: humans 1, dogs 2, robots as set (1.5 by default). */
export interface Hearing { body: BodyKind; hearing: number; gist: boolean }
export function bodyHearing(senses?: Senses): Hearing {
  const body = senses?.body ?? "human";
  if (body === "dog") return { body, hearing: 2, gist: true };
  if (body === "robot") return { body, hearing: senses?.hearing ?? 1.5, gist: senses?.gist ?? true };
  return { body, hearing: 1, gist: true };
}

/** Where a body is inside one space: its spot, whether that spot is outside the walls (a terrace), its indoor room, or optional local 2D floor coords (metres). */
export interface Earshot { spot?: string | undefined; outside: boolean; room?: string | undefined; xy?: readonly [number, number] | undefined }

const CLOSED_ROOMS = new Set(["bathroom", "bath", "bedroom", "child's room", "child’s room"]);

/** Metres between two positions in one place: same spot 1 m, local 2D xy distance when present, other spot 4 m,
 * different open rooms 7 m, closed-door rooms (bedroom/bathroom) 13 m (normal speech muffles to gist, shouting carries
 * clearly), and an open wall between inside and outside adds 8 m. Different places are closed walls, no sound. */
export function spotDistance(a: Earshot, b: Earshot): number {
  if (a.room && b.room && a.room !== b.room) {
    const closed = CLOSED_ROOMS.has(a.room.toLowerCase()) || CLOSED_ROOMS.has(b.room.toLowerCase());
    return (closed ? 13 : 7) + (a.outside !== b.outside ? 8 : 0);
  }
  const sameSpot = (a.spot ?? "") === (b.spot ?? "");
  if (a.xy && b.xy && !sameSpot) {
    const dist = Math.hypot(a.xy[0] - b.xy[0], a.xy[1] - b.xy[1]);
    return Math.max(2, Math.round(dist * 10) / 10) + (a.outside !== b.outside ? 8 : 0);
  }
  const base = sameSpot ? 1 : 4;
  return base + (a.outside !== b.outside ? 8 : 0);
}

/** The space's quiet, x0.9 for each other voice within 5 m of the listener in the last minute, never below 0.3. */
export const crowdQuiet = (quiet: number, voicesNear: number): number => Math.max(0.3, quiet * 0.9 ** Math.max(0, voicesNear));

export const reachOf = (volume: Volume, hearing: number, quiet: number): number => VOICE[volume] * hearing * quiet;

export function bandOf(distance: number, reach: number): Band {
  const ratio = distance / reach;
  return ratio <= 0.5 ? "clear" : ratio <= 1 ? "partial" : ratio <= 2 ? "gist" : "nothing";
}

const hash = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  // A final mix, so seeds that differ in one character land far apart.
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};

/** The share of words a partial line keeps: 100% at the clear edge down to 40% at the far edge. */
export const keptShare = (ratio: number): number => Math.min(1, Math.max(0.4, 1 - 0.6 * ((ratio - 0.5) / 0.5)));

/** The words a listener catches, the rest as "...": seeded by `seed`, so the same run, line and listener always
 * catch the same words. */
export function maskWords(text: string, share: number, seed: string): string {
  const words = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (const [i, word] of words.entries()) {
    const kept = hash(seed + "/" + i) / 4294967296 < share;
    if (kept) out.push(word);
    else if (out[out.length - 1] !== "...") out.push("...");
  }
  return out.join(" ");
}

const TONE: Record<Volume, string> = { whisper: "soft voice", normal: "calm voice", shout: "raised voice" };
const DOING: Record<Volume, string> = { whisper: "whispering", normal: "talking", shout: "with a raised voice" };

export interface Utterance {
  /** A stable id for the line within the run. */
  id: string;
  text: string;
  volume: Volume;
  speaker: string;
  /** What a listener who does not know the speaker calls them. */
  stranger?: string;
  at: Earshot;
}

export interface Listener { id: string; name: string; at: Earshot; hearing: Hearing; knows: (speaker: string) => boolean }

/** What one listener got of a line: its band and the words, or null when nothing reached it. */
export interface Heard { band: Exclude<Band, "nothing">; text: string; speaker: string | null; who: string }

/** One listener's share of one line. `quiet` already counts the crowd; `seed` is the run's seed. */
export function hear(line: Utterance, listener: Listener, quiet: number, seed: string): Heard | null {
  const distance = spotDistance(line.at, listener.at);
  const reach = reachOf(line.volume, listener.hearing.hearing, quiet);
  const band = bandOf(distance, reach);
  if (band === "nothing") return null;
  if (!listener.hearing.gist && band !== "clear") return null;
  const named = band === "clear" || listener.knows(line.speaker);
  const who = named ? line.speaker : line.stranger ?? "someone";
  const place = line.at.spot ? " at the " + line.at.spot : "";
  const voice = (): Heard => ({ band: "gist", text: who + " " + DOING[line.volume] + place, speaker: named ? line.speaker : null, who });
  if (band === "gist") return voice();
  if (listener.hearing.body === "dog") {
    const called = new RegExp("(^|\\W)@?" + listener.name.split(" ")[0]?.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(\\W|$)", "i").test(line.text);
    return { band, text: who + (called ? " calls your name" : " speaks") + ", " + TONE[line.volume], speaker: named ? line.speaker : null, who };
  }
  if (band === "clear") return { band, text: line.text, speaker: line.speaker, who };
  const text = maskWords(line.text, keptShare(distance / reach), seed + "/" + line.id + "/" + listener.id);
  return /[\p{L}\p{N}]/u.test(text) ? { band, text, speaker: named ? line.speaker : null, who } : voice();
}

/** Gist lines from one spot within a minute, as one: "two people talking at the counter". */
export function mergedGist(lines: readonly { who: string; text: string }[]): string {
  const speakers = new Set(lines.map((line) => line.who));
  const first = lines[0]?.text ?? "";
  if (speakers.size < 2) return first;
  const count = ["", "one", "two", "three", "four", "five"][speakers.size] ?? String(speakers.size);
  const rest = first.split(" ").slice(lines[0]?.who.split(" ").length ?? 1).join(" ");
  return count + " people " + rest;
}
