// Independent size control. The additional parties lack room labels, so never feed them to the timing control.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { parseArgs } from "node:util";
import { chime, type Session } from "./sources.ts";
import { lengthDistance, turnProfile } from "../../src/measure/turn-profile.ts";

const { values } = parseArgs({ options: { reserved: { type: "boolean" } } });
const parties = chime(Boolean(values.reserved), true);
const located = chime(true);
const rows = (s: Session, ignoreRoom = false) => s.intervals.toSorted((a, b) => a.start - b.start).map(r => {
  assert(r.words && Number.isSafeInteger(r.start));
  return { start: Math.floor(r.start / 1000), speaker: r.speaker, words: r.words, room: ignoreRoom ? "unknown" : r.room };
});
const add = (lists: number[][]) => lists.reduce((prev, list) => prev.map((n, i) => n + (list[i] ?? 0)), [0, 0, 0, 0]);
const describe = (session: Session, join: number | null, reference: number[], ignoreRoom = false) => {
  const speech = rows(session, ignoreRoom);
  const original = turnProfile(speech, join).all;
  const alter = (map: (words: number) => number) =>
    turnProfile(speech.map(r => ({ ...r, words: map(r.words) })), join).all.counts;
  const originalDistance = lengthDistance(original.counts, reference);
  const floor = lengthDistance(alter(w => Math.max(w, 8)), reference);
  const clip = lengthDistance(alter(w => Math.min(w, 3)), reference);
  assert(originalDistance !== null && floor !== null && clip !== null);
  return { id: session.id, segments: speech.length, excluded: session.excluded,
    sha256: createHash("sha256").update(JSON.stringify(speech)).digest("hex"),
    ...original, distances: { original: originalDistance, atLeastEightWords: floor, atMostThreeWords: clip },
    closerThanBoth: originalDistance < floor && originalDistance < clip };
};

const results = [null, 6].map(join => {
  const development = parties.slice(0, 8);
  const reference = (except?: string) => add(development.filter(s => s.id !== except).map(s => turnProfile(rows(s), join).all.counts));
  return { joinWithinSec: join, reference: reference(),
    development: development.map(s => describe(s, join, reference(s.id))),
    ...(values.reserved && { reserved: parties.slice(8).map(s => describe(s, join, reference())) }),
    roomSensitivity: located.map(s => ({ located: describe(s, join, reference()), pooled: describe(s, join, reference(), true) })) };
});
const references = results.map(r => ({ source: "CHiME-6", recordings: r.development.length,
  joinWithinSec: r.joinWithinSec, stepSec: 1, counts: r.reference }));
process.stdout.write(JSON.stringify({ references, source: "CHiME-6", bins: ["1-3", "4-7", "8-15", "16+"], results }, null, 2) + "\n");
