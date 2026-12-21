// What goes on inside the head of each person with inner parts, as the observer watches it: each council step by
// step (a part thinking, what it said, the person deciding, the line said aloud or turned down), every step stamped
// with the tick it happened on, so a timeline replay shows the inner talk as it stood at that moment. Kept for the
// run in this browser beside the mind feed.
import { putRunValue, savedRunValue } from "../../simulation/live/index.ts";
import { replayTick } from "./replay-tick.ts";

/** A step of a council as the mind worker posts it: a part thinking (no text), what it said, the person deciding, or
 * the line the council settled on turned down. */
export type InnerStepEvent = { part: string; text?: string; decide?: true } | { dropped: string; why: string };

/** One step as kept: `think` a part (or the person, `decide`) at work, `voice` what a part said, `said` the line aloud. */
export interface InnerStep {
  kind: "think" | "decide" | "voice" | "said" | "dropped";
  /** The part, or for `decide` and `said` the part the person followed. */
  part: string;
  text?: string;
  /** Why the line was turned down, or why the person followed that part. */
  why?: string;
  tick: number;
}

/** One council: who held it, on which beat of the mind run and tick of the world, when, what it heard, and its steps. */
export interface InnerTalk { agent: string; beat: number; tick: number; time?: string; heard: string[]; steps: InnerStep[] }

/** A finished council as the worker posts it. */
export interface InnerCouncil { agent: string; place: string; time: string; beat: number; heard: string[]; pushes: { part: string; text: string }[]; winner: string; said: string; note?: string }

/** What a council shows: the parts' lines in turn, who is thinking now, and how it ended. */
export interface InnerMoment { voices: InnerStep[]; thinking?: InnerStep; said?: InnerStep; dropped?: InnerStep }

const KEPT = 80;

/** The councils after one step; a step for a beat not yet seen opens its council. */
export function addStep(talks: readonly InnerTalk[], agent: string, beat: number, event: InnerStepEvent, tick: number): InnerTalk[] {
  const step: InnerStep = "dropped" in event ? { kind: "dropped", part: "", text: event.dropped, why: event.why, tick }
    : event.decide ? { kind: "decide", part: event.part, tick }
      : event.text !== undefined ? { kind: "voice", part: event.part, text: event.text, tick }
        : { kind: "think", part: event.part, tick };
  const index = talks.findIndex((talk) => talk.agent === agent && talk.beat === beat);
  if (index < 0) return [...talks, { agent, beat, tick, heard: [], steps: [step] }].slice(-KEPT);
  return talks.map((talk, at) => (at === index ? { ...talk, steps: [...talk.steps, step] } : talk));
}

/** The councils after one ended: what it heard, when, and the line said; a council whose steps were never
 * seen (posted before this page listened) gets its parts' lines from the council itself. */
export function addCouncil(talks: readonly InnerTalk[], council: InnerCouncil, tick: number): InnerTalk[] {
  const said: InnerStep = { kind: "said", part: council.winner, text: council.said, tick, ...(council.note && { why: council.note }) };
  const known = talks.find((talk) => talk.agent === council.agent && talk.beat === council.beat);
  const steps = known ? known.steps.filter((step) => step.kind !== "dropped") : council.pushes.map((push): InnerStep => ({ kind: "voice", part: push.part, text: push.text, tick }));
  const talk: InnerTalk = {
    agent: council.agent, beat: council.beat, tick: known?.tick ?? tick, time: council.time, heard: council.heard,
    steps: [...steps, said],
  };
  return known ? talks.map((each) => (each === known ? talk : each)) : [...talks, talk].slice(-KEPT);
}

/** The council as it stood at `tick` (all of it without one), or null when it had not begun. */
export function talkAt(talk: InnerTalk, tick?: number): InnerTalk | null {
  if (tick === undefined) return talk;
  if (talk.tick > tick) return null;
  return { ...talk, steps: talk.steps.filter((step) => step.tick <= tick) };
}

/** What a council shows now. A part thinks until its line comes; the person decides until the line is said. */
export function momentOf(talk: InnerTalk): InnerMoment {
  const voices = talk.steps.filter((step) => step.kind === "voice");
  const said = talk.steps.findLast((step) => step.kind === "said");
  const dropped = said ? undefined : talk.steps.findLast((step) => step.kind === "dropped");
  const last = talk.steps.at(-1);
  const thinking = !said && !dropped && last && (last.kind === "think" || last.kind === "decide") ? last : undefined;
  return { voices, ...(thinking && { thinking }), ...(said && { said }), ...(dropped && { dropped }) };
}

const talks = new Map<string, InnerTalk[]>();
const listeners = new Set<() => void>();
const key = (projectId: string, agent: string): string => projectId + "\n" + agent;

function keep(projectId: string, agent: string, next: InnerTalk[]): void {
  talks.set(key(projectId, agent), next);
  void putRunValue("mindFeed", [projectId, agent, "inner"], next).catch(() => {});
  for (const listener of listeners) listener();
}

/** Notes one council step of a person, on the tick the live world showed when it came. */
export function noteInnerStep(projectId: string, agent: string, beat: number, event: InnerStepEvent, tick = 0): void {
  keep(projectId, agent, addStep(talks.get(key(projectId, agent)) ?? [], agent, beat, event, tick));
}

/** Notes a council that ended in a line said aloud. */
export function noteInnerCouncil(projectId: string, council: InnerCouncil, tick = 0): void {
  keep(projectId, council.agent, addCouncil(talks.get(key(projectId, council.agent)) ?? [], council, tick));
}

/** A person's councils at the moment the timeline shows, oldest first. */
export function innerTalks(projectId: string, agent: string): InnerTalk[] {
  const tick = replayTick(projectId);
  return (talks.get(key(projectId, agent)) ?? []).flatMap((talk) => talkAt(talk, tick) ?? []);
}

export async function restoreInner(projectId: string, ids: readonly string[]): Promise<void> {
  await Promise.all(ids.map(async (agent) => {
    const rows = await savedRunValue<InnerTalk[]>("mindFeed", [projectId, agent, "inner"]);
    if (rows && !talks.has(key(projectId, agent))) talks.set(key(projectId, agent), rows);
  }));
  for (const listener of listeners) listener();
}

export function onInnerTalk(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
