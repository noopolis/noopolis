// Live Agent POV (BDI cognitive stream) store: turns each tick's live world frame, room messages,
// weather, transit waits, road closures and tool bindings into a per-agent stream of perceptions,
// feelings/desires, inner monologue, outer speech, physical actions and tool calls.
// Vitals and budget are NEVER accumulated imperatively; they are computed seek-deterministically via agent-needs.ts.
import { availableConnections, type Person, type Society } from "@noopolis/model";
import type { FrameAgent, LiveFrame } from "../../simulation/live/index.ts";
import { createMentionResolver, feedText, incidentMinute, seesIncident, timeText, weatherText, type FeedPart, type FrameReply } from "../shared/index.ts";
import { describeActivity, isWaitingTransit, resolvePlacePart, serviceWords, type PovInput } from "./agent-pov-activity.ts";
import { recordRoutineFrame, resetRoutineSession } from "./routine-session.ts";
import { recordAgentSentiments, resetAgentSentiments, type SentimentMemoryLike } from "./agent-sentiment.ts";
import {
  bodyIdFor,
  computeBodyNeeds,
  evaluateAgentUtility,
  getAllAgentVitals,
  isExposedToRain,
  resolveWeatherSignals,
  setLiveNeedsFrame,
  vitalsPayload,
  type AgentNeedsSnapshot,
  type BodyVitalsRecord,
  type LiveNeedsFrameInput,
  type UtilityDecision,
} from "./agent-needs.ts";

import { POV_KEEP, readProfileHistory, saveProfileHistory, type AgentMemoryState, type PovEntry } from "./pov-history.ts";
export type { PovEntry, PovKind } from "./pov-history.ts";

export interface AgentPovSnapshot {
  live: boolean;
  tick: number;
  agent?: FrameAgent | undefined;
  time: string;
  weather: string;
  place: string;
  activity: string;
  mode: string;
  mood: string;
  desire: string;
  needs: AgentNeedsSnapshot;
  utility: UtilityDecision;
  nearby: string[];
  nearbyParts?: readonly FeedPart[] | undefined;
  tools: { name: string; summary: string }[];
  feed: PovEntry[];
}

interface LiveStoreState {
  projectId: string;
  lastTick: number;
  frame: FrameReply | null;
  input: PovInput | null;
  agents: Map<string, AgentMemoryState>;
}

const store: LiveStoreState = { projectId: "", lastTick: -1, frame: null, input: null, agents: new Map() };
const listeners = new Set<() => void>();
let seq = 0;
let replay: FrameReply | null = null;
export function showProfileReplay(frame: FrameReply | null): void {
  replay = frame;
  for (const fn of listeners) fn();
}

export async function resumeProfiles(project: Society, frame: FrameReply, input: PovInput): Promise<void> {
  const saved = await readProfileHistory(project.id);
  Object.assign(store, { projectId: project.id, lastTick: frame.frame.tick, frame, input, agents: saved.agents });
  seq = Math.max(seq, saved.seq);
  setLiveNeedsFrame(project.id, toNeedsFrame(frame), input.settings.anchors);
  for (const fn of listeners) fn();
}
// One tick's vitals, worked out once: the frame carries them to the view, the points of view read them.
let enrichCache: { key: string; records: Map<string, BodyVitalsRecord>; vitals: LiveFrame["vitals"]; economy: LiveFrame["economy"] } | null = null;
const vitalsKey = (project: Society, frame: Pick<LiveFrame, "tick" | "loop" | "daylight"> & { localMinute?: number | undefined }): string =>
  `${project.id}|${frame.tick}|${frame.loop}|${Math.round((frame.daylight?.minute ?? frame.localMinute ?? project.liveSession?.startMinute ?? 540) * 10)}`;

