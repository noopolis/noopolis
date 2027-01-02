// A run that stops and is opened again goes on exactly as one that never stopped: everybody remembers what they lived.
import { describe, expect, it, vi } from "vitest";
import type { LivedStore } from "../src/simulation/live/index.ts";
import { livedStamp, openLived, type LivedHead, type LivedRow, type PastStep } from "./lived-tape.ts";
import { observedSteps, type Pace } from "./observed-steps.ts";
import { seenReader, seenWriter } from "./seen-delta.ts";
import { mind } from "./society-autonomy-fixture.ts";
import type { AgentMindSpec } from "./society-bodies.ts";
import { addMemory, holdMemory, listMemories, resetMemoryBanks } from "./society-memory.ts";
import { startSociety } from "./society-mind.ts";
import type { WorldObservation } from "./society-observation.ts";

function inMemory(): LivedStore<LivedHead, LivedRow> & { kept: Map<number, LivedRow> } {
  let head: LivedHead | undefined;
  const kept = new Map<number, LivedRow>();
  return {
    kept,
    head: async () => structuredClone(head),
    begin: async (next) => { head = structuredClone(next); kept.clear(); },
    async *rows(until) { for (const [tick, row] of [...kept].sort(([a], [b]) => a - b)) if (tick < until) yield [tick, structuredClone(row)]; },
    put: async (tick, row) => { kept.set(tick, structuredClone(row)); },
    cut: async (from) => { for (const tick of kept.keys()) if (tick >= from) kept.delete(tick); },
  };
}
const person = (id: string, other: string, more: Partial<AgentMindSpec> = {}): AgentMindSpec => ({ id, name: id[0]!.toUpperCase() + id.slice(1),
  body: "llm", rules: "stochastic", home: "flat", voice: false, age: 34, knows: [other], traits: ["warm"], ties: [{ other, type: "Is partnered with", strength: 5 }], ...more });
const people = [person("ana", "ben", { items: [{ id: "k", label: "house keys", kind: "tool", count: 1 }], day: [{ at: 428, to: "shop", by: "foot" }] }), person("ben", "ana")];
const places = [{ id: "flat", name: "The flat", kind: "home" as const }, { id: "shop", name: "The shop", kind: "shop" as const, members: [] }];
const request = { agents: people, places, seed: "small", mindConfig: { preset: "deep", psyche: "jungian", deliberation: "adaptive", personal: { mode: "plain", expression: "personal" } } as const };

/** A street of one minute between the flat and the shop. An act of one step moves the body on the next. */
function street() {
  const where = new Map(people.map(({ id }) => [id, { place: "flat" as string | undefined, to: "", since: 0 }]));
  let acts: { agent: string; to: string }[] = [];
  return {
    act(event: object): void { const { agent, go } = event as { agent?: string; go?: { to?: string } }; if (agent && go?.to) acts.push({ agent, to: go.to }); },
    /** The page closed: what was decided on the shown step had not reached the world. */
    lose(): void { acts = []; },
    at(tick: number): WorldObservation {
      for (const { agent, to } of acts.splice(0)) if (where.get(agent)!.place !== to) where.set(agent, { place: undefined, to, since: tick });
      for (const body of where.values()) if (!body.place && tick - body.since >= 60) body.place = body.to;
      const sec = 7 * 3600 + tick;
      return { tick, time: "07:" + String(Math.floor(tick / 60)).padStart(2, "0"), minute: 420 + Math.floor(tick / 60), day: 0, simTimeSec: sec,
        agents: [...where].map(([id, { place, to }]) => place ? { id, place, moving: false, nearby: [] } : { id, to, moving: true, nearby: [] }) };
    },
  };
}

async function open(store: ReturnType<typeof inMemory>, city: ReturnType<typeof street>, events: object[], resumeAt?: number, agents = people) {
  const posted: object[] = [], data = { ...request, agents };
  const lived = await openLived({ project: "small", stamp: livedStamp(data), resumeAt, store,
    post: (event) => { posted.push(event); if (Reflect.get(event, "kind") === "act") city.act(event); } });
  const society = await startSociety(mind, { ...data, models: {}, narrator: null, local: null, beatMs: 0, councilMode: "selective", post: lived.run.post });
  let pace = -1, fault: unknown;
  const steps = observedSteps((next: Pace) => { pace = next.tick; }, (error) => { fault = error; });
  steps.open(society, lived.run);
  const play = async (from: number, to: number): Promise<void> => {
    for (let tick = from; tick <= to; tick++) {
      steps.observe(city.at(tick));
      await vi.waitFor(() => { if (fault) throw fault; expect(pace).toBeGreaterThanOrEqual(tick); }, { interval: 0, timeout: 20_000 });
    }
    events.push(...posted.splice(0).filter((event) => !["state", "typing"].includes(String(Reflect.get(event, "kind")))));
  };
  const close = (): void => { steps.close(); society.stop(); };
  return { play, close, lost: lived.lost, steps, record: async () => (await society.files()).find((file) => file.path.endsWith("world.jsonl"))!.text };
}

