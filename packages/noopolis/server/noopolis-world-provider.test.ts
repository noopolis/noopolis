import assert from "node:assert/strict";
import type { DynamicsInitializeContext, ReadonlyDynamicsJsonObject } from "simfile/dynamics";
import { test } from "vitest";
import { createDynamicsProvider } from "../exports/composed/world/provider.mjs";

// The composed host supplies these optional fields. simfile 0.0.3 predates their
// declaration. Keep the base provider contract from the package for every other field.
declare module "simfile/dynamics" {
  interface DynamicsStepInput {
    readonly world_context?: {
      occupancy: Record<string, string[]>;
      variables: Record<string, number>;
      sim_time: number;
    };
  }
  interface DynamicsProviderStepResult {
    variable_updates?: Record<string, number>;
  }
}

const context = (config: ReadonlyDynamicsJsonObject, seed = "almagro-e2e"): DynamicsInitializeContext => ({
  config,
  provenance: {
    api_version: "simfile.dynamics-provider.v1", provider_id: "noopolis-world", provider_version: "test",
    state_schema_version: "test", module: "world/provider.mjs", node_version: process.version, numeric_model: "ieee754-binary64",
    provider_dependencies: {}, config_sha256: "0".repeat(64), module_sha256: "0".repeat(64),
  },
  seed,
  sim_seconds_per_tick: 60,
});

const action = (sequence: number, actor: string, name: string, input: ReadonlyDynamicsJsonObject) => ({
  action: name,
  actor,
  input,
  sequence,
  target: `entity:${actor}`,
});

test("noopolis-world preserves legacy zero-config snapshot parity and rejects unknown actions", () => {
  const provider = createDynamicsProvider();
  provider.initialize(context({ participants: ["mara", "julian"] }));
  assert.deepEqual(provider.snapshot(), { elapsed_seconds: 0, participants: ["mara", "julian"] });
  const step = provider.step({ actions: [action(1, "mara", "unknown:verb", {})], dt_seconds: 60, sim_time: 60, tick: 0 });
  assert.deepEqual(step.action_results, [{ accepted: false, code: "no_actions_in_noopolis_world", sequence: 1 }]);
  assert.deepEqual(step.events, []);
  assert.equal(step.variable_updates, undefined);
  assert.deepEqual(provider.snapshot(), { elapsed_seconds: 60, participants: ["mara", "julian"] });
});

test("noopolis-world runs economy, clothing, items and seeded contagion with deterministic snapshot/restore", () => {
  const config = {
    participants: ["mara", "julian", "nico", "elena"],
    writes: ["active_cases", "severe_cases", "treated_cases", "total_payments", "total_payment_volume", "total_wages"],
    accounts: { mara: 100, "dia-market": 500, elena: 50 },
    items: { "dia-market": { flour: 3 } },
    contagion: { initialInfected: ["nico"], baseSpreadPerMinute: 0.25, incubationMinutes: 1, prodromeMinutes: 1, recoveryMinutes: 60, severeChance: 1, treatedFactor: 0.1 },
  };
  const run = (splitAt?: number) => {
    const p = createDynamicsProvider();
    p.initialize(context(config, "seed-42"));
    const results = [];
    for (let tick = 0; tick < 6; tick += 1) {
      if (splitAt === tick) {
        const snap = p.snapshot();
        p.restore(JSON.parse(JSON.stringify(snap)) as ReturnType<typeof p.snapshot>);
      }
      const actions = tick === 0
        ? [
          action(1, "mara", "payment:transfer", { from: "mara", to: "dia-market", amount: 15.5, place: "dia-market" }),
          action(2, "dia-market", "wage:pay", { from: "dia-market", to: "elena", amount: 40, place: "same-post" }),
          action(3, "mara", "clothing:dress", { slot: "outerwear", garment: "coat" }),
          action(4, "dia-market", "item:transfer", { to: "mara", item: "flour", qty: 1 }),
        ]
        : tick === 3
          ? [action(5, "elena", "health:treat", { patient: "nico" })]
          : [];
      results.push(p.step({
        actions,
        dt_seconds: 60,
        sim_time: (tick + 1) * 60,
        tick,
        world_context: { occupancy: { "dia-market": ["nico", "mara"], "home-mara-julian": ["julian"] }, sim_time: (tick + 1) * 60, variables: {} },
      }));
    }
    return { results, finalSnapshot: p.snapshot() };
  };

  const full = run();
  const restored = run(2);
  assert.deepEqual(restored, full);

  const first = full.results[0];
  assert.ok(first);
  assert.equal(first.action_results.every((r) => r.accepted), true);
  assert.ok(first.events.some((e) => e.kind === "economy.payment"));
  assert.ok(first.events.some((e) => e.kind === "economy.wage"));
  assert.ok(first.events.some((e) => e.kind === "clothing.changed"));
  assert.ok(first.events.some((e) => e.kind === "item.transferred"));
  assert.equal(first.variable_updates?.total_payments, 1);
  assert.equal(first.variable_updates?.total_payment_volume, 15.5);
  assert.equal(first.variable_updates?.total_wages, 1);
  assert.ok(full.results.flatMap((r) => r.events).some((e) => e.kind === "health.severe" && e.payload.patient === "nico"));
  assert.ok(full.results.flatMap((r) => r.events).some((e) => e.kind === "health.treated" && e.payload.patient === "nico"));

  // Unauthorized cross-account debit is rejected and snapshot/restore preserves unsigned RNG state bit-identically
  const guard = createDynamicsProvider();
  guard.initialize(context(config, "seed-42"));
  const beforeSnap = guard.snapshot();
  guard.restore(JSON.parse(JSON.stringify(beforeSnap)) as ReturnType<typeof guard.snapshot>);
  assert.deepEqual(guard.snapshot(), beforeSnap);
  const stolen = guard.step({
    actions: [action(1, "agent:mara", "payment:transfer", { from: "elena", to: "mara", amount: 10 })],
    dt_seconds: 60, sim_time: 60, tick: 0,
  });
  assert.deepEqual(stolen.action_results, [{ accepted: false, code: "unauthorized_debit", sequence: 1 }]);
});
