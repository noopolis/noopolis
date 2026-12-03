// Live Agent POV (BDI cognitive stream) store: turns each tick's live world frame, room messages,
// weather, transit waits, road closures and tool bindings into a per-agent stream of perceptions,
// feelings/desires, inner monologue, outer speech, physical actions and tool calls.
import { availableConnections, scopes, type GitResource, type Person, type Society } from "@noopolis/model";
import type { FrameAgent } from "../../simulation/live/index.ts";
import { timeText, weatherText, type FrameReply } from "../timeline/live-log.ts";
import {
  createAgentNeedsState,
  evaluateAgentUtility,
  isExposedToRain,
  resolveWeatherSignals,
  stepAgentNeeds,
  type AgentNeedsSnapshot,
  type AgentNeedsState,
  type UtilityDecision,
} from "./agent-needs.ts";

export type PovKind = "perception" | "feeling" | "thought" | "speech" | "action" | "tool";

export interface PovEntry {
  id: string;
  tick: number;
  time: string;
  kind: PovKind;
  label: string;
  text: string;
  detail?: string | undefined;
}

export interface AgentPovSnapshot {
  live: boolean;
  tick: number;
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
  tools: { name: string; summary: string }[];
  repos: GitResource[];
  feed: PovEntry[];
}

interface AgentMemoryState {
  lastStageKey: string;
  waitTicks: number;
  lastRainNoted: boolean;
  lastUtilityId: string;
  lowEnergyNoted: boolean;
  highHungerNoted: boolean;
  earnNotes: number;
  needs: AgentNeedsState;
  entries: PovEntry[];
}

export interface PovInput {
  places: Record<string, unknown>;
  settings: { roadLabels?: Record<string, string> | undefined };
}

interface LiveStoreState {
  projectId: string;
  frame: FrameReply | null;
  input: PovInput | null;
  agents: Map<string, AgentMemoryState>;
}

const store: LiveStoreState = { projectId: "", frame: null, input: null, agents: new Map() };
const listeners = new Set<() => void>();
let seq = 0;

