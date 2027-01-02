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
      { minute: 435, time: "07:15", tick: 5, kind: "heard", agent: "mara", line: "l2", band: "clear", text: "Kettle on?" },
      { minute: 435, time: "07:15", tick: 7, kind: "say", agent: "mara", line: "l3", place: "home-mara-julian", room: "kitchen", volume: "normal", text: "Almost boiling." },
      { minute: 435, time: "07:15", tick: 7, kind: "heard", agent: "julian", line: "l3", band: "clear", text: "Almost boiling." },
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
    }).split("mara: ")[1] ?? "";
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

  const evalRules = (rules: string, events: Record<string, unknown>[]) => evaluateBehaviorPack(
    parseBehaviorPack("schema: noopolis.behavior-eval.v1\nid: t\nname: T\nrules:\n" + rules), { worldEvents: events, simSecondsPerTick: 5 });
  const rule = (id: string, body: string): string => `  - { id: ${id}, name: ${id}, category: action, ${body} }\n`;
  const at = (tick: number, kind: string, agent: string, more: Record<string, unknown> = {}) => ({ minute: 480 + Math.floor(tick / 12), tick, kind, agent, ...more });
  const verb = (tick: number, agent: string, name: string, result: string, params: Record<string, unknown> = {}) => at(tick, "verb", agent, { verb: name, params, result });

  it("reports a tolerated violation and never scores a rule that checked nothing", () => {
    const say = (tick: number, robotic: boolean) => at(tick, "say", "mara", { place: "home-a", text: robotic ? "I cannot confirm that." : "Morning." });
    const report = evalRules(rule("leaks", "kind: invariant, stream: speech, when: { isRobotic: true }, forbid: true, maxRate: 0.5")
      + rule("picks", "kind: invariant, stream: action, when: { verb: pick }, require: { inspectedBeforePick: true }"),
    [say(1, true), say(2, false), say(3, false), say(4, false)]);
    expect(report.results[0]).toMatchObject({ status: "pass", violations: 1, samples: 4, score: 35 });
    expect(report.results[0]?.reason).toContain("1 violation(s) in 4 checked");
    expect(report.results[1]).toMatchObject({ status: "skipped", score: 0, samples: 0 });
    expect(report.score).toBe(35);
    expect(report.coverage).toEqual({ checkedRules: 1, totalRules: 2, ratio: 0.5, noEvidence: ["picks"] });
    const empty = evalRules(rule("picks", "kind: invariant, stream: action, when: { verb: pick }, require: { inspectedBeforePick: true }"), []);
    expect(empty).toMatchObject({ score: 0, passed: false });
    expect(() => evalRules(rule("typo", "kind: distribution, stream: action, metric: verb-fail"), [])).toThrow("invalid metric");
  });

  it("measures failed verbs, room hops and System 2 share", () => {
    const metric = (id: string, stream: string): string => rule(id, `kind: distribution, stream: ${stream}, metric: ${id}`);
    const hop = (tick: number, spot: string) => at(tick, "spot", "lucia", { place: "home-vega", spot });
    const report = evalRules(metric("verb-failure-rate", "action") + metric("no-ultrafast-room-teleport", "state") + metric("s2-rate-healthy", "mind"), [
      at(0, "arrive", "lucia", { place: "home-vega" }), hop(0, "bedroom"),
      hop(1, "kitchen"), hop(2, "kitchen table"), hop(4, "bathroom"), hop(9, "kitchen"),
      verb(10, "lucia", "use", "You wash hands at the sink."), verb(11, "lucia", "say", "You already walked past."),
      ...Array.from({ length: 30 }, (_, i) => at(12 + i, "deliberation", "lucia", { mode: i ? "s1" : "s2", thought: "Hm." })),
    ]);
    expect(report.results.map((entry) => [entry.id, entry.status, entry.violations])).toEqual([
      ["verb-failure-rate", "fail", 1], ["no-ultrafast-room-teleport", "fail", 1], ["s2-rate-healthy", "fail", 1],
    ]);
    expect(report.results[1]?.evidence[0]?.summary).toBe("kitchen to bathroom in 10s");
    expect(report.results[2]?.reason).toContain("1/30");
  });

  it("times the longest awake freeze, leaving out sleepers and walkers", () => {
    const events = [
      ...["mara", "julian", "rosa", "nico"].map((agent) => at(0, "arrive", agent, { place: "home-" + agent })),
      at(0, "sleep", "julian", { place: "home-julian", room: "bedroom", reason: "asleep at start" }),
      at(0, "spot", "rosa", { place: "home-rosa", spot: "kitchen" }),
      at(1, "wake", "mara", { text: "Morning." }), at(2, "go", "nico", { place: "dia-market" }),
      at(200, "wake", "mara", { text: "Still here." }), at(200, "wake", "rosa", { text: "Hm." }), at(200, "arrive", "nico", { place: "dia-market" }),
    ];
    const gap = rule("max-awake-idle-gap", "kind: distribution, stream: state, metric: max-awake-idle-gap, minDurationSec: 720, max: 660");
    const [result] = evalRules(gap, events).results;
    expect(result).toMatchObject({ status: "fail", measured: 1000, violations: 2 });
    expect(result?.evidence.map((entry) => entry.agent)).toEqual(["mara", "rosa"]);
    expect(evalRules(gap, events.slice(0, 8)).results[0]?.status).toBe("skipped");
    const trace = buildBehaviorTrace({ worldEvents: events, simSecondsPerTick: 5 });
    expect(trace.asleepAtStart).toEqual(["julian"]);
    const script = renderScreenplay(trace);
    expect(script.split("\n")[0]).toContain("Awake without observed activity >=6m: mara (16m), rosa (16m)");
    expect(script).toContain("[home-julian/bedroom] *julian is asleep as the run starts*");
  });

  it("keeps wait reasons, shows refusals and trusts the hearing record over a stale glance in a shop", () => {
    const trace = buildBehaviorTrace({ simSecondsPerTick: 5, worldEvents: [
      at(0, "arrive", "nico", { place: "dia-market" }),
      at(1, "wake", "nico", { text: "08:00. You are in Día (grocery), at the checkout.\nPeople: Lucía @lucia (next to you)." }),
      at(2, "say", "nico", { line: "l1", place: "dia-market", room: "checkout", text: "Hey, your milk is here." }),
      at(2, "heard", "lucia", { line: "l1", band: "gist", text: "..." }),
      verb(3, "bruno", "wait", "You wait for cutting the flap slowly.", { for: "cutting the flap slowly" }), verb(4, "bruno", "wait", "You wait."),
      verb(5, "elena", "use", "There is no kettle here.", { thing: "kettle" }), verb(6, "tomas", "say", "You already walked past."),
      { ...verb(7, "rosa", "use", "Done."), ok: false },
      verb(8, "rosa", "say", "Said aloud. Within earshot: Closed Shop."),
    ] });
    expect(trace.speech[0]).toMatchObject({ sameRoomAwake: 0, isSolo: true });
    expect(trace.action.map((entry) => entry.ok)).toEqual([true, true, false, false, false, true]);
    const script = renderScreenplay(trace);
    for (const line of ["*bruno waits (cutting the flap slowly)*", "*bruno stays quiet*", "*elena tries kettle (failed: There is no kettle here.)*",
      "*tomas tries say (failed: You already walked past.)*"]) expect(script).toContain(line);
    expect(script).toContain("failed verbs 3/4");
    expect(renderScreenplay(trace, { maxLines: 2 })).toContain("later lines cut");
  });
});
