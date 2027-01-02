import { describe, expect, it } from "vitest";
import type { ContagionConfig } from "@noopolis/model";
import { createContagion, type ContagionAgent } from "./society-contagion.ts";
import type { Whereabouts } from "./society-bodies.ts";

const config: ContagionConfig = {
  pathogen: "COVID-19",
  initialInfected: ["nico"],
  randomInitial: { pool: ["lucia", "tomas"], count: 1 },
  baseSpreadPerMinute: 0.015,
  asymptomaticFactor: 0.4,
  treatedFactor: 0.08,
  incubationMinutes: [1440, 2880],
  initialSymptomMinutes: [240, 300],
  randomInitialSymptomMinutes: [1080, 1440],
  presymptomaticMinutes: 720,
  prodromeMinutes: [240, 300],
  dispatchDelayMinutes: [240, 300],
  severeChance: 0.2,
  responders: ["elena"],
  dispatchBase: "same-post",
  visitMinutes: 25,
  recoveryMinutes: 5760,
  vulnerableAge: 65,
};

const agents: ContagionAgent[] = [
  { id: "nico", name: "Nico Costa", home: "home-nico", age: 28 },
  { id: "lucia", name: "Lucía Vega", home: "home-vega", age: 37 },
  { id: "tomas", name: "Tomás Vidal", home: "home-ines-tomas", age: 33 },
  { id: "rosa", name: "Rosa Paz", home: "home-rosa", age: 73 },
  { id: "elena", name: "Elena Quiroga", home: "same-post", age: 31 },
];

const places: Record<string, string> = {
  "home-nico": "Nico's flat",
  "home-vega": "Vega family",
  "home-ines-tomas": "Inés and Tomás",
  "home-rosa": "Rosa's flat",
  "dia-market": "Día supermarket",
  "same-post": "SAME Health Post",
};

function seededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

const stampOf = (elapsed: number): string => {
  const day = Math.floor(elapsed / 1440) + 1;
  const m = elapsed % 1440;
  return "Day " + day + " " + String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
};

