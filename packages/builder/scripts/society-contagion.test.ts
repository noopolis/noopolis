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
