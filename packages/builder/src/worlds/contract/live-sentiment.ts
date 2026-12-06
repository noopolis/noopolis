// Pure, DOM-free mapping from published simulation state and session events to agent sentiment bubbles.
// Works identically for deterministic rules, stochastic schedules and LLM minds because it reads only
// what the session publishes (LiveAgentVitals, agent transit/group state, weather, and session events).
// Crowd members without vitals never receive invented feelings.

export type AgentSentiment =
  | "happy"
  | "love"
  | "tired"
  | "hungry"
  | "lonely"
  | "annoyed"
  | "doubtful"
  | "sad"
  | "excited";

export const ALL_SENTIMENTS: readonly AgentSentiment[] = [
  "happy",
  "love",
  "tired",
  "hungry",
  "lonely",
  "annoyed",
  "doubtful",
  "sad",
  "excited",
];

export interface SentimentMeta {
  readonly label: string;
  readonly tone: "positive" | "warm" | "negative" | "warning" | "info";
}

export const SENTIMENT_META: Readonly<Record<AgentSentiment, SentimentMeta>> = {
  happy: { label: "Happy", tone: "positive" },
  love: { label: "Warm", tone: "warm" },
  excited: { label: "Excited", tone: "positive" },
  tired: { label: "Tired", tone: "info" },
  hungry: { label: "Hungry", tone: "warning" },
  lonely: { label: "Lonely", tone: "info" },
  annoyed: { label: "Annoyed", tone: "negative" },
  doubtful: { label: "Doubtful", tone: "warning" },
  sad: { label: "Sad", tone: "negative" },
};

export interface SentimentVitalsLike {
  readonly energy: number;
  readonly hunger: number;
  readonly social: number;
  readonly mood: number;
  readonly budget?: number | undefined;
}

export interface SentimentEventSignals {
  readonly waitTicks?: number | undefined;
  readonly waitingTransit?: boolean | undefined;
  readonly exposedToRain?: boolean | undefined;
  readonly rain?: number | undefined;
  readonly nearbyCount?: number | undefined;
  readonly conversation?: boolean | undefined;
  readonly partyTrip?: boolean | undefined;
  readonly bought?: boolean | undefined;
  readonly earned?: boolean | undefined;
  readonly arrivedLate?: boolean | undefined;
  readonly roadClosed?: boolean | undefined;
  readonly actionBlocked?: boolean | undefined;
  readonly arrivedSocial?: boolean | undefined;
}

export interface EvaluatedSentiment {
  readonly sentiment: AgentSentiment;
  readonly intensity: "moderate" | "strong";
  readonly reason: string;
  readonly eventDriven: boolean;
}

export interface LiveAgentSentiment {
  readonly sentiment: AgentSentiment;
  readonly visible: boolean;
  readonly changedAtTick: number;
  readonly untilTick: number;
  readonly intensity: "moderate" | "strong";
  readonly reason: string;
}

export interface SentimentTrackerInput {
  readonly vitals: SentimentVitalsLike | undefined;
  readonly signals: SentimentEventSignals;
}

export interface SentimentTracker {
  update(
    tick: number,
    inputs: ReadonlyMap<string, SentimentTrackerInput>,
    options?: { sought?: boolean | undefined },
  ): Readonly<Record<string, LiveAgentSentiment>>;
  reset(): void;
}

// Display and hysteresis timings (in simulation ticks).
// At 1x playback (~650 ms/tick), 6 ticks is roughly 4 seconds on screen.
export const SENTIMENT_MIN_DWELL_TICKS = 3;
export const SENTIMENT_BUBBLE_WINDOW_TICKS = 6;
export const SENTIMENT_STRONG_COOLDOWN_TICKS = 14;

const WAITING_STAGES = new Set(["waiting", "wait", "boarding", "board", "stop"]);
const SHELTERED_MODES = new Set(["car", "bus", "train", "subway", "tram", "van", "taxi", "carriage", "drive", "rail"]);

export function isAgentSentiment(value: unknown): value is AgentSentiment {
  return typeof value === "string" && Object.hasOwn(SENTIMENT_META, value);
}

/**
 * Evaluates an agent's current sentiment from published vitals and recent event signals,
 * applying enter/hold hysteresis against the agent's previous sentiment so borderline vitals
 * never flicker. Returns null when vitals are absent or the agent is in a calm neutral band.
 *
 * Priority order:
 * 1. annoyed   (long transit wait >= 3 ticks, road closure, blocked action, caught in rain, low-mood transit wait)
 * 2. sad       (mood <= 44, hold <= 50)
 * 3. hungry    (hunger >= 66, hold >= 58)
 * 4. tired     (energy <= 40, hold <= 48)
 * 5. lonely    (social <= 44 while alone, hold <= 52 while alone)
 * 6. doubtful  (arrived late, tight-budget spend, early transit wait, low budget <= 22, or tense vitals)
 * 7. love      (party trip with good mood, warm conversation, or high social >= 82 + mood >= 74 with company)
 * 8. excited   (buying a treat, earning credits, or high energy >= 82 + high mood >= 80)
 * 9. happy     (conversation, arriving at a social/food spot, or high mood >= 78 with steady needs)
 */