export function subscribeAgentPov(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function resetAgentPov(): void {
  store.projectId = "";
  store.frame = null;
  store.input = null;
  store.agents.clear();
  for (const fn of listeners) fn();
}

const placeName = (input: PovInput | null, id: string | undefined): string => {
  if (!id) return "";
  const raw = input?.places?.[id];
  if (typeof raw === "object" && raw !== null && "label" in raw && typeof raw.label === "string") return raw.label;
  return id.replace(/^place[-_]?/i, "").replace(/[-_]+/g, " ");
};

const isWaitingTransit = (fa: FrameAgent): boolean =>
  Boolean(fa.stage && /wait|board|stop/i.test(fa.stage)) || Boolean(fa.awaitingEntry);

const describeActivity = (fa: FrameAgent | undefined, input: PovInput | null): { activity: string; mode: string; place: string } => {
  if (!fa) return { activity: "Standing by", mode: "Idle", place: "Starting location" };
  const dest = placeName(input, fa.to);
  const here = placeName(input, fa.place || fa.from);
  const mode = fa.mode || (fa.footMoving ? "Walk" : "Idle");
  if (isWaitingTransit(fa)) {
    const line = fa.service ? ` (${fa.service})` : "";
    return { activity: `Waiting for transit${line}${dest ? " to " + dest : ""}`, mode, place: here || "Transit stop" };
  }
  if (fa.to && (fa.progress ?? 1) < 0.99) {
    const verb = mode === "Car" ? "Driving" : mode === "Bus" ? "Riding the bus" : mode === "Train" ? "Riding the train" : mode === "Bicycle" ? "Cycling" : "Walking";
    return { activity: `${verb} to ${dest || "destination"}`, mode, place: here || "In transit" };
  }
  return { activity: here ? `At ${here}` : "Working", mode: "At place", place: here || "Workspace" };
};

const pushEntry = (state: AgentMemoryState, entry: Omit<PovEntry, "id">): void => {
  const prev = state.entries[0];
  if (prev && prev.kind === entry.kind && prev.text === entry.text && prev.tick === entry.tick) return;
  state.entries.unshift({ ...entry, id: `pov-${++seq}` });
  if (state.entries.length > 60) state.entries.length = 60;
};

export function recordLiveFrame(data: FrameReply, project: Society, input: PovInput): void {
  if (store.projectId !== project.id || data.frame.tick === 0) {
    store.projectId = project.id;
    store.agents.clear();
  }
  store.frame = data;
  store.input = input;

  const tick = data.frame.tick;
  const minute = data.frame.daylight?.minute ?? data.localMinute ?? 540;
  const clock = timeText(minute);
  const weather = data.frame.weather;
  const { rain } = resolveWeatherSignals(weather);
  const raining = rain >= 0.25;
  const nameOf = (id: string | undefined): string => project.people.find((p) => p.id === id)?.name || String(id || "Someone");

  for (const person of project.people) {
    let mem = store.agents.get(person.id);
    if (!mem) {
      mem = {
        lastStageKey: "",
        waitTicks: 0,
        lastRainNoted: false,
        lastUtilityId: "",
        lowEnergyNoted: false,
        highHungerNoted: false,
        earnNotes: 0,
        needs: createAgentNeedsState(person.id, minute),
        entries: [],
      };
      store.agents.set(person.id, mem);
    }
    const fa = data.frame.agents.find((a) => a.id === person.id);
    const { activity, mode, place } = describeActivity(fa, input);
    const waitingTransit = Boolean(fa && isWaitingTransit(fa));
    const inTransit = Boolean(fa?.to && (fa.progress ?? 1) < 0.99);
    const nearbyCount = fa?.place
      ? data.frame.agents.filter((a) => a.id !== person.id && a.place && a.place === fa.place).length
      : 0;

    if (waitingTransit) {
      mem.waitTicks += 1;
      if (mem.waitTicks === 3) {
        pushEntry(mem, { tick, time: clock, kind: "perception", label: "Saw", text: `Still waiting at ${place}; transit is running behind schedule.` });
        pushEntry(mem, { tick, time: clock, kind: "feeling", label: "Felt", text: "Annoyed by the delay and checking the clock." });
        pushEntry(mem, { tick, time: clock, kind: "thought", label: "Thought", text: person.goal ? `If this bus doesn't show soon, I'll fall behind on: ${person.goal}` : "This delay is eating into the morning." });
      }
    } else {
      mem.waitTicks = 0;
    }

    const step = stepAgentNeeds(mem.needs, {
      minute,
      weather,
      agent: fa,
      placeId: fa?.place || fa?.from,
      placeLabel: place,
      nearbyCount,
      waitTicks: mem.waitTicks,
      waitingTransit,
      inTransit,
      mode,
    });
    mem.needs = step.state;

    const utility = evaluateAgentUtility(mem.needs, {
      minute,
      exposedToRain: step.exposedToRain,
      rain,
      waitingTransit,
      nearbyCount,
      goal: person.goal,
      role: person.role,
    });

    const stageKey = `${activity}|${mode}`;
    if (fa && stageKey !== mem.lastStageKey) {
      mem.lastStageKey = stageKey;
      pushEntry(mem, { tick, time: clock, kind: "action", label: "Did", text: activity });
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

    if (step.budgetDelta < 0 && step.budgetReason) {
      pushEntry(mem, {
        tick,
        time: clock,
        kind: "action",
        label: "Spent",
        text: `Spent ${Math.abs(step.budgetDelta)} cr on ${step.budgetReason.toLowerCase()} (${Math.round(mem.needs.budget)} cr left).`,
      });
    } else if (step.budgetDelta > 0 && step.budgetReason) {
      mem.earnNotes += 1;
      if (mem.earnNotes === 1 || mem.earnNotes % 3 === 0) {
        pushEntry(mem, {
          tick,
          time: clock,
          kind: "perception",
          label: "Earned",
          text: `Earned +${step.budgetDelta} cr from ${step.budgetReason.toLowerCase()} (${Math.round(mem.needs.budget)} cr balance).`,
        });
      }
    }

    if (step.mealSatisfied) {
      pushEntry(mem, {
        tick,
        time: clock,
        kind: "feeling",
        label: "Felt",
        text: `Hunger eased at ${place || "home"}; energy and mood steadying.`,
      });
    }

    if (mem.needs.energy <= 25 && !mem.lowEnergyNoted) {
      mem.lowEnergyNoted = true;
      pushEntry(mem, { tick, time: clock, kind: "feeling", label: "Felt", text: `Fatigue setting in (${Math.round(mem.needs.energy)}% energy).` });
    } else if (mem.needs.energy >= 45) {
      mem.lowEnergyNoted = false;
    }

    if (mem.needs.hunger >= 75 && !mem.highHungerNoted) {
      mem.highHungerNoted = true;
      pushEntry(mem, { tick, time: clock, kind: "feeling", label: "Felt", text: `Getting hungry (${Math.round(mem.needs.hunger)}% hunger).` });
    } else if (mem.needs.hunger <= 45) {
      mem.highHungerNoted = false;
    }

    for (const ev of data.events) {
      if (ev.actor === person.id && (ev.kind === "presence.arrived" || ev.kind === "presence.left")) {
        const target = placeName(input, ev.target);
        pushEntry(mem, {
          tick,
          time: clock,
          kind: "action",
          label: "Did",
          text: ev.kind === "presence.arrived" ? `Arrived at ${target}.` : `Left ${target}.`,
        });
      } else if (ev.kind === "navigation.closed" && fa?.to) {
        const road = input.settings.roadLabels?.[ev.target ?? ""] || ev.target || "a road ahead";
        pushEntry(mem, { tick, time: clock, kind: "perception", label: "Saw", text: `${road} is closed; recalculating route.` });
      }
    }

    for (const msg of data.messages) {
      if (msg.from === person.id) {
        pushEntry(mem, {
          tick,
          time: clock,
          kind: "speech",
          label: "Said",
          text: msg.text,
          detail: msg.status !== "delivered" ? `Blocked: ${msg.reason || msg.status}` : undefined,
        });
      } else if (msg.status === "delivered") {
        const other = data.frame.agents.find((a) => a.id === msg.from);
        if (!fa || !other || other.place === fa.place) {
          pushEntry(mem, { tick, time: clock, kind: "perception", label: "Heard", text: `${nameOf(msg.from)}: “${msg.text}”` });
        }
      }
    }
  }

  for (const fn of listeners) fn();
}

export function getAgentPov(society: Society, person: Person): AgentPovSnapshot {
  const frame = store.projectId === society.id ? store.frame : null;
  const input = store.projectId === society.id ? store.input : null;
  const mem = store.projectId === society.id ? store.agents.get(person.id) : undefined;
  const fa = frame?.frame.agents.find((a) => a.id === person.id);
  const { activity, mode, place } = describeActivity(fa, input);
  const minute = frame?.frame.daylight?.minute ?? frame?.localMinute ?? society.liveSession?.startMinute ?? 540;
  const clock = timeText(minute);
  const weather = frame?.frame.weather ? weatherText(frame.frame.weather, frame.frame.daylight?.phase) : "Clear";

  const nearby = frame && fa?.place
    ? frame.frame.agents
      .filter((a) => a.id !== person.id && a.place && a.place === fa.place)
      .map((a) => society.people.find((p) => p.id === a.id)?.name || a.id)
    : [];

  const needsState = mem?.needs ?? createAgentNeedsState(person.id, minute);
  const needs: AgentNeedsSnapshot = {
    energy: needsState.energy,
    hunger: needsState.hunger,
    social: needsState.social,
    mood: needsState.mood,
    budget: needsState.budget,
    dailyAllowance: needsState.dailyAllowance,
    earnedToday: needsState.earnedToday,
    spentToday: needsState.spentToday,
  };
  const waitingTransit = Boolean(fa && isWaitingTransit(fa));
  const inTransit = Boolean(fa?.to && (fa.progress ?? 1) < 0.99);
  const { rain } = resolveWeatherSignals(frame?.frame.weather);
  const exposedToRain = isExposedToRain({
    minute,
    weather: frame?.frame.weather,
    agent: fa,
    placeId: fa?.place || fa?.from,
    placeLabel: place,
    nearbyCount: nearby.length,
    waitTicks: mem?.waitTicks ?? 0,
    waitingTransit,
    inTransit,
    mode,
  });
  const utility = evaluateAgentUtility(needs, {
    minute,
    exposedToRain,
    rain,
    waitingTransit,
    nearbyCount: nearby.length,
    goal: person.goal,
    role: person.role,
  }).top;

  let mood = "Focused";
  if (mem && mem.waitTicks >= 3) mood = "Impatient";
  else if (frame?.frame.weather && frame.frame.weather.rain >= 0.35 && fa?.to) mood = "Hurried";
  else if (frame && needs.mood < 35) mood = "Drained";
  else if (frame && needs.mood < 52) mood = "Tense";
  else if (nearby.length > 0) mood = "Engaged";
  else if (frame && needs.mood >= 78) mood = "Upbeat";
  else if (!frame) mood = "Ready";

  const desire = utility.id !== "pursue_goal" && utility.score >= 58
    ? utility.desire
    : person.goal || person.role || "Carry out assigned role";

  const connections = availableConnections(society, person);
  const tools = connections.map((c) => ({
    name: c.name,
    summary: c.tools?.join(" · ") || "All server tools",
  }));
  const repos = scopes(society, person).flatMap((g) => g.resources || []);

  const feed: PovEntry[] = [...(mem?.entries || [])];
  if (!feed.length) {
    if (person.goal) {
      feed.push({ id: "init-desire", tick: 0, time: clock, kind: "feeling", label: "Wants", text: person.goal });
    }
    if (person.instructions) {
      feed.push({ id: "init-thought", tick: 0, time: clock, kind: "thought", label: "Mindset", text: person.instructions });
    }
    for (const t of tools) {
      feed.push({ id: "init-tool-" + t.name, tick: 0, time: clock, kind: "tool", label: "Tool", text: `${t.name} connected`, detail: t.summary });
    }
    for (const r of repos) {
      feed.push({ id: "init-repo-" + r.id, tick: 0, time: clock, kind: "tool", label: "Repo", text: `${r.name} mounted at ${r.mount}`, detail: r.harness?.test ? `Test: ${r.harness.test}` : r.url });
    }
  }

  return {
    live: Boolean(frame),
    tick: frame?.frame.tick ?? 0,
    time: clock,
    weather,
    place,
    activity,
    mode,
    mood,
    desire,
    needs,
    utility,
    nearby,
    tools,
    repos,
    feed,
  };
}
