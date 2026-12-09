import assert from "node:assert/strict";
import { describe, test } from "vitest";
import {
  ALL_SENTIMENTS,
  SENTIMENT_BUBBLE_WINDOW_MINUTES,
  SENTIMENT_STRONG_COOLDOWN_MINUTES,
  createSentimentTracker,
  deriveFrameSentiments,
  evaluateSentiment,
  rainAnnoyanceThreshold,
  type AgentSentiment,
  type SentimentVitalsLike,
} from "./live-sentiment.ts";

const CALM: SentimentVitalsLike = { energy: 65, hunger: 32, social: 66, mood: 75, budget: 55 };

describe("evaluateSentiment: concrete mapping for every sentiment", () => {
  test("returns null when vitals are absent (crowd members get no invented feelings)", () => {
    assert.equal(evaluateSentiment(undefined, { partyTrip: true, conversation: true, waitTicks: 5 }), null);
  });

  test("returns null for calm median vitals with no events", () => {
    assert.equal(evaluateSentiment(CALM, { nearbyCount: 0 }), null);
  });

  test("maps concrete states and events to every sentiment in the set", () => {
    const cases: readonly {
      readonly expected: AgentSentiment;
      readonly vitals: SentimentVitalsLike;
      readonly signals?: Parameters<typeof evaluateSentiment>[1];
      readonly label: string;
    }[] = [
      { expected: "happy", vitals: { ...CALM, mood: 88, energy: 68, hunger: 30 }, label: "genuinely bright mood" },
      { expected: "happy", vitals: { ...CALM, mood: 68, social: 62 }, signals: { conversation: true }, label: "conversation event" },
      { expected: "love", vitals: { ...CALM, social: 95, mood: 86 }, signals: { nearbyCount: 2 }, label: "peak social warmth with company" },
      { expected: "love", vitals: { ...CALM, mood: 68 }, signals: { partyTrip: true }, label: "party trip event" },
      { expected: "excited", vitals: { ...CALM, energy: 93, mood: 90 }, label: "peak awake energy and mood" },
      { expected: "excited", vitals: { ...CALM, mood: 70, budget: 50 }, signals: { bought: true }, label: "real purchase with healthy budget" },
      { expected: "tired", vitals: { ...CALM, energy: 38 }, label: "low energy" },
      { expected: "hungry", vitals: { ...CALM, hunger: 70 }, label: "high hunger" },
      { expected: "lonely", vitals: { ...CALM, social: 48 }, signals: { nearbyCount: 0 }, label: "low social while alone" },
      { expected: "annoyed", vitals: CALM, signals: { waitingTransit: true, waitTicks: 3 }, label: "waiting long for transit" },
      { expected: "annoyed", vitals: CALM, signals: { agentId: "alice", exposedToRain: true, rain: 0.45, rainExposure: 12 }, label: "sustained rain exposure" },
      { expected: "annoyed", vitals: CALM, signals: { roadClosed: true }, label: "road closed detour" },
      { expected: "doubtful", vitals: CALM, signals: { arrivedLate: true }, label: "arriving late" },
      { expected: "doubtful", vitals: { ...CALM, budget: 28 }, signals: { bought: true }, label: "tight budget spend" },
      { expected: "doubtful", vitals: { ...CALM, budget: 26 }, label: "low budget state" },
      { expected: "sad", vitals: { ...CALM, mood: 54 }, label: "low mood tail" },
      { expected: "sad", vitals: { ...CALM, mood: 62 }, signals: { baselineMood: 76 }, label: "mood drop below personal baseline" },
    ];

    const covered = new Set<AgentSentiment>();
    for (const c of cases) {
      const result = evaluateSentiment(c.vitals, c.signals);
      assert.ok(result, `expected ${c.expected} for ${c.label}`);
      assert.equal(result.sentiment, c.expected, c.label);
      covered.add(result.sentiment);
    }
    assert.deepEqual([...covered].sort(), [...ALL_SENTIMENTS].sort(), "every declared sentiment has a concrete state");
  });

  test("sleeping agents never fire excited or other waking sentiments", () => {
    // Early morning in bed with high circadian energy + home bonus: quiet sleep (null), never excited.
    assert.equal(evaluateSentiment({ energy: 96, hunger: 20, social: 88, mood: 92, budget: 60 }, { sleeping: true }), null);
    // Turning in late at night tired: brief sleep glyph (tired) only.
    assert.equal(evaluateSentiment({ energy: 40, hunger: 20, social: 70, mood: 68, budget: 60 }, { sleeping: true })?.sentiment, "tired");
  });

  test("rain staggers annoyance by exposure time and person instead of a flat switch", () => {
    const people = Array.from({ length: 15 }, (_, i) => `commuter-${i}`);
    const annoyedAtTick1 = people.filter(
      (id) => evaluateSentiment(CALM, { agentId: id, exposedToRain: true, rain: 0.4, rainExposure: 1 })?.sentiment === "annoyed",
    );
    assert.equal(annoyedAtTick1.length, 0, "nobody flips annoyed on the very first tick of rain");

    const thresholds = new Set(people.map((id) => rainAnnoyanceThreshold(id, 0.4, CALM.mood)));
    assert.ok(thresholds.size >= 4, `expected staggered personal rain tolerances (got ${thresholds.size} distinct values)`);

    const annoyedByTick10 = people.filter(
      (id) => evaluateSentiment(CALM, { agentId: id, exposedToRain: true, rain: 0.4, rainExposure: 10 })?.sentiment === "annoyed",
    );
    assert.ok(annoyedByTick10.length >= 12, "sustained rain exposure eventually annoys unsheltered commuters");
  });

  test("lonely does not trigger when companions are nearby", () => {
    assert.equal(evaluateSentiment({ ...CALM, social: 45 }, { nearbyCount: 2 }), null);
  });
});