export function evaluateSentiment(
  vitals: SentimentVitalsLike | undefined,
  signals: SentimentEventSignals = {},
  previous?: AgentSentiment | null,
): EvaluatedSentiment | null {
  if (!vitals) return null;
  const { energy, hunger, social, mood, budget } = vitals;
  if (!Number.isFinite(energy) || !Number.isFinite(hunger) || !Number.isFinite(social) || !Number.isFinite(mood)) {
    return null;
  }
  const waitTicks = signals.waitTicks ?? 0;
  const waitingTransit = Boolean(signals.waitingTransit);
  const exposedToRain = Boolean(signals.exposedToRain);
  const nearby = signals.nearbyCount ?? 0;

  // 1. Annoyed: acute friction events or sustained transit wait / rain exposure.
  if (waitTicks >= 3) {
    return { sentiment: "annoyed", intensity: "strong", reason: "Waiting long for transit", eventDriven: true };
  }
  if (signals.roadClosed) {
    return { sentiment: "annoyed", intensity: "strong", reason: "Road closed detour", eventDriven: true };
  }
  if (signals.actionBlocked) {
    return { sentiment: "annoyed", intensity: "strong", reason: "Action blocked", eventDriven: true };
  }
  if (exposedToRain && (signals.rain ?? 0.35) >= 0.25) {
    return { sentiment: "annoyed", intensity: "strong", reason: "Caught in the rain", eventDriven: true };
  }
  if (waitingTransit && mood <= (previous === "annoyed" ? 62 : 54)) {
    return { sentiment: "annoyed", intensity: "strong", reason: "Delayed in transit", eventDriven: false };
  }
  if (previous === "annoyed" && waitTicks >= 2) {
    return { sentiment: "annoyed", intensity: "strong", reason: "Still waiting for transit", eventDriven: false };
  }

  // 2. Sad: sustained low mood.
  if (mood <= (previous === "sad" ? 50 : 44)) {
    return { sentiment: "sad", intensity: mood <= 36 ? "strong" : "moderate", reason: "Low mood", eventDriven: false };
  }

  // 3. Hungry: elevated hunger need.
  if (hunger >= (previous === "hungry" ? 58 : 66)) {
    return { sentiment: "hungry", intensity: hunger >= 75 ? "strong" : "moderate", reason: "Hungry", eventDriven: false };
  }

  // 4. Tired: depleted energy.
  if (energy <= (previous === "tired" ? 48 : 40)) {
    return { sentiment: "tired", intensity: energy <= 30 ? "strong" : "moderate", reason: "Low energy", eventDriven: false };
  }

  // 5. Lonely: low social battery while alone.
  if (nearby === 0 && social <= (previous === "lonely" ? 52 : 44)) {
    return { sentiment: "lonely", intensity: social <= 34 ? "strong" : "moderate", reason: "Low social battery", eventDriven: false };
  }

  // 6. Doubtful: arriving late, budget strain, early transit wait or tense mixed vitals.
  if (signals.arrivedLate) {
    return { sentiment: "doubtful", intensity: "strong", reason: "Arrived late", eventDriven: true };
  }
  if (signals.bought && budget !== undefined && budget <= 24) {
    return { sentiment: "doubtful", intensity: "strong", reason: "Tight budget spend", eventDriven: true };
  }
  if (waitingTransit && waitTicks >= 1 && mood <= 68) {
    return { sentiment: "doubtful", intensity: "moderate", reason: "Waiting for transit", eventDriven: true };
  }
  if (budget !== undefined && budget <= (previous === "doubtful" ? 28 : 22)) {
    return { sentiment: "doubtful", intensity: budget <= 14 ? "strong" : "moderate", reason: "Low budget", eventDriven: false };
  }
  if (
    mood <= (previous === "doubtful" ? 58 : 54) &&
    (energy <= (previous === "doubtful" ? 56 : 52) || hunger >= (previous === "doubtful" ? 50 : 56))
  ) {
    return { sentiment: "doubtful", intensity: "moderate", reason: "Uneasy vitals", eventDriven: false };
  }

  // 7. Love: warm company, party trips, or high social + mood together.
  if (signals.partyTrip && mood >= 55) {
    return { sentiment: "love", intensity: "strong", reason: "Party trip", eventDriven: true };
  }
  if (signals.conversation && social >= 68 && mood >= 64) {
    return { sentiment: "love", intensity: "strong", reason: "Warm conversation", eventDriven: true };
  }
  if (nearby > 0 && social >= (previous === "love" ? 74 : 82) && mood >= (previous === "love" ? 68 : 74)) {
    return { sentiment: "love", intensity: social >= 88 ? "strong" : "moderate", reason: "Enjoying company", eventDriven: false };
  }

  // 8. Excited: buying a treat, earning credits, or high energy + high mood.
  if (signals.bought && mood >= 55 && (budget === undefined || budget > 24)) {
    return { sentiment: "excited", intensity: "strong", reason: "Bought something", eventDriven: true };
  }
  if (signals.earned && mood >= 58) {
    return { sentiment: "excited", intensity: "strong", reason: "Earned credits", eventDriven: true };
  }
  if (energy >= (previous === "excited" ? 75 : 82) && mood >= (previous === "excited" ? 74 : 80)) {
    return { sentiment: "excited", intensity: energy >= 86 && mood >= 84 ? "strong" : "moderate", reason: "High energy and mood", eventDriven: false };
  }

  // 9. Happy: conversation, arriving at a social venue, or high steady mood.
  if (signals.conversation && mood >= 50) {
    return { sentiment: "happy", intensity: "moderate", reason: "Conversation", eventDriven: true };
  }
  if (signals.arrivedSocial && mood >= 58) {
    return { sentiment: "happy", intensity: "moderate", reason: "Arrived at venue", eventDriven: true };
  }
  if (
    mood >= (previous === "happy" ? 72 : 78) &&
    energy >= (previous === "happy" ? 44 : 48) &&
    hunger <= (previous === "happy" ? 58 : 52)
  ) {
    return { sentiment: "happy", intensity: mood >= 84 ? "strong" : "moderate", reason: "Good mood", eventDriven: false };
  }

  return null;
}