const kindOf = (event: object): string => String(Reflect.get(event, "kind"));

describe("a run opened again", () => {
  it("goes on exactly as one that never stopped, also from the step on which somebody just decided to leave", async () => {
    resetMemoryBanks();
    const whole: object[] = [], city = street(), one = await open(inMemory(), city, whole), left: number[] = [];
    for (let tick = 0; tick <= 900; tick++) {
      const before = whole.length;
      await one.play(tick, tick);
      if (whole.slice(before).some((event) => Reflect.get(event, "go"))) left.push(tick);
    }
    const expected = await one.record();
    one.close();
    expect(left.length).toBeGreaterThan(0);
    expect(expected.split("\n").length).toBeGreaterThan(40);

    // The second one is saved while somebody is on the street.
    for (const saved of [left[0]!, 500]) {
      resetMemoryBanks();
      const store = inMemory(), other = street(), first: object[] = [], again: object[] = [];
      const before = await open(store, other, first);
      await before.play(0, saved);
      before.close();
      other.lose();
      const back = await open(store, other, again, saved);
      // The page shows the saved step again; the people already saw it.
      await back.play(saved, 900);
      expect(back.lost).toBe(false);
      expect(await back.record()).toBe(expected);
      const past = again.filter((event) => kindOf(event) === "past").flatMap((event) => (event as { steps: PastStep[] }).steps), live = again.filter((event) => kindOf(event) !== "past");
      const shown = first.filter((event) => ["spot", "home-action", "gesture", "dish", "things", "sleep", "cognition", "worn"].includes(kindOf(event))), events = past.flatMap((step) => step.events);
      expect(events.length).toBeGreaterThan(0);
      expect(events).toEqual(shown.slice(0, events.length));
      expect(past.every((step) => step.tick < saved)).toBe(true);
      expect(live.length).toBeGreaterThan(0);
      expect(live).toEqual(whole.slice(-live.length));
      back.close();
    }
  }, 60_000);

  it("starts afresh when the people or the rules changed, and says so", async () => {
    const store = inMemory(), city = street(), first = await open(store, city, []);
    await first.play(0, 5);
    first.close();
    const other = await open(store, city, [], 5, [people[0]!]);
    expect(other.lost).toBe(true);
    expect(store.kept.size).toBe(0);
    other.close();
  });

  it("says when a step was lived in another way, and keeps no step beyond the saved moment", async () => {
    const store = inMemory(), city = street(), first = await open(store, city, []);
    await first.play(0, 20);
    first.close();
    const row = store.kept.get(3)!;
    store.kept.set(3, { ...row, did: "something else" });
    const posted: object[] = [], lived = await openLived({ project: "small", stamp: livedStamp(request), resumeAt: 10, store, post: (event) => { posted.push(event); } });
    const society = await startSociety(mind, { ...request, models: {}, narrator: null, local: null, beatMs: 0, councilMode: "selective", post: lived.run.post });
    expect(await lived.run.relive(async (seen) => { society.observe(seen); if (seen.tick) society.step(); await society.idle(); }, () => {})).toBe(9);
    expect(lived.run.shown()?.tick).toBe(10);
    expect(JSON.stringify(posted)).toContain("step 3 and later");
    expect([...store.kept.keys()].every((tick) => tick < 10)).toBe(true);
    society.stop();
  });
});

it("keeps only what changed between two steps and gives every step back whole", () => {
  const write = seenWriter(), read = seenReader(), city = street();
  city.act({ agent: "ana", go: { to: "shop" } });
  const steps = Array.from({ length: 90 }, (_, tick) => ({ ...city.at(tick), ...(tick % 30 === 7 && { weather: { rain: 1, wind: 2 } as never }) }));
  const rows = steps.map(write);
  expect(rows.map(read)).toEqual(steps);
  expect(rows[20]!.agents).toEqual([]);
  expect(rows[20]!.full).toBeUndefined();
});

it("adds no memory twice while a saved run is lived again", async () => {
  resetMemoryBanks();
  holdMemory(true);
  await addMemory(mind, "ana", "The lamp is new.");
  holdMemory(false);
  expect(await listMemories(mind, "ana")).toEqual([]);
});
