// Pure, DOM-free mapping from published simulation state and session events to agent sentiment bubbles.
// Works identically for deterministic rules, stochastic schedules and LLM minds because it reads only
// what the session publishes (LiveAgentVitals, agent transit/group state, weather, and session events).
// Crowd members without vitals never receive invented feelings.

export type AgentSentiment =
  | "happy" | "love" | "tired" | "hungry" | "lonely"
  | "annoyed" | "doubtful" | "sad" | "excited";

export const ALL_SENTIMENTS: readonly AgentSentiment[] = [
  "happy", "love", "tired", "hungry", "lonely", "annoyed", "doubtful", "sad", "excited",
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
  readonly agentId?: string | undefined;
  readonly sleeping?: boolean | undefined;
  readonly waitTicks?: number | undefined;
  readonly waitingTransit?: boolean | undefined;
  readonly exposedToRain?: boolean | undefined;
  readonly rain?: number | undefined;
  readonly rainExposure?: number | undefined;
  readonly nearbyCount?: number | undefined;
  readonly conversation?: boolean | undefined;
  readonly partyTrip?: boolean | undefined;
  readonly bought?: boolean | undefined;
  readonly earned?: boolean | undefined;
  readonly arrivedLate?: boolean | undefined;
  readonly roadClosed?: boolean | undefined;
  readonly actionBlocked?: boolean | undefined;
  readonly arrivedSocial?: boolean | undefined;
  readonly baselineMood?: number | undefined;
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
// At 5 s/tick (12 ticks/min): 3.5 sim min = 42 ticks (~3.5 s at 60x); 24 sim min cooldown (~24 s at 60x).
export const DEFAULT_MINUTES_PER_TICK = 1 / 12;
export const SENTIMENT_MIN_DWELL_MINUTES = 0.75;
export const SENTIMENT_BUBBLE_WINDOW_MINUTES = 3.5;
export const SENTIMENT_STRONG_COOLDOWN_MINUTES = 36;
export const DEFAULT_BASELINE_MOOD = 75;

const WAITING_STAGES = new Set(["waiting", "wait", "boarding", "board", "stop"]);
const SHELTERED_MODES = new Set(["car", "bus", "train", "subway", "tram", "van", "taxi", "carriage", "drive", "rail"]);

export function isAgentSentiment(value: unknown): value is AgentSentiment {
  return typeof value === "string" && Object.hasOwn(SENTIMENT_META, value);
}

/**
 * Deterministic per-person rain patience (in exposed ticks): staggers rain annoyance across people
 * and exposure duration rather than flipping every unsheltered commuter on the same tick.
 */
export function rainAnnoyanceThreshold(agentId: string, rain: number, mood: number): number {
  let h = 2166136261;
  for (let i = 0; i < agentId.length; i++) {
    h ^= agentId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const personal = 2 + ((h >>> 0) % 7); // 2..8 exposed ticks
  const rainShift = rain >= 0.55 ? -1 : rain < 0.35 ? 2 : 0;
  const moodShift = mood >= 78 ? 2 : mood <= 60 ? -1 : 0;
  return Math.max(2, personal + rainShift + moodShift);
}

/**
 * Evaluates an agent's current sentiment from published vitals, personal mood baseline and recent
 * session events, applying enter/hold hysteresis so borderline vitals never flicker.
 * Calibrated to the true 24 h awake vitals distribution so calm is the default, every sentiment is
 * reachable, and sleeping agents never show waking emotions.
 *
 * Priority order:
 * 1. sleeping  (in bed at night: tired only if energy <= 46, otherwise null)
 * 2. annoyed   (long transit wait >= 3 ticks, road closure, blocked action, staggered rain exposure, low-mood wait)
 * 3. sad       (mood <= 56 or personal slump mood <= 64 and >= 10 below baseline; hold <= 60 or slump <= -6)
 * 4. hungry    (hunger >= 66, hold >= 59)
 * 5. tired     (energy <= 44, hold <= 50)
 * 6. lonely    (social <= 52 while alone, hold <= 57 while alone)
 * 7. doubtful  (arrived late, tight-budget spend, early transit wait, low budget <= 30, or uneasy vitals)
 * 8. love      (party trip with good mood, warm conversation, or peak social >= 94 + mood >= 84 with company)
 * 9. excited   (real venue purchase, individual work earning, positive mood surge >= +10, or energy >= 92 + mood >= 89)
 * 10. happy    (conversation, arriving at a social venue, or genuinely bright mood >= 87 with steady needs)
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

  // Sleeping agents in bed never show waking emotions (only a brief Zz when turning in tired).
  if (signals.sleeping) {
    if (energy <= (previous === "tired" ? 50 : 46)) {
      return { sentiment: "tired", intensity: "moderate", reason: "Asleep", eventDriven: false };
    }
    return null;
  }

  const waitTicks = signals.waitTicks ?? 0;
  const waitingTransit = Boolean(signals.waitingTransit);
  const exposedToRain = Boolean(signals.exposedToRain);
  const rain = signals.rain ?? 0;
  const rainExposure = signals.rainExposure ?? (exposedToRain ? 1 : 0);
  const nearby = signals.nearbyCount ?? 0;
  const moodDelta = signals.baselineMood !== undefined ? mood - signals.baselineMood : 0;

  // 1. Annoyed: acute friction or staggered rain exposure.
  if (waitTicks >= 3) return { sentiment: "annoyed", intensity: "strong", reason: "Waiting long for transit", eventDriven: true };
  if (signals.roadClosed) return { sentiment: "annoyed", intensity: "strong", reason: "Road closed detour", eventDriven: true };
  if (signals.actionBlocked) return { sentiment: "annoyed", intensity: "strong", reason: "Action blocked", eventDriven: true };
  if (exposedToRain && rain >= 0.25) {
    const threshold = rainAnnoyanceThreshold(signals.agentId ?? "", rain, mood);
    if (rainExposure >= (previous === "annoyed" ? Math.max(1, threshold - 1) : threshold)) {
      return { sentiment: "annoyed", intensity: "strong", reason: "Caught in the rain", eventDriven: true };
    }
  }
  if (waitingTransit && mood <= (previous === "annoyed" ? 66 : 61)) {
    return { sentiment: "annoyed", intensity: "strong", reason: "Delayed in transit", eventDriven: false };
  }
  if (previous === "annoyed" && waitTicks >= 2) {
    return { sentiment: "annoyed", intensity: "strong", reason: "Still waiting for transit", eventDriven: false };
  }

  // 2. Sad: low mood tail or notable drop below personal baseline.
  const sadLow = mood <= (previous === "sad" ? 60 : 56);
  const sadDrop = mood <= (previous === "sad" ? 66 : 64) && moodDelta <= (previous === "sad" ? -6 : -10);
  if (sadLow || sadDrop) {
    return {
      sentiment: "sad",
      intensity: mood <= 50 || moodDelta <= -14 ? "strong" : "moderate",
      reason: sadLow ? "Low mood" : "Mood dropped",
      eventDriven: false,
    };
  }

  // 3. Hungry: pre-meal hunger peak.
  if (hunger >= (previous === "hungry" ? 59 : 66)) {
    return { sentiment: "hungry", intensity: hunger >= 74 ? "strong" : "moderate", reason: "Hungry", eventDriven: false };
  }

  // 4. Tired: depleted energy.
  if (energy <= (previous === "tired" ? 50 : 44)) {
    return { sentiment: "tired", intensity: energy <= 35 ? "strong" : "moderate", reason: "Low energy", eventDriven: false };
  }

  // 5. Lonely: low social battery while genuinely alone (not in a party trip or active conversation).
  if (nearby === 0 && !signals.partyTrip && !signals.conversation && social <= (previous === "lonely" ? 57 : 52)) {
    return { sentiment: "lonely", intensity: social <= 39 ? "strong" : "moderate", reason: "Low social battery", eventDriven: false };
  }

  // 6. Doubtful: arriving late, tight budget spend, early transit wait, low budget or uneasy vitals.
  if (signals.arrivedLate) return { sentiment: "doubtful", intensity: "strong", reason: "Arrived late", eventDriven: true };
  if (signals.bought && budget !== undefined && budget <= 36) {
    return { sentiment: "doubtful", intensity: "strong", reason: "Tight budget spend", eventDriven: true };
  }
  if (waitingTransit && waitTicks >= 1 && mood <= 74) {
    return { sentiment: "doubtful", intensity: "moderate", reason: "Waiting for transit", eventDriven: true };
  }
  if (budget !== undefined && budget <= (previous === "doubtful" ? 35 : 30)) {
    return { sentiment: "doubtful", intensity: budget <= 22 ? "strong" : "moderate", reason: "Low budget", eventDriven: false };
  }
  if (mood <= (previous === "doubtful" ? 69 : 66) && (energy <= (previous === "doubtful" ? 55 : 52) || hunger >= (previous === "doubtful" ? 52 : 56))) {
    return { sentiment: "doubtful", intensity: "moderate", reason: "Uneasy vitals", eventDriven: false };
  }

  // 7. Love: party trip, warm conversation, or peak social warmth with company.
  if (signals.partyTrip && mood >= 60) return { sentiment: "love", intensity: "strong", reason: "Party trip", eventDriven: true };
  if (signals.conversation && social >= 75 && mood >= 72) {
    return { sentiment: "love", intensity: "strong", reason: "Warm conversation", eventDriven: true };
  }
  if (nearby > 0 && social >= (previous === "love" ? 89 : 94) && mood >= (previous === "love" ? 80 : 84)) {
    return { sentiment: "love", intensity: social >= 97 ? "strong" : "moderate", reason: "Enjoying company", eventDriven: false };
  }

  // 8. Excited: real purchase, individual earning, strong mood lift, or peak energy + mood while awake.
  if (signals.bought && mood >= 62 && (budget === undefined || budget > 36)) {
    return { sentiment: "excited", intensity: "strong", reason: "Bought something", eventDriven: true };
  }
  if (signals.earned && mood >= 68) return { sentiment: "excited", intensity: "strong", reason: "Earned credits", eventDriven: true };
  if (moodDelta >= (previous === "excited" ? 6 : 10) && energy >= 68 && mood >= 80) {
    return { sentiment: "excited", intensity: "strong", reason: "Lifted spirits", eventDriven: true };
  }
  if (energy >= (previous === "excited" ? 87 : 92) && mood >= (previous === "excited" ? 85 : 89)) {
    return { sentiment: "excited", intensity: energy >= 95 && mood >= 92 ? "strong" : "moderate", reason: "High energy and mood", eventDriven: false };
  }

  // 9. Happy: conversation, arriving at a social venue, or genuinely bright mood (above p85).
  if (signals.conversation && mood >= 58) return { sentiment: "happy", intensity: "moderate", reason: "Conversation", eventDriven: true };
  if (signals.arrivedSocial && mood >= 68) return { sentiment: "happy", intensity: "moderate", reason: "Arrived at venue", eventDriven: true };
  if (mood >= (previous === "happy" ? 83 : 87) && energy >= (previous === "happy" ? 55 : 60) && hunger <= (previous === "happy" ? 48 : 42)) {
    return { sentiment: "happy", intensity: mood >= 91 ? "strong" : "moderate", reason: "Good mood", eventDriven: false };
  }

  return null;
}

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
