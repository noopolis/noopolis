// Pure, DOM-free sentiment timeline tracker and frame derivation.
// Works identically for deterministic rules, stochastic schedules and LLM minds because it reads only
// what the session publishes (LiveAgentVitals, agent transit/group state, weather, and session events).
// Crowd members without vitals never receive invented feelings.

import {
  evaluateSentiment,
  type AgentSentiment,
  type LiveAgentSentiment,
  type SentimentEventSignals,
  type SentimentVitalsLike,
} from "./live-sentiment-rules.js";

export {
  ALL_SENTIMENTS,
  SENTIMENT_META,
  evaluateSentiment,
  isAgentSentiment,
  rainAnnoyanceThreshold,
  type AgentSentiment,
  type EvaluatedSentiment,
  type LiveAgentSentiment,
  type SentimentEventSignals,
  type SentimentMeta,
  type SentimentVitalsLike,
} from "./live-sentiment-rules.js";

export interface SentimentTrackerInput {
  readonly vitals: SentimentVitalsLike | undefined;
  readonly signals: SentimentEventSignals;
}

export interface SentimentTrackerOptions {
  readonly sought?: boolean | undefined;
  readonly minute?: number | undefined;
  readonly minutesPerTick?: number | undefined;
}

export interface SentimentTracker {
  update(
    tick: number,
    inputs: ReadonlyMap<string, SentimentTrackerInput>,
    options?: SentimentTrackerOptions,
  ): Readonly<Record<string, LiveAgentSentiment>>;
  reset(): void;
}

// Time-based hysteresis and display timings in simulation minutes so both 1x and 60x playback read calmly.
// At 5 s/tick (12 ticks/min): 3.5 sim min = 42 ticks (~3.5 s at 60x); 36 sim min cooldown (~36 s at 60x).
export const DEFAULT_MINUTES_PER_TICK = 1 / 12;
export const SENTIMENT_MIN_DWELL_MINUTES = 0.75;
export const SENTIMENT_BUBBLE_WINDOW_MINUTES = 3.5;
export const SENTIMENT_STRONG_COOLDOWN_MINUTES = 36;
export const DEFAULT_BASELINE_MOOD = 75;

const WAITING_STAGES = new Set(["waiting", "wait", "boarding", "board", "stop"]);
const SHELTERED_MODES = new Set(["car", "bus", "train", "subway", "tram", "van", "taxi", "carriage", "drive", "rail"]);

interface TrackedAgentState {
  sentiment: AgentSentiment | null;
  intensity: "moderate" | "strong";
  reason: string;
  enteredAtMinute: number;
  changedAtTick: number;
  changedAtMinute: number;
  untilTick: number;
  untilMinute: number;
  baselineMood: number;
  lastEventReason: string;
}

