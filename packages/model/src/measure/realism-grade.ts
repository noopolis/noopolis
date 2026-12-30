import type { MeasureCouncilSummary, MeasureWorldEvent } from "./measure-types.ts";

export interface RealismInput {
  worldEvents: string | Iterable<MeasureWorldEvent | string>;
  councils?: string | Iterable<MeasureCouncilSummary | string>;
  simSecondsPerTick?: number;
}

type Tier = "social" | "ambient" | "quiet";
const social = new Set(["eat", "cook", "sofa", "meme", "laugh", "applaud"]);
const ambient = new Set(["tv", "game", "stove", "fridge", "sink", "window"]);
const quiet = new Set(["read", "work", "tinker", "call", "scroll", "bath"]);
const session = 1800;
const leak = /\b(?:(?:cannot|can['’]t)\s+confirm|without checking|paid by card|scheduled for \d{1,2}:\d{2}|as an ai|language model|simulation)\b/i;
const seed = /\b(?:invoice|madrid|envelope|landlord|borrowed|seba|ram[oó]n|hinges|renault|on hold)\b/i;
const stop = new Set("a an the to of in at on by with from i me my you your we our he she it they is am are was be have has do did and or but that this for so".split(" "));

function* records(source: string | Iterable<object | string>) {
  for (const row of typeof source === "string" ? source.split("\n") : source) {
    if (typeof row === "string" && !row.trim()) continue;
    const value: unknown = typeof row === "string" ? JSON.parse(row) : row;
    if (value && typeof value === "object" && !Array.isArray(value)) yield value as Record<string, unknown>;
  }
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const str = (v: unknown) => typeof v === "string" ? v.trim() : "";

function minuteOf(event: Record<string, unknown>) {
  if (finite(event.minute)) return event.minute;
  const match = /^(\d{1,2}):(\d{2})/.exec(str(event.time));
  return match ? Number(match[1]) * 60 + Number(match[2]) : undefined;
}

interface Block { tier: Tier }

/** Follow the world clock even while a room is silent. Block identity changes on tier transitions. */
export function* realismTurns({ worldEvents, simSecondsPerTick: step }: RealismInput) {
  const blocks = new Map<string, Block>();
  let day = 0, seconds = 0;
  let lastMinute: number | undefined;
  let lastTick: number | undefined;
  let tickBase = 0;
  for (const event of records(worldEvents)) {
    const minute = minuteOf(event);
    if (minute !== undefined) {
      if (lastMinute !== undefined && minute < lastMinute - 720) day += 86400;
      lastMinute = minute;
    }
    const clock = minute === undefined ? seconds : day + minute * 60;
    if (finite(step) && step > 0 && finite(event.tick)) {
      if (lastTick === undefined || event.tick <= lastTick) {
        seconds = Math.max(seconds, clock, event.tick * step);
        tickBase = seconds - event.tick * step;
      } else seconds = Math.max(seconds, tickBase + event.tick * step);
      lastTick = event.tick;
    } else {
      seconds = Math.max(seconds, clock);
    }
    const place = str(event.place) || (event.kind === "post" ? "feed" : event.kind === "phone" ? "phone:" + [str(event.agent), str(event.to)].filter(Boolean).sort().join("-") : "unknown");
    const activity = str(event.activity).toLowerCase();
    let block = blocks.get(place);
    let tier = block?.tier ?? "social";
    if (/^(?:place:)?(?:home|house|apartment|flat|room)/i.test(place)) {
      if (quiet.has(activity)) tier = "quiet";
      else if (ambient.has(activity)) tier = "ambient";
      else if (social.has(activity)) tier = "social";
    }
    if (!block || block.tier !== tier) {
      block = { tier };
      blocks.set(place, block);
    }
    const text = str(event.text);
    if ((event.kind === "say" || event.kind === "post" || event.kind === "phone") && text) {
      yield { kind: event.kind, place, agent: str(event.agent), text, seconds, block };
    }
  }
}

function bundled(text: string, words: number) {
  const sentences = text.split(/[.!?]+/).filter((part) => part.trim()).length;
  return (sentences >= 3 && (text.match(/\?/g)?.length ?? 0) >= 2)
    || /\b(?:two things|three things|first(?:ly)?)\b.*\b(?:second(?:ly)?|third(?:ly)?|another thing)\b/is.test(text)
    || (words >= 45 && (sentences >= 3 || /\b(?:meanwhile|also|separately|by the way|anyway)\b/i.test(text)));
}

function repeated(words: string[], seen: Set<string>, duplicates: Set<string>) {
  const current = new Set<string>();
  for (let i = 3; i < words.length; i++) {
    const chunk = words.slice(i - 3, i + 1);
    if (!chunk.every((word) => stop.has(word))) current.add(chunk.join(" "));
  }
  let hit = false;
  for (const gram of current) {
    if (seen.has(gram)) {
      hit = true;
      duplicates.add(gram);
    }
    seen.add(gram);
  }
  return hit;
}

function gaps(values: number[]) {
  values.sort((a, b) => a - b);
  const count = values.length;
  const median = ((values[Math.floor(count / 2)] ?? 0) + (values[Math.ceil(count / 2) - 1] ?? 0)) / 2;
  return { count, median };
}

interface Room {
  lastSpeaker: string;
  count: number;
  last: number;
  block: Block;
  asker: string;
  questions: number[];
}

const points = (loss: number) => Math.max(0, Math.round(100 - loss));

export function gradeRealism(input: RealismInput) {
  const rooms = new Map<string, Room>();
  const speakers = new Map<string, { seen: Set<string>; duplicates: Set<string> }>();
  const socialTimes: number[] = [], quietTimes: number[] = [], replies: number[] = [];
  const dumped = new Set<string>();
  const roboticLeaks = { count: 0, examples: [] as string[] };
  const examples: string[] = [];
  let total = 0, wordCount = 0, short = 0, stories = 0, bundles = 0, repeats = 0;
  let councilCount = 0, speakerChanges = 0;
  for (const row of records(input.councils ?? [])) if (row.agent) councilCount++;

  for (const { kind, seconds, place, agent, text, block } of realismTurns(input)) {
    if (kind !== "say") continue;
    let room = rooms.get(place);
    if (!room) {
      room = { lastSpeaker: "", count: 0, last: seconds, block, asker: "", questions: [] };
      rooms.set(place, room);
    }
    const gap = seconds - room.last;
    if (room.lastSpeaker && agent && room.lastSpeaker !== agent && gap >= 0 && gap <= session) speakerChanges++;
    room.lastSpeaker = agent;
    if (room.count && room.block === block && gap <= session) {
      if (block.tier === "social") socialTimes.push(gap);
      if (block.tier === "quiet") quietTimes.push(gap);
    }
    if (agent && agent !== room.asker) {
      for (const asked of room.questions) if (seconds - asked <= session) replies.push(seconds - asked);
      room.questions = [];
    }
    if (agent && text.includes("?")) {
      room.asker = agent;
      room.questions.push(seconds);
    }
    room.block = block;
    room.last = seconds;
    room.count++;
    total++;
    if (room.count <= 2 && seed.test(text) && !dumped.has(place)) {
      dumped.add(place);
      if (examples.length < 5) examples.push(place + ": " + text.slice(0, 200));
    }
    if (leak.test(text)) {
      roboticLeaks.count++;
      if (roboticLeaks.examples.length < 5) roboticLeaks.examples.push(text.slice(0, 200));
    }
    const words = text.toLowerCase().match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) ?? [];
    wordCount += words.length;
    if (words.length <= 14) short++;
    if (words.length >= 30) stories++;
    if (bundled(text, words.length)) bundles++;
    if (agent) {
      const speaker = speakers.get(agent) ?? { seen: new Set<string>(), duplicates: new Set<string>() };
      if (repeated(words, speaker.seen, speaker.duplicates)) repeats++;
      speakers.set(agent, speaker);
    }
  }

  const socialGapSec = { ...gaps(socialTimes), p90: socialTimes[Math.ceil(socialTimes.length * 0.9) - 1] ?? 0 };
  const quietGapSec = gaps(quietTimes);
  const slowReplies = replies.filter((lag) => lag > 120).length;
  const questionReplyLagSec = { ...gaps(replies), max: replies.at(-1) ?? 0, slowReplies };
  const share = (n: number) => n / (total || 1);
  const turnShape = { meanWords: share(wordCount), shortTurnShare: share(short), storyTurnShare: share(stories), bundledTurnRate: share(bundles) };
  const repeatedSpeakerNgrams = [...speakers.values()].reduce((n, speaker) => n + speaker.duplicates.size, 0);
  const repetition = { catchphraseRate: share(repeats), repeatedSpeakerNgrams };
  const earlySeedDump = { roomsChecked: rooms.size, dumpedRooms: dumped.size, rate: dumped.size / (rooms.size || 1), examples };

  // Grace windows allow a minute between social turns and two minutes in the long tail.
  const subscores = {
    pacing: points(Math.max(0, socialGapSec.median - 60) / 2 + Math.max(0, socialGapSec.p90 - 120) / 5),
    responsiveness: points(100 * slowReplies / (replies.length || 1)),
    naturalness: points(share(140 * bundles + 120 * repeats) + 60 * Math.max(0, share(stories) - 0.2)),
    immersion: points(share(250 * roboticLeaks.count)),
    restraint: points(100 * earlySeedDump.rate),
  };
  const { pacing, responsiveness, naturalness, immersion, restraint } = subscores;
  const score = total ? Math.round((25 * pacing + 20 * responsiveness + 25 * naturalness + 20 * immersion + 10 * restraint) / 100) : 0;
  const grade = score >= 90 ? "A" : score >= 80 ? "B" : score >= 70 ? "C" : score >= 60 ? "D" : "F";
  const findings: string[] = [];
  if (!total) findings.push("No spoken turns to grade.");
  else if (!socialTimes.length) findings.push("No social turn pairs to assess pacing.");
  if (pacing < 100) findings.push("Social gaps reached " + socialGapSec.p90 + "s at the 90th percentile.");
  if (slowReplies) findings.push(slowReplies + " replies took over two minutes.");
  if (bundles) findings.push(bundles + " turns bundled several topics.");
  if (repeats) findings.push(repeats + " turns reused a speaker's earlier phrases.");
  if (share(stories) > 0.2) findings.push(stories + " turns ran to 30 words or more.");
  if (roboticLeaks.count) findings.push(roboticLeaks.count + " turns contained boilerplate or simulation language.");
  if (dumped.size) findings.push(dumped.size + " rooms opened with backstory keywords.");
  return {
    // Keep numeric fields stable for existing scripts. One line can earn full
    // legacy points because there are no measurable delays or repetitions.
    scope: "Legacy dialogue heuristic. Human realism is uncalibrated. Hearing, bodies and task outcomes are unchecked.",
    speakerChanges, score, grade, findings, subscores, utterancesTotal: total, activeRooms: rooms.size, councilCount,
    utterancesByPlace: Object.fromEntries([...rooms].map(([place, room]) => [place, room.count])),
    socialGapSec, quietGapSec, questionReplyLagSec, turnShape, repetition, roboticLeaks, earlySeedDump,
  };
}

export type RealismGrade = ReturnType<typeof gradeRealism>;