describe("hysteresis and time-based windows", () => {
  test("hungry, tired, sad, lonely, happy and excited all respect hysteresis deadbands", () => {
    assert.equal(evaluateSentiment({ ...CALM, hunger: 63 }, {}, null), null);
    assert.equal(evaluateSentiment({ ...CALM, hunger: 63 }, {}, "hungry")?.sentiment, "hungry");
    assert.equal(evaluateSentiment({ ...CALM, hunger: 58 }, {}, "hungry"), null);

    assert.equal(evaluateSentiment({ ...CALM, energy: 47 }, {}, null), null);
    assert.equal(evaluateSentiment({ ...CALM, energy: 47 }, {}, "tired")?.sentiment, "tired");
    assert.equal(evaluateSentiment({ ...CALM, energy: 51 }, {}, "tired"), null);

    assert.equal(evaluateSentiment({ ...CALM, mood: 58 }, {}, null), null);
    assert.equal(evaluateSentiment({ ...CALM, mood: 58 }, {}, "sad")?.sentiment, "sad");
    assert.equal(evaluateSentiment({ ...CALM, mood: 61 }, {}, "sad"), null);

    assert.equal(evaluateSentiment({ ...CALM, social: 55 }, { nearbyCount: 0 }, null), null);
    assert.equal(evaluateSentiment({ ...CALM, social: 55 }, { nearbyCount: 0 }, "lonely")?.sentiment, "lonely");
    assert.equal(evaluateSentiment({ ...CALM, social: 58 }, { nearbyCount: 0 }, "lonely"), null);

    assert.equal(evaluateSentiment({ ...CALM, mood: 85 }, {}, null), null);
    assert.equal(evaluateSentiment({ ...CALM, mood: 85 }, {}, "happy")?.sentiment, "happy");
    assert.equal(evaluateSentiment({ ...CALM, mood: 82 }, {}, "happy"), null);

    assert.equal(evaluateSentiment({ ...CALM, energy: 89, mood: 87 }, {}, null)?.sentiment, "happy");
    assert.equal(evaluateSentiment({ ...CALM, energy: 89, mood: 87 }, {}, "excited")?.sentiment, "excited");
    assert.equal(evaluateSentiment({ ...CALM, energy: 85, mood: 84 }, {}, "excited"), null);
  });

  test("window and strong-state cooldown are time-based in sim minutes so 60x playback reads calmly", () => {
    const tracker = createSentimentTracker();
    const id = "agent-60x";
    const strongSad = { ...CALM, mood: 46 };
    const mpt = 1 / 12; // 5 s per tick (12 ticks = 1 sim minute = 1 wall second at 60x)

    // Tick 12 (minute 1.0): enters sad -> visible.
    const t0 = tracker.update(12, new Map([[id, { vitals: strongSad, signals: {} }]]), { minute: 1.0, minutesPerTick: mpt });
    assert.equal(t0[id]?.sentiment, "sad");
    assert.equal(t0[id]?.visible, true);

    // 2.0 sim minutes later (24 ticks, 2 s at 60x): still steadily visible (no 0.6 s blink!).
    const tMid = tracker.update(36, new Map([[id, { vitals: strongSad, signals: {} }]]), { minute: 3.0, minutesPerTick: mpt });
    assert.equal(tMid[id]?.visible, true);

    // Past SENTIMENT_BUBBLE_WINDOW_MINUTES (3.5 sim min): hides calmly.
    const hideMin = 1.0 + SENTIMENT_BUBBLE_WINDOW_MINUTES + 0.25;
    const tHide = tracker.update(60, new Map([[id, { vitals: strongSad, signals: {} }]]), { minute: hideMin, minutesPerTick: mpt });
    assert.equal(tHide[id]?.visible, false);

    // 10 sim minutes into cooldown (10 s at 60x): still hidden (no 1.1 s re-blink!).
    const tCool = tracker.update(180, new Map([[id, { vitals: strongSad, signals: {} }]]), { minute: hideMin + 10, minutesPerTick: mpt });
    assert.equal(tCool[id]?.visible, false);

    // After SENTIMENT_STRONG_COOLDOWN_MINUTES: calmly re-pulses.
    const repulseMin = 1.0 + SENTIMENT_BUBBLE_WINDOW_MINUTES + SENTIMENT_STRONG_COOLDOWN_MINUTES + 0.1;
    const tRepulse = tracker.update(500, new Map([[id, { vitals: strongSad, signals: {} }]]), { minute: repulseMin, minutesPerTick: mpt });
    assert.equal(tRepulse[id]?.sentiment, "sad");
    assert.equal(tRepulse[id]?.visible, true);
  });

  test("crowd members without vitals never receive sentiments in deriveFrameSentiments", () => {
    const tracker = createSentimentTracker();
    const sentiments = deriveFrameSentiments(
      {
        tick: 10,
        weather: { rain: 0.6 },
        agents: [
          { id: "alice", moving: true, mode: "walk" },
          { id: "commuters.42", moving: true, mode: "walk", group: "tour#1" },
        ],
        vitals: {
          alice: { energy: 65, hunger: 72, social: 60, mood: 66 },
        },
      },
      tracker,
    );
    assert.ok(sentiments);
    assert.equal(sentiments["alice"]?.sentiment, "hungry");
    assert.equal(sentiments["commuters.42"], undefined);
  });

  test("seeking resets tracker history cleanly for deterministic replay", () => {
    const tracker = createSentimentTracker();
    const id = "agent-3";
    const hungryVitals = { ...CALM, hunger: 70 };

    tracker.update(1, new Map([[id, { vitals: hungryVitals, signals: {} }]]), { minute: 720 });
    const expired = tracker.update(120, new Map([[id, { vitals: hungryVitals, signals: {} }]]), { minute: 730 });
    assert.equal(expired[id]?.visible, false);

    const sought = tracker.update(120, new Map([[id, { vitals: hungryVitals, signals: {} }]]), { minute: 730, sought: true });
    assert.equal(sought[id]?.sentiment, "hungry");
    assert.equal(sought[id]?.visible, true);
    assert.equal(sought[id]?.changedAtTick, 120);
  });
});