describe("realistic multi-day stochastic contagion and paramedic dispatch", () => {
  it("progresses realistically across hours and days: pre-symptomatic -> mild prodrome -> symptomatic -> delayed SAME 107 dispatch -> isolation -> recovery", () => {
    const logs: Record<string, unknown>[] = [];
    const acts: { agent: string; text: string; go?: unknown }[] = [];
    const memories: { agent: string; text: string }[] = [];
    const where: Record<string, Whereabouts> = {
      nico: { place: "dia-market", moving: false },
      lucia: { place: "dia-market", moving: false },
      tomas: { place: "home-ines-tomas", moving: false },
      rosa: { place: "home-rosa", moving: false },
      elena: { place: "same-post", moving: false },
    };
    const whereOf = (id: string): Whereabouts => where[id] ?? { moving: false };

    const engine = createContagion(config, agents, {
      log: (fields) => logs.push(fields),
      act: (agent, text, _reason, go) => acts.push({ agent, text, go }),
      remember: (agent, text) => memories.push({ agent, text }),
      placeName: (id) => places[id] ?? id,
    }, seededRng(42));

    // Day 1 07:00: Nico + 1 random carrier start asymptomatic (hidden from describe).
    engine.step(420, stampOf(420), whereOf);
    expect(engine.snapshot().nico?.stage).toBe("exposed");
    expect([engine.snapshot().lucia?.stage, engine.snapshot().tomas?.stage].filter((s) => s === "exposed")).toHaveLength(1);
    expect(engine.describe("nico", whereOf)).toBe("");

    // After only 1 hour (08:00), nobody has full symptoms or an ambulance dispatch yet.
    for (let m = 435; m <= 480; m += 15) engine.step(m, stampOf(m), whereOf);
    expect(engine.snapshot().nico?.stage).toBe("exposed");
    expect(logs.some((e) => e["event"] === "dispatch")).toBe(false);

    // Advance across Day 1 afternoon & evening (up to Day 2 07:00 = 1860 min).
    let sawMild = false, sawIsolation = false;
    for (let m = 495; m <= 1860; m += 15) {
      engine.step(m, stampOf(m), whereOf);
      if (engine.snapshot().nico?.stage === "mild") sawMild = true;
      if (engine.mustIsolate("nico")) sawIsolation = true;
      const lastGo = acts.filter((a) => a.agent === "elena" && a.go).at(-1)?.go as { to?: string } | undefined;
      if (lastGo?.to && where.elena?.place !== lastGo.to) where.elena = { place: lastGo.to, moving: false };
    }

    expect(sawMild).toBe(true);
    expect(sawIsolation).toBe(true);
    expect(logs.some((e) => e["event"] === "prodrome" && e["agent"] === "nico")).toBe(true);
    expect(logs.some((e) => e["event"] === "symptoms" && e["agent"] === "nico")).toBe(true);
    expect(logs.some((e) => e["event"] === "dispatch" && e["agent"] === "elena" && e["to"] === "nico")).toBe(true);
    expect(logs.some((e) => e["event"] === "triage" && e["agent"] === "elena" && e["to"] === "nico")).toBe(true);
    expect(engine.snapshot().nico?.stage).toBe("treated");
    expect(memories.some((m) => m.text.includes("Elena Quiroga"))).toBe(true);

    // Newly infected resident does NOT develop symptoms within an hour; takes >= 24h incubation.
    const newly = logs.find((e) => e["event"] === "infected");
    if (newly) {
      const id = String(newly["agent"]);
      const state = engine.snapshot()[id];
      expect((state?.mildAt ?? 0) - (state?.exposedAt ?? 0)).toBeGreaterThanOrEqual(1440);
    }

    // Advance 4+ days -> treated patient recovers and leaves isolation.
    const treatedAt = engine.snapshot().nico?.treatedAt ?? 1860;
    engine.step(treatedAt + config.recoveryMinutes + 30, stampOf(treatedAt + config.recoveryMinutes + 30), whereOf);
    expect(engine.snapshot().nico?.stage).toBe("recovered");
    expect(engine.mustIsolate("nico")).toBe(false);
  });

  it("never sheds virus immediately after catching it (waits for pre-symptomatic window)", () => {
    const logs: Record<string, unknown>[] = [];
    const where: Record<string, Whereabouts> = {
      nico: { place: "home-nico", moving: false },
      lucia: { place: "home-vega", moving: false },
      rosa: { place: "home-vega", moving: false },
      elena: { place: "same-post", moving: false },
    };
    const whereOf = (id: string): Whereabouts => where[id] ?? { moving: false };
    // Lucía starts freshly exposed with 48h (2880m) until onset and a 12h (720m) pre-symptomatic window.
    const engine = createContagion({
      ...config,
      initialInfected: ["lucia"],
      randomInitial: undefined,
      initialSymptomMinutes: [2880, 2880],
      presymptomaticMinutes: 720,
      baseSpreadPerMinute: 1,
    }, agents, {
      log: (fields) => logs.push(fields),
      act: () => undefined,
      remember: () => undefined,
      placeName: (id) => places[id] ?? id,
    }, () => 0.001);

    // First 24 hours together: Lucía is NOT infectious yet, so Rosa cannot catch it.
    engine.step(420, stampOf(420), whereOf);
    for (let m = 450; m <= 420 + 1440; m += 30) engine.step(m, stampOf(m), whereOf);
    expect(engine.snapshot().rosa?.stage).toBe("susceptible");

    // Enter final 12 hours before Lucía's onset (420 + 2880 - 720 = 2580): now Lucía is pre-symptomatic and can shed.
    engine.step(2610, stampOf(2610), whereOf);
    expect(engine.snapshot().rosa?.stage).toBe("exposed");
  });

  it("prioritises severe and elderly vulnerable residents over mild young cases", () => {
    const dispatches: string[] = [];
    const where: Record<string, Whereabouts> = {
      nico: { place: "dia-market", moving: false },
      rosa: { place: "home-rosa", moving: false },
      elena: { place: "same-post", moving: false },
    };
    const whereOf = (id: string): Whereabouts => where[id] ?? { moving: false };
    const engine = createContagion({
      ...config,
      initialInfected: ["nico", "rosa"],
      randomInitial: undefined,
      initialSymptomMinutes: [10, 10],
      prodromeMinutes: [10, 10],
      dispatchDelayMinutes: [60, 60],
      severeChance: 0.9,
    }, agents, {
      log: (fields) => { if (fields["event"] === "dispatch") dispatches.push(String(fields["to"])); },
      act: () => undefined,
      remember: () => undefined,
      placeName: (id) => places[id] ?? id,
    }, () => 0.01);

    engine.step(420, stampOf(420), whereOf);
    engine.step(435, stampOf(435), whereOf);
    engine.step(450, stampOf(450), whereOf);
    engine.step(500, stampOf(500), whereOf);
    expect(dispatches[0]).toBe("rosa");
  });
});