export function subscribeAgentPov(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function resetAgentPov(): void {
  replay = null;
  store.projectId = "";
  store.lastTick = -1;
  store.frame = null;
  store.input = null;
  store.agents.clear();
  enrichCache = null;
  setLiveNeedsFrame("", null);
  resetRoutineSession();
  resetAgentSentiments();
  for (const fn of listeners) fn();
}

const pushEntry = (state: AgentMemoryState, entry: Omit<PovEntry, "id">): void => {
  const prev = state.entries[0];
  if (prev && prev.kind === entry.kind && prev.text === entry.text && prev.tick === entry.tick) return;
  state.entries.unshift({ ...entry, id: `pov-${++seq}` });
  if (state.entries.length > POV_KEEP) state.entries.length = POV_KEEP;
};

const toNeedsFrame = (data: FrameReply): LiveNeedsFrameInput => ({
  tick: data.frame.tick,
  localMinute: data.localMinute,
  daylight: data.frame.daylight,
  weather: data.frame.weather,
  agents: data.frame.agents,
});

// Attaches seek-deterministic body vitals and society economy onto a LiveFrame for 3D rendering and HUDs.
export function enrichLiveFrame<T extends LiveFrame & { localMinute?: number | undefined }>(
  project: Society,
  frame: T,
  anchors?: Record<string, string>,
): T {
  const key = vitalsKey(project, frame);
  if (!enrichCache || enrichCache.key !== key) {
    const records = getAllAgentVitals(project, {
      tick: frame.tick,
      localMinute: frame.localMinute,
      daylight: frame.daylight,
      weather: frame.weather,
      agents: frame.agents,
    }, anchors);
    enrichCache = { key, records, ...vitalsPayload(project, records) };
  }
  return { ...frame, vitals: enrichCache.vitals, economy: enrichCache.economy };
}

export function recordLiveFrame(data: FrameReply, project: Society, input: PovInput): void {
  const previous = store.lastTick, tick = data.frame.tick;
  if (store.projectId !== project.id || tick === 0 || tick < store.lastTick) {
    store.projectId = project.id;
    store.agents.clear();
  }
  store.lastTick = tick;
  store.frame = data;
  store.input = input;

  const needsFrame = toNeedsFrame(data);
  setLiveNeedsFrame(project.id, needsFrame, input.settings.anchors);
  recordRoutineFrame(data, project, input);
  const vitalsByBody = enrichCache?.key === vitalsKey(project, data.frame) ? enrichCache.records : getAllAgentVitals(project, needsFrame, input.settings.anchors);

  const minute = data.frame.daylight?.minute ?? data.localMinute ?? 540;
  const clock = timeText(minute);
  const weather = data.frame.weather;
  const { rain } = resolveWeatherSignals(weather);
  const raining = rain >= 0.25;
  const agentsById = new Map<string, FrameAgent>();
  for (const agent of data.frame.agents) if (!agentsById.has(agent.id)) agentsById.set(agent.id, agent);
  const resolver = createMentionResolver(project, {
    places: input.places, anchors: input.settings.anchors, unmapped: input.settings.unmapped,
    cohortIds: input.cohortIds, liveAgentIds: new Set(agentsById.keys()),
  });
  const sentimentMemory = new Map<string, SentimentMemoryLike>();
  // Read once per frame, not once per person: a city's frame carries thousands of agents and, at rush hour, hundreds
  // of events, so scanning them for each person cost tens of milliseconds on the main thread every tick.
  const ids = new Set(project.people.map((person) => person.id)), here = new Map<string, number>(), selfHere = new Map<string, number>();
  for (const a of data.frame.agents) if (a.place) {
    here.set(a.place, (here.get(a.place) ?? 0) + 1);
    if (ids.has(a.id)) selfHere.set(a.id + "\n" + a.place, (selfHere.get(a.id + "\n" + a.place) ?? 0) + 1);
  }
  const noticed = data.events.filter((ev) => ev.kind === "road.accident" || ev.kind === "navigation.closed" || ((ev.kind === "presence.arrived" || ev.kind === "presence.left") && ids.has(ev.actor ?? "")));
  for (const person of project.people) {
    let mem = store.agents.get(person.id);
    if (!mem) {
      mem = {
        lastStageKey: "",
        waitTicks: 0, waits: [],
        lastRainNoted: false,
        lastUtilityId: "",
        lowEnergyNoted: false,
        highHungerNoted: false,
        entries: [],
      };
      store.agents.set(person.id, mem);
    }
    const fa = agentsById.get(person.id);
    const { activity, activityParts, mode, place, placePart } = describeActivity(fa, input, resolver);
    const waitingTransit = Boolean(fa && isWaitingTransit(fa));
    const nearbyCount = fa?.place ? (here.get(fa.place) ?? 0) - (selfHere.get(person.id + "\n" + fa.place) ?? 0) : 0;

    const prevWaitTicks = mem.waitTicks;
    if (waitingTransit) {
      mem.waitTicks += 1;
      if (mem.waitTicks === 3) {
        mem.waits.push({ start: tick, end: Infinity });
        if (mem.waits.length > 512) mem.waits.shift();
        const waitParts: FeedPart[] = ["Still waiting at ", placePart ?? place, "; transit is running behind schedule."];
        pushEntry(mem, { tick, time: clock, kind: "perception", label: "Saw", text: feedText(waitParts), parts: waitParts });
        pushEntry(mem, { tick, time: clock, kind: "feeling", label: "Felt", text: "Annoyed by the delay and checking the clock." });
        pushEntry(mem, { tick, time: clock, kind: "thought", label: "Thought", text: person.goal ? `If this ${serviceWords(fa?.service, input).vehicle} doesn't show soon, I'll fall behind on: ${person.goal}` : "This delay is eating into the morning." });
      }
    } else {
      if (mem.waitTicks >= 3 && mem.waits.length) mem.waits.at(-1)!.end = tick;
      mem.waitTicks = 0;
    }

    const bodyRecord = vitalsByBody.get(bodyIdFor(project, person));
    const needs = bodyRecord?.needs ?? computeBodyNeeds({
      society: project, bodyId: bodyIdFor(project, person), tick, minute, weather, agent: fa,
      placeId: fa?.place || fa?.from, anchors: input.settings.anchors, nearbyCount, waitingTransit,
      inTransit: Boolean(fa?.to && (fa.progress ?? 1) < 0.99), mode,
    });
    const exposedToRain = bodyRecord?.exposedToRain ?? isExposedToRain({
      weather, waitingTransit, inTransit: Boolean(fa?.to && (fa.progress ?? 1) < 0.99), mode,
    });

    const utility = evaluateAgentUtility(needs, {
      minute, exposedToRain, rain, waitingTransit, nearbyCount, goal: person.goal, role: person.role,
    });

    const stageKey = `${activity}|${mode}`;
    if (fa && stageKey !== mem.lastStageKey) {
      mem.lastStageKey = stageKey;
      pushEntry(mem, { tick, time: clock, kind: "action", label: "Did", text: activity, parts: activityParts });
      if (mode === "Car" || mode === "Bus" || mode === "Train") {
        pushEntry(mem, { tick, time: clock, kind: "thought", label: "Thought", text: person.goal ? `Heading over now. First priority on arrival: ${person.goal}` : "En route to the next stop." });
      }
    }

    if (raining && fa && fa.to && !mem.lastRainNoted) {
      mem.lastRainNoted = true;
      pushEntry(mem, { tick, time: clock, kind: "perception", label: "Saw", text: `Rain picking up while ${mode.toLowerCase() === "walk" ? "walking" : "out on the street"}.` });
      pushEntry(mem, { tick, time: clock, kind: "thought", label: "Thought", text: "Need to get indoors before this downpour slows everything down." });
    } else if (!raining) {
      mem.lastRainNoted = false;
    }

    if (utility.top.id !== mem.lastUtilityId) {
      mem.lastUtilityId = utility.top.id;
      if (utility.top.id !== "pursue_goal" && utility.top.score >= 58) {
        pushEntry(mem, { tick, time: clock, kind: "feeling", label: "Wants", text: utility.top.desire });
        pushEntry(mem, { tick, time: clock, kind: "thought", label: "Thought", text: utility.top.thought });
      }
    }

    if (!data.sought && needs.budget !== undefined) {
      if (mem.lastBudget !== undefined) {
        const delta = Math.round(needs.budget - mem.lastBudget);
        if (delta < 0) {
          pushEntry(mem, { tick, time: clock, kind: "action", label: "Spent", text: `Spent ${Math.abs(delta)} cr (${Math.round(needs.budget)} cr left).` });
        } else if (delta > 0) {
          pushEntry(mem, { tick, time: clock, kind: "perception", label: "Earned", text: `Earned +${delta} cr (${Math.round(needs.budget)} cr balance).` });
        }
      }
      mem.lastBudget = needs.budget;
    } else {
      mem.lastBudget = needs.budget;
    }
    sentimentMemory.set(person.id, { waitTicks: mem.waitTicks, hadLongWait: prevWaitTicks >= 3 && !waitingTransit });

    if (needs.energy <= 25 && !mem.lowEnergyNoted) {
      mem.lowEnergyNoted = true;
      pushEntry(mem, { tick, time: clock, kind: "feeling", label: "Felt", text: `Fatigue setting in (${Math.round(needs.energy)}% energy).` });
    } else if (needs.energy >= 45) {
      mem.lowEnergyNoted = false;
    }

    if (needs.hunger >= 75 && !mem.highHungerNoted) {
      mem.highHungerNoted = true;
      pushEntry(mem, { tick, time: clock, kind: "feeling", label: "Felt", text: `Getting hungry (${Math.round(needs.hunger)}% hunger).` });
    } else if (needs.hunger <= 45) {
      mem.highHungerNoted = false;
    }

    for (const ev of noticed) {
      if (ev.actor === person.id && (ev.kind === "presence.arrived" || ev.kind === "presence.left")) {
        const target = resolvePlacePart(resolver, input, ev.target ?? ev.payload.place) ?? "";
        const parts: FeedPart[] = [ev.kind === "presence.arrived" ? "Arrived at " : "Left ", target, "."];
        pushEntry(mem, { tick, time: clock, kind: "action", label: "Did", text: feedText(parts), parts });
      } else if (ev.kind === "road.accident" && seesIncident(fa?.at, ev.payload.value)) {
        const minute = incidentMinute(ev.payload.value);
        pushEntry(mem, { tick: ev.payload.tick ?? tick, time: minute === undefined ? clock : timeText(minute),
          kind: "perception", label: "Saw", text: ev.payload.content || "Traffic accident" });
      } else if (ev.kind === "navigation.closed" && fa?.to) {
        const road = input.settings.roadLabels?.[ev.target ?? ""] || ev.target || "a road ahead";
        pushEntry(mem, { tick, time: clock, kind: "perception", label: "Saw", text: `${road} is closed; recalculating route.` });
      }
    }

    for (const msg of data.messages) {
      if (msg.from === person.id) {
        pushEntry(mem, { tick, time: clock, kind: "speech", label: "Said", text: msg.text, detail: msg.status !== "delivered" ? `Blocked: ${msg.reason || msg.status}` : undefined });
      } else if (msg.status === "delivered") {
        const other = msg.from === undefined ? undefined : agentsById.get(msg.from);
        if (!fa || !other || other.place === fa.place) {
          const sender = resolver.resolveActor(msg.from) ?? "Someone";
          const parts: FeedPart[] = [sender, `: “${msg.text}”`];
          pushEntry(mem, { tick, time: clock, kind: "perception", label: "Heard", text: feedText(parts), parts });
        }
      }
    }
  }

  void saveProfileHistory(project.id, tick, previous, store.agents, seq).catch(() => {});
  data.frame.sentiments = recordAgentSentiments(
    project,
    {
      tick,
      minute,
      minutesPerTick: input.minutesPerTick,
      sought: data.sought,
      weather,
      agents: data.frame.agents,
      events: data.events,
      messages: data.messages,
      anchors: input.settings.anchors,
    },
    vitalsByBody,
    sentimentMemory,
  );

  for (const fn of listeners) fn();
}

/** The moment the profile shows (the last live frame, or the replay's): its tick, clock minute and where a person is. */
export function povMoment(society: Society, personId: string): { live: boolean; replaying: boolean; tick: number; minute: number; agent: FrameAgent | undefined } {
  const frame = store.projectId === society.id ? replay ?? store.frame : null;
  return { live: !!frame, replaying: !!replay && frame === replay, tick: frame?.frame.tick ?? 0, agent: frame?.frame.agents.find((a) => a.id === personId),
    minute: frame?.frame.daylight?.minute ?? frame?.localMinute ?? society.liveSession?.startMinute ?? 540 };
}

/** Every entry this browser keeps for one person (up to POV_KEEP, newest first), up to the frame shown. The live view
 * shows the latest 60; What changed? reads them all, so a saved moment keeps its records while the run goes on. */
export function povRecords(society: Society, personId: string): readonly PovEntry[] {
  const frame = store.projectId === society.id ? replay ?? store.frame : null;
  const entries = store.projectId === society.id ? store.agents.get(personId)?.entries ?? [] : [];
  return frame ? entries.filter((entry) => entry.tick <= frame.frame.tick) : entries;
}

export function getAgentPov(society: Society, person: Person): AgentPovSnapshot {
  const frame = store.projectId === society.id ? replay ?? store.frame : null;
  const input = store.projectId === society.id ? store.input : null;
  const mem = store.projectId === society.id ? store.agents.get(person.id) : undefined;
  const fa = frame?.frame.agents.find((a) => a.id === person.id);
  const resolver = createMentionResolver(society, {
    places: input?.places, anchors: input?.settings.anchors, unmapped: input?.settings.unmapped,
    cohortIds: input?.cohortIds, liveAgentIds: new Set(frame?.frame.agents.map((a) => a.id)),
  });
  const { activity, mode, place } = describeActivity(fa, input, resolver);
  const minute = frame?.frame.daylight?.minute ?? frame?.localMinute ?? society.liveSession?.startMinute ?? 540;
  const clock = timeText(minute);
  const weather = frame?.frame.weather ? weatherText(frame.frame.weather, frame.frame.daylight?.phase) : "Clear";

  const nearbyAgents = frame && fa?.place
    ? frame.frame.agents.filter((a) => a.id !== person.id && a.place && a.place === fa.place)
    : [];
  const nearby = nearbyAgents.map((a) => society.people.find((p) => p.id === a.id)?.name || a.id);
  const nearbyParts: FeedPart[] = nearbyAgents.slice(0, 3).flatMap((a, i): FeedPart[] => {
    const part = resolver.resolveActor(a.id) ?? a.id;
    return i === 0 ? [part] : [", ", part];
  });

  const bodyId = bodyIdFor(society, person);
  const vitalsRecord = getAllAgentVitals(society, frame ? toNeedsFrame(frame) : null, input?.settings.anchors).get(bodyId);
  const waitingTransit = Boolean(fa && isWaitingTransit(fa));
  const inTransit = Boolean(fa?.to && (fa.progress ?? 1) < 0.99);
  const needs = vitalsRecord?.needs ?? computeBodyNeeds({
    society, bodyId, tick: frame?.frame.tick ?? 0, minute, weather: frame?.frame.weather, agent: fa,
    placeId: fa?.place || fa?.from, anchors: input?.settings.anchors, nearbyCount: nearby.length,
    waitingTransit, inTransit, mode,
  });
  const { rain } = resolveWeatherSignals(frame?.frame.weather);
  const exposedToRain = vitalsRecord?.exposedToRain ?? isExposedToRain({ weather: frame?.frame.weather, waitingTransit, inTransit, mode });
  const utility = evaluateAgentUtility(needs, {
    minute, exposedToRain, rain, waitingTransit, nearbyCount: nearby.length, goal: person.goal, role: person.role,
  }).top;

  let mood = "Focused";
  if (mem && (replay ? mem.waits.some(wait => wait.start <= frame!.frame.tick && frame!.frame.tick < wait.end) : mem.waitTicks >= 3)) mood = "Impatient";
  else if (frame?.frame.weather && frame.frame.weather.rain >= 0.35 && fa?.to) mood = "Hurried";
  else if (frame && needs.mood < 35) mood = "Drained";
  else if (frame && needs.mood < 52) mood = "Tense";
  else if (nearby.length > 0) mood = "Engaged";
  else if (frame && needs.mood >= 78) mood = "Upbeat";
  else if (!frame) mood = "Ready";

  const desire = utility.id !== "pursue_goal" && utility.score >= 58
    ? utility.desire
    : person.goal || "";

  const connections = availableConnections(society, person);
  const tools = connections.map((c) => ({ name: c.name, summary: c.tools?.join(" · ") || "All server tools" }));

  const feed: PovEntry[] = (mem?.entries ?? []).filter((entry) => !frame || entry.tick <= frame.frame.tick).slice(0, 60);
  if (!feed.length) {
    if (person.goal) feed.push({ id: "init-desire", tick: 0, time: clock, kind: "feeling", label: "Wants", text: person.goal });
    if (person.instructions) feed.push({ id: "init-thought", tick: 0, time: clock, kind: "thought", label: "Mindset", text: person.instructions });
    for (const t of tools) feed.push({ id: "init-tool-" + t.name, tick: 0, time: clock, kind: "tool", label: "Tool", text: `${t.name} connected`, detail: t.summary });
  }

  return { live: Boolean(frame), agent: fa, tick: frame?.frame.tick ?? 0, time: clock, weather, place, activity, mode, mood, desire, needs, utility, nearby, nearbyParts, tools, feed };
}
