// Bridges published live-session frames, body vitals and session events into per-agent sentiments.
// Reads only what the session publishes (vitals, transit/group state, weather, messages and events),
// so it works identically for rule-based, stochastic and LLM minds.
import type { Society } from "@noopolis/model";
import type { FrameAgent, LiveWeather, SimEvent } from "../../simulation/live/index.ts";
import {
  createSentimentTracker,
  type LiveAgentSentiment,
  type SentimentEventSignals,
  type SentimentTrackerInput,
} from "../../worlds/contract/index.ts";
import { bodyIdFor, classifyPlace, resolveWeatherSignals, type BodyVitalsRecord } from "./agent-needs.ts";

export interface SentimentMessageLike {
  readonly from: string;
  readonly to?: string | undefined;
  readonly status: string;
}

export interface SentimentFrameContext {
  readonly tick: number;
  readonly minute: number;
  readonly minutesPerTick?: number | undefined;
  readonly sought?: boolean | undefined;
  readonly weather?: LiveWeather | undefined;
  readonly agents: readonly FrameAgent[];
  readonly events: readonly SimEvent[];
  readonly messages: readonly SentimentMessageLike[];
  readonly anchors?: Record<string, string> | undefined;
}

export interface SentimentMemoryLike {
  readonly waitTicks: number;
  readonly hadLongWait: boolean;
}

interface PersonClockMemory {
  dayIndex: number;
  minuteOfDay: number;
  spentToday: number;
  earnedToday: number;
  rainExposure: number;
}

const SLEEP_START = 22 * 60 + 30;
const SLEEP_END = 6 * 60 + 30;
const WAITING_STAGES = new Set(["waiting", "wait", "boarding", "board", "stop"]);
const isWaitingTransit = (fa: FrameAgent | undefined): boolean =>
  Boolean(fa?.awaitingEntry || (fa?.stage && WAITING_STAGES.has(fa.stage.toLowerCase())));

function wakeOffsetMinutes(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) % 24;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
// Shared clock-step helpers mirroring agent-needs.ts so synchronized clock flips never fire city-wide bubbles.
const workBucket = (m: number): number => Math.floor(clamp01((m - 480) / 570) * 9) * 4;
const routineSpendCrossed = (prevM: number, curM: number): number =>
  (prevM < 750 && curM >= 750 ? 8 : 0) + (prevM < 1110 && curM >= 1110 ? 6 : 0);

const tracker = createSentimentTracker();
const personClock = new Map<string, PersonClockMemory>();
let activeProjectId = "";
let lastSeenTick = -1;

export function resetAgentSentiments(): void {
  activeProjectId = "";
  lastSeenTick = -1;
  personClock.clear();
  tracker.reset();
}