function scenario(overrides: Partial<ContagionConfig> = {}, roll = 0.5) {
  const where: Record<string, Whereabouts> = Object.fromEntries(agents.map((a) => [a.id, { place: a.home, moving: false }]));
  const locate = (id: string): Whereabouts => where[id] ?? { moving: false };
  const events: Record<string, unknown>[] = [];
  const trips: { id: string; to: string }[] = [];
  const engine = createContagion({
    ...config, randomInitial: undefined, initialSymptomMinutes: [10, 10], prodromeMinutes: [10, 10], dispatchDelayMinutes: [10, 10],
    baseSpreadPerMinute: 0, severeChance: 0, ...overrides,
  }, agents, {
    log: (event) => events.push(event),
    remember: () => undefined,
    act: (_id, _text, _reason, go) => { if (go && "to" in go && go.to) trips.push({ id: go.act_id, to: go.to }); },
    placeName: (id) => places[id] ?? id,
  }, () => roll);
  const step = (...times: number[]): void => { for (const m of times) engine.step(m, stampOf(m), locate); };
  step(0);
  return { engine, where, locate, events, trips, step };
}

describe("SAME 107 dispatch", () => {
  it("logs the household call once before dispatch and retries dropped acts without extending the deadline", () => {
    const { engine, locate, events, trips, step } = scenario({ initialInfected: ["nico", "rosa"] });
    step(10, 20, 29);
    expect(trips).toHaveLength(0);
    step(30, 44);
    expect(trips.map((t) => t.to)).toEqual(["home-rosa"]);
    step(45, 60, 75, 90);
    expect(trips.map((t) => t.to)).toEqual(["home-rosa", "home-rosa", "home-rosa", "home-rosa", "home-nico"]);
    expect(new Set(trips.map((t) => t.id)).size).toBe(trips.length);
    const calls = events.filter((e) => e["event"] === "call_107");
    expect(calls.map((e) => e["agent"])).toEqual(["nico", "rosa"]);
    expect(events.indexOf(calls[1]!)).toBeLessThan(events.findIndex((e) => e["event"] === "dispatch"));
    expect(engine.describe("nico", locate)).toContain("has called SAME 107");
  });

  it("does not let repeated redirects extend a stationary responder's deadline", () => {
    const { where, trips, step } = scenario({ initialInfected: ["nico", "rosa"] });
    step(30);
    where.rosa = { place: "dia-market", moving: false };
    step(60);
    where.rosa = { place: "home-rosa", moving: false };
    step(90);
    expect(trips.map((t) => t.to)).toEqual(["home-rosa", "dia-market", "home-nico"]);
  });

  it("retries a stalled return, then frees the responder for a waiting call", () => {
    const { where, trips, step } = scenario({ initialInfected: ["nico", "rosa"] });
    step(30);
    where.elena = { place: "home-rosa", moving: false };
    step(31, 56, 70);
    expect(trips.map((t) => t.to)).toEqual(["home-rosa", "same-post"]);
    step(71, 116);
    expect(trips.map((t) => t.to)).toEqual(["home-rosa", "same-post", "same-post", "home-nico"]);
  });

  it("requires confirmed stationary co-presence and waits for an ordinary patient to wake", () => {
    const { engine, where, events, step, locate } = scenario();
    step(30);
    where.elena = { place: "home-nico", moving: false };
    where.nico = { moving: false };
    step(31);
    where.nico = { place: "home-nico", moving: true };
    step(32);
    where.nico = { place: "home-nico", moving: false, sleeping: true };
    step(33);
    where.nico.sleeping = false;
    where.elena.moving = true;
    step(34);
    expect(engine.clinicalStage("nico")).toBe("symptomatic");
    expect(engine.urgency("home-nico", locate)).toBe(2);
    where.elena.moving = false;
    step(35);
    expect(engine.snapshot().nico?.treatedAt).toBe(35);
    expect(events.filter((e) => e["event"] === "triage")).toHaveLength(1);
    expect(engine.urgency("home-nico", locate)).toBe(3);
    where.nico = { moving: true };
    expect(engine.urgency("home-nico", locate)).toBe(0);
  });

  it("makes an emergency wake-up explicit and follows a patient to their new location", () => {
    const { where, trips, events, step } = scenario({ severeChance: 1 });
    step(30);
    where.nico = { place: "home-vega", moving: false, sleeping: true };
    step(31);
    expect(trips.at(-1)?.to).toBe("home-vega");
    where.elena = { place: "home-vega", moving: false };
    step(32);
    expect(events.find((event) => event["event"] === "triage")?.["text"]).toContain("woke and examined Nico");
  });

  it.each([0, 1])("releases interrupted calls and isolates sick responders until recovery (severity chance %i)", (severeChance) => {
    const { engine, where, locate, events, trips, step } = scenario({
      initialInfected: ["elena"], initialSymptomMinutes: [30, 30], randomInitial: { pool: ["nico"], count: 1 },
      randomInitialSymptomMinutes: [10, 10], recoveryMinutes: 60, severeChance,
    });
    step(30);
    expect(trips.at(-1)?.to).toBe("home-nico");
    where.elena = { place: "home-nico", moving: false };
    step(40);
    expect(trips.at(-1)?.to).toBe("same-post");
    expect(engine.mustIsolate("elena")).toBe(true);
    expect(engine.describe("elena", locate)).toContain("off duty");
    where.elena = { place: "same-post", moving: false };
    step(41, 99);
    expect(events.filter((e) => e["event"] === "dispatch")).toHaveLength(1);
    expect(events.some((e) => e["event"] === "triage")).toBe(false);
    step(100);
    expect(engine.mustIsolate("elena")).toBe(false);
    expect(engine.clinicalStage("elena")).toBe("recovered");
    expect(trips.map((t) => t.to)).toEqual(["home-nico", "same-post", "home-nico"]);
    expect(events.filter((e) => e["event"] === "call_107")).toHaveLength(1);
  });
});