export function createSentimentTracker(): SentimentTracker {
  const states = new Map<string, TrackedAgentState>();
  let lastTick = -1;
  let lastMinute = -1;

  function reset(): void {
    states.clear();
    lastTick = -1;
    lastMinute = -1;
  }

  function update(
    tick: number,
    inputs: ReadonlyMap<string, SentimentTrackerInput>,
    options?: SentimentTrackerOptions,
  ): Readonly<Record<string, LiveAgentSentiment>> {
    const mpt = options?.minutesPerTick && options.minutesPerTick > 0 ? options.minutesPerTick : DEFAULT_MINUTES_PER_TICK;
    const simMinute = options?.minute !== undefined && Number.isFinite(options.minute)
      ? options.minute
      : tick * mpt;
    if (tick === 0 || options?.sought || tick < lastTick) {
      states.clear();
      lastMinute = simMinute;
    }
    const deltaMinutes = lastTick >= 0 ? Math.max(0, simMinute - lastMinute) : 0;
    lastTick = tick;
    lastMinute = simMinute;

    const windowTicks = Math.max(1, Math.round(SENTIMENT_BUBBLE_WINDOW_MINUTES / mpt));
    const out: Record<string, LiveAgentSentiment> = {};

    for (const [id, { vitals, signals }] of inputs) {
      if (!vitals) {
        states.delete(id);
        continue;
      }
      const prev = states.get(id);
      // Seed baseline on first sight and track it through sleep so waking up never triggers a fake surge.
      const baselineMood = prev ? prev.baselineMood : vitals.mood;
      const emaAlpha = signals.sleeping
        ? 0.25
        : deltaMinutes > 0 ? Math.min(0.25, deltaMinutes * 0.014) : 0;
      const nextBaseline = baselineMood + (vitals.mood - baselineMood) * emaAlpha;

      const enrichedSignals: SentimentEventSignals = {
        ...signals,
        agentId: signals.agentId ?? id,
        baselineMood,
      };
      const candidate = evaluateSentiment(vitals, enrichedSignals, prev?.sentiment ?? null);
      if (!candidate) {
        states.set(id, {
          sentiment: null,
          intensity: "moderate",
          reason: "",
          enteredAtMinute: simMinute,
          changedAtTick: prev?.changedAtTick ?? tick,
          changedAtMinute: prev?.changedAtMinute ?? simMinute,
          untilTick: prev?.untilTick ?? tick,
          untilMinute: prev?.untilMinute ?? simMinute,
          baselineMood: nextBaseline,
          lastEventReason: "",
        });
        continue;
      }

      // Suppress rapid switches between two non-event moderate states inside the minimum dwell window.
      let chosen = candidate;
      if (
        prev?.sentiment &&
        candidate.sentiment !== prev.sentiment &&
        !candidate.eventDriven &&
        candidate.intensity !== "strong" &&
        simMinute - prev.enteredAtMinute < SENTIMENT_MIN_DWELL_MINUTES
      ) {
        const prevHold = evaluateSentiment(vitals, { agentId: id, baselineMood, sleeping: signals.sleeping, nearbyCount: signals.nearbyCount }, prev.sentiment);
        if (prevHold && prevHold.sentiment === prev.sentiment) chosen = prevHold;
      }

      if (!prev || prev.sentiment !== chosen.sentiment) {
        const next: TrackedAgentState = {
          sentiment: chosen.sentiment,
          intensity: chosen.intensity,
          reason: chosen.reason,
          enteredAtMinute: simMinute,
          changedAtTick: tick,
          changedAtMinute: simMinute,
          untilTick: tick + windowTicks,
          untilMinute: simMinute + SENTIMENT_BUBBLE_WINDOW_MINUTES,
          baselineMood: nextBaseline,
          lastEventReason: chosen.eventDriven ? chosen.reason : "",
        };
        states.set(id, next);
        out[id] = {
          sentiment: chosen.sentiment,
          visible: true,
          changedAtTick: next.changedAtTick,
          untilTick: next.untilTick,
          intensity: next.intensity,
          reason: next.reason,
        };
        continue;
      }

      // Same sentiment persisted: refresh only on a distinct new event or after the time-based strong cooldown.
      let changedAtTick = prev.changedAtTick;
      let changedAtMinute = prev.changedAtMinute;
      let untilTick = prev.untilTick;
      let untilMinute = prev.untilMinute;
      const freshEvent = chosen.eventDriven && chosen.reason !== prev.lastEventReason;
      const cooldownElapsed =
        chosen.intensity === "strong" &&
        !signals.sleeping &&
        simMinute >= prev.untilMinute + SENTIMENT_STRONG_COOLDOWN_MINUTES;

      if ((freshEvent || cooldownElapsed) && tick > prev.changedAtTick) {
        changedAtTick = tick;
        changedAtMinute = simMinute;
        untilTick = tick + windowTicks;
        untilMinute = simMinute + SENTIMENT_BUBBLE_WINDOW_MINUTES;
      }

      const next: TrackedAgentState = {
        sentiment: prev.sentiment,
        intensity: chosen.intensity,
        reason: chosen.reason,
        enteredAtMinute: prev.enteredAtMinute,
        changedAtTick,
        changedAtMinute,
        untilTick,
        untilMinute,
        baselineMood: nextBaseline,
        lastEventReason: chosen.eventDriven ? chosen.reason : "",
      };
      states.set(id, next);
      out[id] = {
        sentiment: chosen.sentiment,
        visible: simMinute <= next.untilMinute,
        changedAtTick: next.changedAtTick,
        untilTick: next.untilTick,
        intensity: next.intensity,
        reason: next.reason,
      };
    }

    for (const id of states.keys()) {
      if (!inputs.has(id)) states.delete(id);
    }
    return out;
  }

  return { update, reset };
}

export interface SentimentFrameLike {
  readonly tick: number;
  readonly localMinute?: number | undefined;
  readonly daylight?: { readonly minute: number } | undefined;
  readonly agents: readonly {
    readonly id: string;
    readonly moving: boolean;
    readonly place?: string | undefined;
    readonly mode?: string | undefined;
    readonly stage?: string | undefined;
    readonly group?: string | undefined;
    readonly awaitingEntry?: true | undefined;
  }[];
  readonly weather: { readonly rain: number } | null;
  readonly vitals?: Readonly<Record<string, SentimentVitalsLike>> | undefined;
  readonly sentiments?: Readonly<Record<string, LiveAgentSentiment>> | undefined;
}

/**
 * Fallback sentiment derivation for frames that carry vitals directly (e.g. standalone engine tests)
 * without pre-attached session event sentiments. Agents without vitals are always skipped.
 */
export function deriveFrameSentiments(
  frame: SentimentFrameLike | null | undefined,
  tracker: SentimentTracker,
): Readonly<Record<string, LiveAgentSentiment>> | undefined {
  if (!frame) return undefined;
  if (frame.sentiments) return frame.sentiments;
  if (!frame.vitals) return undefined;

  const occupancy = new Map<string, number>();
  for (const agent of frame.agents) {
    if (!agent.moving && agent.place) occupancy.set(agent.place, (occupancy.get(agent.place) ?? 0) + 1);
  }
  const rain = frame.weather?.rain ?? 0;
  const inputs = new Map<string, SentimentTrackerInput>();
  for (const agent of frame.agents) {
    const vitals = frame.vitals[agent.id];
    if (!vitals) continue;
    const mode = (agent.mode ?? "walk").toLowerCase();
    const waitingTransit = Boolean(agent.awaitingEntry || (agent.stage && WAITING_STAGES.has(agent.stage.toLowerCase())));
    const exposedToRain = rain >= 0.25 && (waitingTransit || (agent.moving && !SHELTERED_MODES.has(mode)));
    const nearbyCount = !agent.moving && agent.place ? Math.max(0, (occupancy.get(agent.place) ?? 1) - 1) : 0;
    inputs.set(agent.id, {
      vitals,
      signals: {
        agentId: agent.id,
        waitingTransit,
        waitTicks: waitingTransit ? 1 : 0,
        exposedToRain,
        rain,
        rainExposure: exposedToRain ? 4 : 0,
        nearbyCount,
        partyTrip: Boolean(agent.group && agent.moving),
      },
    });
  }
  if (!inputs.size) return undefined;
  const minute = frame.daylight?.minute ?? frame.localMinute;
  return tracker.update(frame.tick, inputs, minute !== undefined ? { minute } : undefined);
}