export function recordAgentSentiments(
  project: Society,
  ctx: SentimentFrameContext,
  vitalsByBody: ReadonlyMap<string, BodyVitalsRecord>,
  memoryByPerson: ReadonlyMap<string, SentimentMemoryLike>,
): Readonly<Record<string, LiveAgentSentiment>> {
  if (activeProjectId !== project.id || ctx.tick === 0 || ctx.sought || ctx.tick < lastSeenTick) {
    activeProjectId = project.id;
    personClock.clear();
    tracker.reset();
  }
  lastSeenTick = ctx.tick;

  const agentsById = new Map<string, FrameAgent>();
  const placeOccupancy = new Map<string, number>();
  for (const agent of ctx.agents) {
    if (!agentsById.has(agent.id)) agentsById.set(agent.id, agent);
    const inTransit = Boolean(agent.to && (agent.progress ?? 1) < 0.99);
    if (!inTransit && agent.place) {
      placeOccupancy.set(agent.place, (placeOccupancy.get(agent.place) ?? 0) + 1);
    }
  }

  const { rain } = resolveWeatherSignals(ctx.weather);
  const minuteOfDay = ((ctx.minute % 1440) + 1440) % 1440;
  const dayIndex = Math.max(0, Math.floor(ctx.minute / 1440));

  let anyRoadClosed = false;
  const arrivedPlaces = new Map<string, string>();
  const dmActors = new Set<string>();
  for (const ev of ctx.events) {
    if (ev.kind === "navigation.closed") {
      anyRoadClosed = true;
    } else if (ev.kind === "presence.arrived" && ev.actor) {
      const placeId = ev.target ?? ev.payload.place;
      if (placeId) arrivedPlaces.set(ev.actor, placeId);
    } else if (ev.kind === "world.dm" || ev.kind === "world.message") {
      if (ev.actor && ev.actor !== "@world") dmActors.add(ev.actor);
      if (ev.target) dmActors.add(ev.target);
    }
  }

  // Only genuine participants (sender, explicit recipient, DM endpoints, or agents co-located at a known place).
  const spokeOrHeard = new Set<string>(dmActors);
  const blockedSenders = new Set<string>();
  const deliveredSenderPlaces = new Set<string>();
  for (const msg of ctx.messages) {
    if (msg.status !== "delivered") {
      blockedSenders.add(msg.from);
      continue;
    }
    spokeOrHeard.add(msg.from);
    if (msg.to) spokeOrHeard.add(msg.to);
    const sender = agentsById.get(msg.from);
    if (sender?.place && !(sender.to && (sender.progress ?? 1) < 0.99)) {
      deliveredSenderPlaces.add(sender.place);
    }
  }

  const inputs = new Map<string, SentimentTrackerInput>();
  const personToBody = new Map<string, string>();
  for (const person of project.people) {
    const bodyId = bodyIdFor(project, person);
    const bodyRecord = vitalsByBody.get(bodyId);
    if (!bodyRecord) continue;
    personToBody.set(person.id, bodyId);

    const fa = agentsById.get(person.id) ?? agentsById.get(bodyId);
    const mem = memoryByPerson.get(person.id);
    const inTransit = Boolean(fa?.to && (fa.progress ?? 1) < 0.99);
    const waitingTransit = isWaitingTransit(fa);
    const currentPlace = classifyPlace(project, fa?.place || fa?.from, ctx.anchors);
    const wakeMin = SLEEP_END + wakeOffsetMinutes(person.id);
    const sleepHour = minuteOfDay >= SLEEP_START || minuteOfDay < wakeMin;
    const sleeping = sleepHour && !inTransit && !waitingTransit && currentPlace.isHome;
    const nearbyCount = !inTransit && fa?.place ? Math.max(0, (placeOccupancy.get(fa.place) ?? 1) - 1) : 0;

    const prevClock = personClock.get(person.id);
    const rainExposure = bodyRecord.exposedToRain && rain >= 0.25 ? (prevClock?.rainExposure ?? 0) + 1 : 0;

    const spentToday = bodyRecord.needs.spentToday ?? 0;
    const earnedToday = bodyRecord.needs.earnedToday ?? 0;
    const sameDay = Boolean(
      prevClock &&
      !ctx.sought &&
      prevClock.dayIndex === dayIndex &&
      minuteOfDay >= prevClock.minuteOfDay,
    );

    let bought = false;
    let earned = false;
    if (sameDay && prevClock) {
      const liveSpend = spentToday - prevClock.spentToday - routineSpendCrossed(prevClock.minuteOfDay, minuteOfDay);
      bought = !sleeping && liveSpend > 0.5 && (currentPlace.isCafe || currentPlace.isFood || currentPlace.isShop || inTransit);

      const syncEarned = Math.max(0, workBucket(minuteOfDay) - workBucket(prevClock.minuteOfDay));
      const individualEarned = earnedToday - prevClock.earnedToday - syncEarned;
      earned = !sleeping && individualEarned > 0.5;
    }

    personClock.set(person.id, { dayIndex, minuteOfDay, spentToday, earnedToday, rainExposure });

    const conversation =
      !sleeping &&
      (spokeOrHeard.has(person.id) ||
        Boolean(!inTransit && fa?.place && deliveredSenderPlaces.has(fa.place)));
    const arrivedPlaceId = arrivedPlaces.get(person.id);
    const arrivedClass = arrivedPlaceId ? classifyPlace(project, arrivedPlaceId, ctx.anchors) : undefined;
    const arrivedSocial = Boolean(arrivedClass && (arrivedClass.isFood || arrivedClass.isSocialVenue || arrivedClass.isCafe));
    const arrivedLate = Boolean(
      arrivedClass && ((arrivedClass.isWork && minuteOfDay >= 550 && minuteOfDay <= 720) || mem?.hadLongWait),
    );

    const signals: SentimentEventSignals = {
      agentId: person.id,
      sleeping,
      waitTicks: mem?.waitTicks ?? (waitingTransit ? 1 : 0),
      waitingTransit,
      exposedToRain: bodyRecord.exposedToRain,
      rain,
      rainExposure,
      nearbyCount,
      conversation,
      partyTrip: !sleeping && Boolean(fa?.group && inTransit),
      bought,
      earned,
      arrivedLate,
      arrivedSocial,
      roadClosed: anyRoadClosed && inTransit,
      actionBlocked: blockedSenders.has(person.id),
    };

    inputs.set(person.id, { vitals: bodyRecord.needs, signals });
  }

  const byPerson = tracker.update(ctx.tick, inputs, {
    sought: ctx.sought,
    minute: ctx.minute,
    minutesPerTick: ctx.minutesPerTick,
  });
  const out: Record<string, LiveAgentSentiment> = { ...byPerson };
  for (const [personId, entry] of Object.entries(byPerson)) {
    const bodyId = personToBody.get(personId);
    if (bodyId && !(bodyId in out)) out[bodyId] = entry;
  }
  return out;
}