describe("elapsed exposure", () => {
  it("counts the whole infectious interval and reduces risk if either person sleeps", () => {
    const outcome = (sleeping?: string, incubation = 200) => {
      const { engine, where, step } = scenario({
        initialSymptomMinutes: [incubation, incubation], presymptomaticMinutes: 200, baseSpreadPerMinute: 0.01, asymptomaticFactor: 1,
      });
      where.nico = { place: "home-vega", moving: false, sleeping: sleeping === "nico" };
      where.lucia = { place: "home-vega", moving: false, sleeping: sleeping === "lucia" };
      step(100);
      return engine.snapshot().lucia?.stage;
    };
    // A 0.5 draw succeeds at 100 minutes (~63%), but not at 30 minutes (~26%) or asleep (~30%).
    expect(outcome()).toBe("exposed");
    expect(outcome("nico")).toBe("susceptible");
    expect(outcome("lucia")).toBe("susceptible");
    expect(outcome(undefined, 270)).toBe("susceptible");
  });

  it("can recover without symptoms, a visible diagnosis or a call", () => {
    const { engine, events, locate, step } = scenario({}, 0.9);
    step(10, 100);
    expect(engine.snapshot().nico?.stage).toBe("recovered");
    expect(engine.clinicalStage("nico")).toBeUndefined();
    expect(engine.describe("nico", locate)).toBe("");
    expect(events.map((e) => e["event"])).toEqual(["seeded", "recovered"]);
  });
});

describe("mind-driven LLM agency", () => {
  it("lets LLM residents and LLM responders drive 107 calls, dispatch, and triage instead of scripted puppets", () => {
    const logs: Record<string, unknown>[] = [], acts: string[] = [], wakes: string[] = [];
    const where: Record<string, Whereabouts> = {
      nico: { place: "home-nico", moving: false },
      elena: { place: "same-post", moving: false },
    };
    const contagion = createContagion(config, [
      { id: "nico", name: "Nico Costa", home: "home-nico", age: 28, body: "llm" },
      { id: "elena", name: "Elena Quiroga", home: "same-post", age: 31, body: "llm" },
    ], {
      log: (fields) => logs.push(fields),
      act: (agentId, text, reason) => acts.push(agentId + ":" + reason + ":" + text),
      remember: () => undefined,
      placeName: (id) => places[id] ?? id,
      wake: (agentId, why) => wakes.push(agentId + ":" + why),
    }, () => 0.1);

    for (let m = 0; m <= 900; m += 30) contagion.step(m, "m=" + m, (id) => where[id]!);
    expect(["symptomatic", "severe"]).toContain(contagion.snapshot()["nico"]?.stage);
    expect(logs.some((e) => e["event"] === "call_107")).toBe(false);
    expect(logs.some((e) => e["event"] === "dispatch")).toBe(false);
    expect(acts.some((a) => a.startsWith("elena:"))).toBe(false);
    expect(wakes.some((w) => w.startsWith("nico:"))).toBe(true);
    expect(contagion.describe("nico", (id) => where[id]!)).toContain("phone @elena");

    expect(contagion.recordCall107("nico", "elena", 905, "15:05", (id) => where[id]!)).toBe(true);
    expect(logs.some((e) => e["event"] === "call_107" && e["agent"] === "nico")).toBe(true);
    expect(wakes.some((w) => w.startsWith("elena:107 call"))).toBe(true);
    expect(contagion.describe("elena", (id) => where[id]!)).toContain("Pending SAME 107 calls: Nico Costa at Nico's flat");

    expect(contagion.treatPatient("elena", "nico", 910, "15:10", (id) => where[id]!)).toBe(false);
    where["elena"] = { place: "home-nico", moving: false };
    expect(contagion.treatPatient("elena", "nico", 920, "15:20", (id) => where[id]!)).toBe(true);
    expect(contagion.snapshot()["nico"]?.stage).toBe("treated");
    expect(logs.some((e) => e["event"] === "triage" && e["agent"] === "elena" && e["to"] === "nico")).toBe(true);
  });
});
