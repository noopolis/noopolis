import { describe, expect, it } from "vitest";
import { buildBehaviorTrace, evaluateBehaviorPack, parseBehaviorPack, renderScreenplay } from "./index.ts";

const SAMPLE_YAML = `
schema: noopolis.behavior-eval.v1
id: test-pack
name: Test Behavioral Pack
passScore: 75
rules:
  - id: no-solo-speech
    name: No empty-room normal speech
    kind: invariant
    category: spatial
    gate: true
    weight: 3
    stream: speech
    when:
      kind: say
      volume: normal
      sameRoomAwake: { eq: 0 }
    forbid: true
    maxCount: 0
  - id: reply-lag
    name: Median reply lag
    kind: distribution
    category: temporal
    weight: 2
    stream: speech
    where:
      kind: say
      replyLagSec: { gte: 0 }
    field: replyLagSec
    metric: p50
    min: 2
    max: 35
    minSamples: 2
  - id: stair-react
    name: React to passing encounter
    kind: sequence
    category: action
    weight: 2
    trigger:
      stream: state
      where: { kind: encounter }
    expect:
      stream: action
      where: { verb: [say, wait] }
    withinSec: 60
    sameAgent: true
    minPassRate: 1
  - id: shop-fog
    name: Inspect aisle before pick
    kind: invariant
    category: epistemic
    gate: true
    weight: 3
    stream: action
    when: { verb: pick }
    require: { inspectedBeforePick: true }
    maxCount: 0
  - id: bb-rubric
    name: Big Brother Judge
    kind: rubric
    category: speech
    weight: 2
    prompt: Judge realism.
    criteria:
      - id: spatial
        name: Spatial
        description: Bodies match words.
`;

describe("configurable behavioral evaluation harness", () => {
  it("evaluates invariants, distributions, sequences, and screenplay rubrics from a YAML pack", () => {
    const pack = parseBehaviorPack(SAMPLE_YAML);
    const events = [
      { minute: 435, time: "07:15", tick: 0, kind: "arrive", agent: "mara", place: "home-mara-julian" },
      { minute: 435, time: "07:15", tick: 2, kind: "wake", agent: "mara", text: "07:15. You are in Flat (home), at the kitchen.\nPeople: Julián @julian (next to you)." },
      { minute: 435, time: "07:15", tick: 3, kind: "say", agent: "mara", line: "l1", place: "home-mara-julian", room: "kitchen", volume: "normal", text: "Morning." },
      { minute: 435, time: "07:15", tick: 3, kind: "heard", agent: "julian", line: "l1", band: "clear", text: "Morning." },
      { minute: 435, time: "07:15", tick: 5, kind: "wake", agent: "julian", text: "07:15. You are in Flat (home), at the kitchen.\nPeople: Mara @mara (next to you)." },
      { minute: 435, time: "07:15", tick: 5, kind: "say", agent: "julian", line: "l2", place: "home-mara-julian", room: "kitchen", volume: "normal", text: "Kettle on?" },
      { minute: 435, time: "07:15", tick: 7, kind: "say", agent: "mara", line: "l3", place: "home-mara-julian", room: "kitchen", volume: "normal", text: "Almost boiling." },
      { minute: 450, time: "07:30", tick: 180, kind: "encounter", agent: "lucia", with: "rosa", where: "stairs" },
      { minute: 450, time: "07:30", tick: 182, kind: "verb", agent: "lucia", verb: "say", params: { text: "Morning Rosa!" }, result: "Said aloud." },
      { minute: 460, time: "07:40", tick: 300, kind: "arrive", agent: "lucia", place: "dia-market" },
      { minute: 460, time: "07:40", tick: 302, kind: "spot", agent: "lucia", place: "dia-market", spot: "aisle 2" },
      { minute: 460, time: "07:40", tick: 303, kind: "pick", agent: "lucia", place: "dia-market", section: "aisle 2", item: "Pureza 0000 flour", price: 48 },
    ];
    const trace = buildBehaviorTrace({ worldEvents: events, simSecondsPerTick: 5 });
    const report = evaluateBehaviorPack(pack, trace);
    expect(report.passed).toBe(true);
    expect(report.score).toBe(100);
    expect(report.failedGates).toEqual([]);
    expect(report.rubrics).toHaveLength(1);
    const script = renderScreenplay(trace);
    expect(script).toContain("*lucia bumps into rosa*");
    expect(script).toContain("*lucia puts Pureza 0000 flour ($48) in basket*");
  });

  it("catches critical spatial and epistemic violations and exports failing moments", () => {
    const pack = parseBehaviorPack(SAMPLE_YAML);
    const badEvents = [
      { minute: 435, time: "07:15", tick: 1, kind: "wake", agent: "mara", text: "07:15. You are in Flat (home), at the bathroom.\nPeople: Julián @julian (at bedroom, asleep)." },
      { minute: 435, time: "07:15", tick: 2, kind: "say", agent: "mara", line: "l1", place: "home-mara-julian", room: "bathroom", volume: "normal", text: "Remember to pay the landlord!" },
      { minute: 460, time: "07:40", tick: 300, kind: "arrive", agent: "lucia", place: "dia-market" },
      { minute: 460, time: "07:40", tick: 301, kind: "pick", agent: "lucia", place: "dia-market", section: "aisle 2", item: "Pureza 0000 flour", price: 48 },
    ];
    const report = evaluateBehaviorPack(pack, { worldEvents: badEvents, simSecondsPerTick: 5 });
    expect(report.passed).toBe(false);
    expect(report.failedGates).toEqual(["no-solo-speech", "shop-fog"]);
    expect(report.failingMoments.length).toBe(2);
    expect(report.failingMoments[0]?.agent).toBe("mara");
  });
});
