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

  it("marks refused uses as failed", () => {
    const results = ["You can drink the mate, nothing else.", "The table can: eat, unpack groceries.", "The table is in the kitchen. Walk to kitchen first.",
      "You aren't carrying any groceries.", "Your basket is empty.", "Pick items from the aisles first.", "Your account holds only 2."];
    const verbs = [...results, "You drink the mate."].map((result) => ({ minute: 480, kind: "verb", agent: "julian", verb: "use", params: { thing: "it" }, result }));
    const { action } = buildBehaviorTrace({ worldEvents: verbs });
    expect(action.map((entry) => entry.ok)).toEqual([...results.map(() => false), true]);
  });

  it("tags a passing place with its own room, not the last building's", () => {
    const trace = buildBehaviorTrace({ worldEvents: [
      { minute: 480, kind: "arrive", agent: "lucia", place: "dia-market" },
      { minute: 480, kind: "spot", agent: "lucia", place: "dia-market", spot: "checkout" },
      { minute: 481, kind: "say", agent: "lucia", place: "passing:stairs", text: "Morning." },
      { minute: 482, kind: "encounter", agent: "lucia", with: "rosa", where: "stairs" },
      { minute: 482, kind: "wake", agent: "lucia", text: "08:02. You are on the move, in the kitchen." },
      { minute: 482, kind: "say", agent: "lucia", text: "Bye." },
    ] });
    expect(trace.speech.map((entry) => entry.place + "/" + entry.room)).toEqual(["passing:stairs/stairs", "passing:stairs/stairs"]);
  });

  it("never cuts a private thought mid-word or mid-sentence", () => {
    const thought = (text: string): string => renderScreenplay({
      durationSec: 0, startClock: "", endClock: "", state: [], sense: [], action: [], speech: [],
      mind: [{ t: 28800, clock: "08:00:00", agent: "mara", kind: "deliberation", place: "flat", winner: "surprise", pushesCount: 0, text }],
    }).split("— ")[1] ?? "";
    const short = "He came home early and said nothing about it, which is not like him at all. ".repeat(3).trim();
    expect(thought(short)).toBe(`"${short}")`);
    expect(thought(short + " And then I kept wondering about the rent.")).toBe(`"${short}")`);
    expect(thought("maybe ".repeat(60))).toBe(`"${"maybe ".repeat(40).trim()}…")`);
  });

  it("shows departures and phone checks, and each payment once", () => {
    const use = (minute: number, thing: string, result: string) => ({ minute, kind: "verb", agent: "lucia", verb: "use", params: { thing }, result });
    const trace = buildBehaviorTrace({ worldEvents: [
      { minute: 480, kind: "arrive", agent: "lucia", place: "home-vega" },
      use(480, "phone", "Your account holds 40."), use(480, "kettle", "You pour cup at the kettle."), use(480, "table", "You unpack your groceries into the kitchen."),
      { minute: 481, kind: "go", agent: "lucia", place: "dia-market" },
      { minute: 485, kind: "arrive", agent: "lucia", place: "dia-market" },
      { minute: 486, kind: "bank", agent: "lucia", sum: 48, action: "pay basket by debit card", to: "place" },
      use(486, "till", "Paid $48 by debit card. You now hold: Pureza 0000 flour."), use(486, "cash machine", "Your account holds 12."),
    ] });
    const script = renderScreenplay(trace);
    for (const line of ["*lucia checks balance on phone*", "*lucia checks balance at the cash machine*", "*lucia pours cup at the kettle*", "*lucia unpacks their groceries into the kitchen*",
      "08:01:00 [home-vega] *lucia leaves for dia-market*", "*lucia pays $48 (pay basket by debit card)*"]) expect(script).toContain(line);
    expect(script).not.toMatch(/Paid \$|account holds/);
    for (const place of ["home-vega", "dia-market"]) expect(renderScreenplay(trace, { places: [place] })).toContain("leaves for dia-market");
    expect(renderScreenplay(trace, { places: ["north-school"] })).toBe("");
  });
});
