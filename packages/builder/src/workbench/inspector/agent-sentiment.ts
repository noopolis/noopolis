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
  readonly status: string;
}

export interface SentimentFrameContext {
  readonly tick: number;
  readonly minute: number;
  readonly sought?: boolean | undefined;
  readonly weather?: LiveWeather | undefined;
  readonly agents: readonly FrameAgent[];
  readonly events: readonly SimEvent[];
  readonly messages: readonly SentimentMessageLike[];
  readonly anchors?: Record<string, string> | undefined;
}

export interface SentimentMemoryLike {
  readonly waitTicks: number;
  readonly budgetDelta: number;
  readonly hadLongWait: boolean;
}

const WAITING_STAGES = new Set(["waiting", "wait", "boarding", "board", "stop"]);
const isWaitingTransit = (fa: FrameAgent | undefined): boolean =>
  Boolean(fa?.awaitingEntry || (fa?.stage && WAITING_STAGES.has(fa.stage.toLowerCase())));

const tracker = createSentimentTracker();
let activeProjectId = "";

export function resetAgentSentiments(): void {
  activeProjectId = "";
  tracker.reset();
}

export function recordAgentSentiments(
  project: Society,
  ctx: SentimentFrameContext,
  vitalsByBody: ReadonlyMap<string, BodyVitalsRecord>,
  memoryByPerson: ReadonlyMap<string, SentimentMemoryLike>,
): Readonly<Record<string, LiveAgentSentiment>> {
  if (activeProjectId !== project.id) {
    activeProjectId = project.id;
    tracker.reset();
  }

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

  const spokeOrHeard = new Set<string>(dmActors);
  const blockedSenders = new Set<string>();
  const deliveredSenderPlaces = new Set<string>();
  let anyGlobalDelivered = false;
  for (const msg of ctx.messages) {
    if (msg.status !== "delivered") {
      blockedSenders.add(msg.from);
      continue;
    }
    spokeOrHeard.add(msg.from);
    const sender = agentsById.get(msg.from);
    if (sender?.place) deliveredSenderPlaces.add(sender.place);
    else anyGlobalDelivered = true;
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
    const nearbyCount = !inTransit && fa?.place ? Math.max(0, (placeOccupancy.get(fa.place) ?? 1) - 1) : 0;
    const conversation =
      spokeOrHeard.has(person.id) ||
      anyGlobalDelivered ||
      Boolean(fa?.place && deliveredSenderPlaces.has(fa.place));
    const arrivedPlaceId = arrivedPlaces.get(person.id);
    const arrivedClass = arrivedPlaceId ? classifyPlace(project, arrivedPlaceId, ctx.anchors) : undefined;
    const arrivedSocial = Boolean(arrivedClass && (arrivedClass.isFood || arrivedClass.isSocialVenue || arrivedClass.isCafe));
    const arrivedLate = Boolean(
      arrivedClass && ((arrivedClass.isWork && minuteOfDay >= 550 && minuteOfDay <= 720) || mem?.hadLongWait),
    );
    const budgetDelta = mem?.budgetDelta ?? 0;

    const signals: SentimentEventSignals = {
      waitTicks: mem?.waitTicks ?? (waitingTransit ? 1 : 0),
      waitingTransit,
      exposedToRain: bodyRecord.exposedToRain,
      rain,
      nearbyCount,
      conversation,
      partyTrip: Boolean(fa?.group && inTransit),
      bought: !ctx.sought && budgetDelta < 0,
      earned: !ctx.sought && budgetDelta > 0,
      arrivedLate,
      arrivedSocial,
      roadClosed: anyRoadClosed && inTransit,
      actionBlocked: blockedSenders.has(person.id),
    };

    inputs.set(person.id, { vitals: bodyRecord.needs, signals });
  }

  const byPerson = tracker.update(ctx.tick, inputs, { sought: ctx.sought });
  const out: Record<string, LiveAgentSentiment> = { ...byPerson };
  for (const [personId, entry] of Object.entries(byPerson)) {
    const bodyId = personToBody.get(personId);
    if (bodyId && !(bodyId in out)) out[bodyId] = entry;
  }
  return out;
}
