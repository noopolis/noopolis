import assert from "node:assert/strict";
import { describe, test } from "vitest";
import {
  ALL_SENTIMENTS,
  SENTIMENT_BUBBLE_WINDOW_TICKS,
  SENTIMENT_STRONG_COOLDOWN_TICKS,
  createSentimentTracker,
  deriveFrameSentiments,
  evaluateSentiment,
  type AgentSentiment,
  type SentimentVitalsLike,
} from "./live-sentiment.ts";

const CALM: SentimentVitalsLike = { energy: 65, hunger: 32, social: 60, mood: 66, budget: 48 };

describe("evaluateSentiment: concrete mapping for every sentiment", () => {
  test("returns null when vitals are absent (crowd members get no invented feelings)", () => {
    assert.equal(evaluateSentiment(undefined, { partyTrip: true, conversation: true, waitTicks: 5 }), null);
  });

  test("returns null for calm neutral vitals with no events", () => {
    assert.equal(evaluateSentiment(CALM, { nearbyCount: 0 }), null);
  });

  test("maps concrete states and events to every sentiment in the set", () => {
    const cases: readonly {
      readonly expected: AgentSentiment;
      readonly vitals: SentimentVitalsLike;
      readonly signals?: Parameters<typeof evaluateSentiment>[1];
      readonly label: string;
    }[] = [
      { expected: "happy", vitals: { ...CALM, mood: 80, energy: 62, hunger: 30 }, label: "high steady mood" },
      { expected: "happy", vitals: { ...CALM, mood: 62, social: 58 }, signals: { conversation: true }, label: "conversation event" },
      { expected: "love", vitals: { ...CALM, social: 85, mood: 78 }, signals: { nearbyCount: 2 }, label: "high social with company" },
      { expected: "love", vitals: { ...CALM, mood: 64 }, signals: { partyTrip: true }, label: "party trip event" },
      { expected: "excited", vitals: { ...CALM, energy: 85, mood: 83 }, label: "high energy and mood" },
      { expected: "excited", vitals: { ...CALM, mood: 66, budget: 44 }, signals: { bought: true }, label: "buying something with healthy budget" },
      { expected: "tired", vitals: { ...CALM, energy: 34 }, label: "low energy" },
      { expected: "hungry", vitals: { ...CALM, hunger: 72 }, label: "high hunger" },
      { expected: "lonely", vitals: { ...CALM, social: 38 }, signals: { nearbyCount: 0 }, label: "low social while alone" },
      { expected: "annoyed", vitals: CALM, signals: { waitingTransit: true, waitTicks: 3 }, label: "waiting long for a tram" },
      { expected: "annoyed", vitals: CALM, signals: { exposedToRain: true, rain: 0.45 }, label: "caught in rain" },
      { expected: "annoyed", vitals: CALM, signals: { roadClosed: true }, label: "road closed detour" },
      { expected: "doubtful", vitals: CALM, signals: { arrivedLate: true }, label: "arriving late" },
      { expected: "doubtful", vitals: { ...CALM, budget: 18 }, signals: { bought: true }, label: "tight budget spend" },
      { expected: "doubtful", vitals: { ...CALM, budget: 18 }, label: "low budget state" },
      { expected: "sad", vitals: { ...CALM, mood: 38 }, label: "low mood" },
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

  test("lonely does not trigger when companions are nearby", () => {
    assert.equal(evaluateSentiment({ ...CALM, social: 38 }, { nearbyCount: 2 }), null);
  });
});

describe("hysteresis and anti-flicker", () => {
  test("hungry holds across the hysteresis deadband and exits only below exit threshold", () => {
    assert.equal(evaluateSentiment({ ...CALM, hunger: 64 }, {}, null), null);
    assert.equal(evaluateSentiment({ ...CALM, hunger: 66 }, {}, null)?.sentiment, "hungry");
    // Drops below enter (66) but stays above exit (58): holds hungry without flickering.
    assert.equal(evaluateSentiment({ ...CALM, hunger: 62 }, {}, "hungry")?.sentiment, "hungry");
    assert.equal(evaluateSentiment({ ...CALM, hunger: 58 }, {}, "hungry")?.sentiment, "hungry");
    assert.equal(evaluateSentiment({ ...CALM, hunger: 57 }, {}, "hungry"), null);
  });

  test("tired, sad, lonely, happy and excited all respect hysteresis deadbands", () => {
    assert.equal(evaluateSentiment({ ...CALM, energy: 44 }, {}, null), null);
    assert.equal(evaluateSentiment({ ...CALM, energy: 44 }, {}, "tired")?.sentiment, "tired");
    assert.equal(evaluateSentiment({ ...CALM, energy: 49 }, {}, "tired"), null);

    assert.equal(evaluateSentiment({ ...CALM, mood: 47 }, {}, null), null);
    assert.equal(evaluateSentiment({ ...CALM, mood: 47 }, {}, "sad")?.sentiment, "sad");
    assert.equal(evaluateSentiment({ ...CALM, mood: 51 }, {}, "sad"), null);

    assert.equal(evaluateSentiment({ ...CALM, social: 48 }, { nearbyCount: 0 }, null), null);
    assert.equal(evaluateSentiment({ ...CALM, social: 48 }, { nearbyCount: 0 }, "lonely")?.sentiment, "lonely");
    assert.equal(evaluateSentiment({ ...CALM, social: 53 }, { nearbyCount: 0 }, "lonely"), null);

    assert.equal(evaluateSentiment({ ...CALM, mood: 75 }, {}, null), null);
    assert.equal(evaluateSentiment({ ...CALM, mood: 75 }, {}, "happy")?.sentiment, "happy");
    assert.equal(evaluateSentiment({ ...CALM, mood: 71 }, {}, "happy"), null);

    assert.equal(evaluateSentiment({ ...CALM, energy: 78, mood: 76 }, {}, null), null);
    assert.equal(evaluateSentiment({ ...CALM, energy: 78, mood: 76 }, {}, "excited")?.sentiment, "excited");
    assert.equal(evaluateSentiment({ ...CALM, energy: 74, mood: 73 }, {}, "excited"), null);
  });

  test("tracker prevents flickering when vitals oscillate around a threshold and hides bubbles after the display window", () => {
    const tracker = createSentimentTracker();
    const id = "agent-1";

    // Tick 1: crosses hungry threshold -> visible.
    const t1 = tracker.update(1, new Map([[id, { vitals: { ...CALM, hunger: 67 }, signals: {} }]]));
    assert.equal(t1[id]?.sentiment, "hungry");
    assert.equal(t1[id]?.visible, true);

    // Ticks 2..7: oscillates 65 -> 67 -> 63 -> 66 -> 61 -> 65 inside hysteresis band; never resets window or flickers.
    const oscillating = [65, 67, 63, 66, 61, 65];
    for (let i = 0; i < oscillating.length; i++) {
      const tick = 2 + i;
      const out = tracker.update(tick, new Map([[id, { vitals: { ...CALM, hunger: oscillating[i]! }, signals: {} }]]));
      assert.equal(out[id]?.sentiment, "hungry", `tick ${tick} holds hungry`);
      assert.equal(out[id]?.changedAtTick, 1, `tick ${tick} does not reset trigger`);
      assert.equal(out[id]?.visible, tick <= 1 + SENTIMENT_BUBBLE_WINDOW_TICKS, `tick ${tick} window visibility`);
    }

    // Tick 8: past display window -> bubble hides while sentiment remains tracked.
    const t8 = tracker.update(8, new Map([[id, { vitals: { ...CALM, hunger: 66 }, signals: {} }]]));
    assert.equal(t8[id]?.sentiment, "hungry");
    assert.equal(t8[id]?.visible, false);

    // Tick 9: sentiment changes to annoyed (tram wait) -> bubble pops back up immediately.
    const t9 = tracker.update(9, new Map([[id, { vitals: { ...CALM, hunger: 66 }, signals: { waitingTransit: true, waitTicks: 3 } }]]));
    assert.equal(t9[id]?.sentiment, "annoyed");
    assert.equal(t9[id]?.visible, true);
    assert.equal(t9[id]?.changedAtTick, 9);
  });

  test("persistent strong states gently re-pulse after cooldown", () => {
    const tracker = createSentimentTracker();
    const id = "agent-2";
    const strongSad = { ...CALM, mood: 30 };

    const t1 = tracker.update(1, new Map([[id, { vitals: strongSad, signals: {} }]]));
    assert.equal(t1[id]?.visible, true);

    const hiddenTick = 1 + SENTIMENT_BUBBLE_WINDOW_TICKS + 1;
    const tHidden = tracker.update(hiddenTick, new Map([[id, { vitals: strongSad, signals: {} }]]));
    assert.equal(tHidden[id]?.visible, false);

    const repulseTick = 1 + SENTIMENT_BUBBLE_WINDOW_TICKS + SENTIMENT_STRONG_COOLDOWN_TICKS;
    const tRepulse = tracker.update(repulseTick, new Map([[id, { vitals: strongSad, signals: {} }]]));
    assert.equal(tRepulse[id]?.sentiment, "sad");
    assert.equal(tRepulse[id]?.visible, true);
    assert.equal(tRepulse[id]?.changedAtTick, repulseTick);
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
          alice: { energy: 65, hunger: 32, social: 60, mood: 66 },
        },
      },
      tracker,
    );
    assert.ok(sentiments);
    assert.equal(sentiments["alice"]?.sentiment, "annoyed");
    assert.equal(sentiments["commuters.42"], undefined);
  });

  test("seeking resets tracker history cleanly for deterministic replay", () => {
    const tracker = createSentimentTracker();
    const id = "agent-3";
    const hungryVitals = { ...CALM, hunger: 70 };

    tracker.update(1, new Map([[id, { vitals: hungryVitals, signals: {} }]]));
    const expired = tracker.update(12, new Map([[id, { vitals: hungryVitals, signals: {} }]]));
    assert.equal(expired[id]?.visible, false);

    const sought = tracker.update(12, new Map([[id, { vitals: hungryVitals, signals: {} }]]), { sought: true });
    assert.equal(sought[id]?.sentiment, "hungry");
    assert.equal(sought[id]?.visible, true);
    assert.equal(sought[id]?.changedAtTick, 12);
  });
});