interface TrackedAgentState {
  sentiment: AgentSentiment;
  intensity: "moderate" | "strong";
  reason: string;
  enteredAtTick: number;
  changedAtTick: number;
  untilTick: number;
}

export function createSentimentTracker(): SentimentTracker {
  const states = new Map<string, TrackedAgentState>();
  let lastTick = -1;

  function reset(): void {
    states.clear();
    lastTick = -1;
  }

  function update(
    tick: number,
    inputs: ReadonlyMap<string, SentimentTrackerInput>,
    options?: { sought?: boolean | undefined },
  ): Readonly<Record<string, LiveAgentSentiment>> {
    if (tick === 0 || options?.sought || tick < lastTick) {
      states.clear();
    }
    lastTick = tick;

    const out: Record<string, LiveAgentSentiment> = {};
    for (const [id, { vitals, signals }] of inputs) {
      if (!vitals) {
        states.delete(id);
        continue;
      }
      const prev = states.get(id);
      const candidate = evaluateSentiment(vitals, signals, prev?.sentiment ?? null);
      if (!candidate) {
        states.delete(id);
        continue;
      }

      // Suppress rapid switches between two non-event moderate states inside the minimum dwell window.
      let chosen = candidate;
      if (
        prev &&
        candidate.sentiment !== prev.sentiment &&
        !candidate.eventDriven &&
        candidate.intensity !== "strong" &&
        tick - prev.enteredAtTick < SENTIMENT_MIN_DWELL_TICKS
      ) {
        const prevHold = evaluateSentiment(vitals, {}, prev.sentiment);
        if (prevHold && prevHold.sentiment === prev.sentiment) {
          chosen = prevHold;
        }
      }

      if (!prev || prev.sentiment !== chosen.sentiment) {
        const next: TrackedAgentState = {
          sentiment: chosen.sentiment,
          intensity: chosen.intensity,
          reason: chosen.reason,
          enteredAtTick: tick,
          changedAtTick: tick,
          untilTick: tick + SENTIMENT_BUBBLE_WINDOW_TICKS,
        };
        states.set(id, next);
        out[id] = {
          sentiment: next.sentiment,
          visible: true,
          changedAtTick: next.changedAtTick,
          untilTick: next.untilTick,
          intensity: next.intensity,
          reason: next.reason,
        };
        continue;
      }

      // Same sentiment persisted: refresh window on fresh event or periodic strong-state re-pulse.
      let changedAtTick = prev.changedAtTick;
      let untilTick = prev.untilTick;
      const shouldRepulse =
        chosen.eventDriven ||
        (chosen.intensity === "strong" && tick >= prev.untilTick + SENTIMENT_STRONG_COOLDOWN_TICKS);
      if (shouldRepulse && tick > prev.changedAtTick) {
        changedAtTick = tick;
        untilTick = tick + SENTIMENT_BUBBLE_WINDOW_TICKS;
      }

      const next: TrackedAgentState = {
        sentiment: prev.sentiment,
        intensity: chosen.intensity,
        reason: chosen.reason,
        enteredAtTick: prev.enteredAtTick,
        changedAtTick,
        untilTick,
      };
      states.set(id, next);
      out[id] = {
        sentiment: next.sentiment,
        visible: tick <= next.untilTick,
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
    if (!agent.moving && agent.place) {
      occupancy.set(agent.place, (occupancy.get(agent.place) ?? 0) + 1);
    }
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
        waitingTransit,
        waitTicks: waitingTransit ? 1 : 0,
        exposedToRain,
        rain,
        nearbyCount,
        partyTrip: Boolean(agent.group && agent.moving),
      },
    });
  }
  if (!inputs.size) return undefined;
  return tracker.update(frame.tick, inputs);
}
