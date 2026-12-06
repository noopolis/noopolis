// Live session record store for the Routine calendar: records per-tick arrivals, departures,
// goal outcomes (met, late, missed/gave-up), reroutes, road changes and civic law events across simulated days.
import { civicEventOf, type Person, type Society } from "@noopolis/model";
import type { FrameAgent, LiveFrame, SimEvent } from "../../simulation/live/index.ts";
import type { RecordedLawEntry, RecordedSessionEvent, RoutineSessionSnapshot } from "./routine-calendar-types.ts";

export interface RoutineFrameInput {
  frame: LiveFrame & { localMinute?: number | undefined };
  simTime: number;
  localMinute: number | undefined;
  events: readonly SimEvent[];
  sought?: boolean | undefined;
}

export interface RoutineSessionInput {
  places: Record<string, unknown>;
  minutesPerTick?: number | undefined;
  settings: {
    startMinute?: number | undefined;
    roadLabels?: Record<string, string> | undefined;
    anchors?: Record<string, string> | undefined;
  };
}

interface RoutineStore {
  projectId: string;
  lastTick: number;
  startMinute: number;
  minutesPerTick: number;
  currentMinute: number;
  currentDayIndex: number;
  agents: Map<string, FrameAgent>;
  events: RecordedSessionEvent[];
  laws: RecordedLawEntry[];
  placeLabels: Record<string, string>;
  anchors?: Record<string, string> | undefined;
  roadLabels?: Record<string, string> | undefined;
}

const MAX_RECORDED_EVENTS = 600;
const RELEVANT_EVENTS = new Set([
  "presence.arrived",
  "presence.left",
  "presence.rerouted",
  "goal.met",
  "goal.late",
  "goal.missed",
  "navigation.closed",
  "navigation.opened",
  "world.act",
  "world.dm",
  "world.message",
  "rule.fired",
]);

const store: RoutineStore = {
  projectId: "",
  lastTick: -1,
  startMinute: 540,
  minutesPerTick: 1,
  currentMinute: 540,
  currentDayIndex: 0,
  agents: new Map(),
  events: [],
  laws: [],
  placeLabels: {},
};

function extractPlaceLabels(places: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [id, raw] of Object.entries(places)) {
    if (typeof raw === "object" && raw !== null && "label" in raw && typeof raw.label === "string" && raw.label) {
      out[id] = raw.label;
    }
  }
  return out;
}

function readPayloadRecord(event: SimEvent): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (event.payload && typeof event.payload === "object") {
    for (const [k, v] of Object.entries(event.payload)) out[k] = v;
  }
  return out;
}

export function resetRoutineSession(): void {
  store.projectId = "";
  store.lastTick = -1;
  store.startMinute = 540;
  store.minutesPerTick = 1;
  store.currentMinute = 540;
  store.currentDayIndex = 0;
  store.agents.clear();
  store.events = [];
  store.laws = [];
  store.placeLabels = {};
  store.anchors = undefined;
  store.roadLabels = undefined;
}

export function recordRoutineFrame(data: RoutineFrameInput, project: Society, input: RoutineSessionInput): void {
  const tick = data.frame.tick;
  const reset = store.projectId !== project.id || tick === 0 || (!!data.sought && tick < store.lastTick) || tick < store.lastTick;
  if (reset) {
    store.projectId = project.id;
    store.events = [];
    store.laws = [];
  }
  const startMinute = input.settings.startMinute ?? project.liveSession?.startMinute ?? 540;
  const minutesPerTick = input.minutesPerTick && input.minutesPerTick > 0 ? input.minutesPerTick : 1;
  const elapsedMinutes = Number.isFinite(data.simTime) ? data.simTime / 60 : tick * minutesPerTick;
  const totalMinutes = startMinute + Math.max(0, elapsedMinutes);
  const loopDay = data.frame.loop > 0 ? data.frame.loop : 0;
  const dayIndex = Math.max(loopDay, Math.floor(totalMinutes / 1440));
  const rawMinute = data.frame.daylight?.minute ?? data.localMinute ?? (totalMinutes % 1440);
  const currentMinute = ((Math.round(rawMinute) % 1440) + 1440) % 1440;

  store.lastTick = tick;
  store.startMinute = startMinute;
  store.minutesPerTick = minutesPerTick;
  store.currentMinute = currentMinute;
  store.currentDayIndex = dayIndex;
  store.placeLabels = extractPlaceLabels(input.places);
  store.anchors = input.settings.anchors;
  store.roadLabels = input.settings.roadLabels;

  store.agents.clear();
  for (const agent of data.frame.agents) {
    if (!store.agents.has(agent.id)) store.agents.set(agent.id, agent);
  }

  for (const event of data.events) {
    if (RELEVANT_EVENTS.has(event.kind)) {
      const payload = readPayloadRecord(event);
      const eventDay = typeof payload["day"] === "number" && Number.isFinite(payload["day"])
        ? Math.max(0, Math.floor(payload["day"]))
        : dayIndex;
      store.events.push({
        tick,
        dayIndex: eventDay,
        minute: currentMinute,
        kind: event.kind,
        actor: event.actor,
        target: event.target,
        payload,
      });
    }
    const law = civicEventOf(project, event);
    if (law) {
      store.laws.push({ tick, dayIndex, minute: currentMinute, event: law });
    }
  }
  if (store.events.length > MAX_RECORDED_EVENTS) {
    store.events = store.events.slice(-MAX_RECORDED_EVENTS);
  }
}

export function getRoutineSessionSnapshot(society: Society, person: Person): RoutineSessionSnapshot | null {
  if (store.projectId !== society.id || store.lastTick < 0) return null;
  const relevantEvents = store.events.filter(
    (e) => !e.actor || e.actor === person.id || e.kind.startsWith("navigation.") || e.kind === "world.act" || e.kind === "world.message",
  );
  return {
    projectId: store.projectId,
    live: true,
    tick: store.lastTick,
    startMinute: store.startMinute,
    minutesPerTick: store.minutesPerTick,
    currentMinute: store.currentMinute,
    currentDayIndex: store.currentDayIndex,
    agent: store.agents.get(person.id),
    events: relevantEvents,
    laws: store.laws,
    placeLabels: store.placeLabels,
    anchors: store.anchors,
    roadLabels: store.roadLabels,
  };
}
