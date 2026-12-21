// NOOPOLIS_JUMP_CITY=berlin NOOPOLIS_JUMP_SEED=0 pnpm exec vitest run city-jump.test.ts
// Keep each full city comparison in its own process and out of the default test suite.
import { benchmarkTimer } from "../../../scripts/benchmark-driver.ts";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "vitest";
import { compileProject, validateSociety } from "@noopolis/model";
import { amsterdamSociety, berlinSociety } from "../../simulation/cities/index.ts";
import { liveSessionFiles, engineModule, sessionInput, type LiveSession, type LiveStep, type SessionInput, type SimEvent } from "../../simulation/live/index.ts";
import { getSocietyEconomySummary } from "./agent-needs.ts";

const city = process.env["NOOPOLIS_JUMP_CITY"], seed = process.env["NOOPOLIS_JUMP_SEED"] ?? "0";

test.skipIf(!city)("a full city jump preserves counts, vehicles, credits, sales and every event total", async () => {
  assert(city === "amsterdam" || city === "berlin");
  assert(/^\d+$/.test(seed));
  const society = validateSociety(city === "amsterdam" ? amsterdamSociety() : berlinSociety());
  const input = sessionInput(compileProject(society, liveSessionFiles));
  if (seed !== "0") {
    input.seed += "-" + seed;
    if (input.settings.populationDay) input.settings.populationDay.seed += "-" + seed;
  }
  const engine: { createSession(input: SessionInput, wasm: boolean, record: boolean): LiveSession } =
    await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
  const tickAt = (hour: number) => Math.round((hour * 60 - input.settings.startMinute) / (input.minutesPerTick ?? 1));
  const digest = (data: unknown) => createHash("sha256").update(JSON.stringify(data)).digest("hex");

  function measure(jump: boolean) {
    const session = engine.createSession(input, true, false);
    assert(session.seekCoarse);
    const snapshots = [];
    for (const tick of [tickAt(15), tickAt(23), tickAt(23) + 1]) {
      const events: Record<string, number> = {};
      let sales = 0;
      const tally = (rows: readonly SimEvent[]) => {
        for (const event of rows) {
          events[event.kind] = (events[event.kind] ?? 0) + 1;
          if (event.kind === "population.work") {
            const value = event.payload.value;
            assert(value && typeof value === "object" && "sales" in value && typeof value.sales === "number");
            sales += value.sales;
          }
        }
      };
      const timer = benchmarkTimer();
      let step: LiveStep;
      do {
        if (jump && tick <= tickAt(23)) step = session.seekCoarse(Math.min(tick + 1, session.tick + 32), 0, undefined, undefined, true, tally);
        else {
          step = session.step();
          tally(step.events);
        }
      } while (session.tick <= tick);
      const ms = timer && Math.round(timer());
      const { frame, sample } = step;
      assert.equal(sample.tick, tick);
      assert(sample.crowd);
      const { at, travelling, detail } = sample.crowd;
      const parked = "parked" in sample.crowd ? sample.crowd.parked : undefined;
      const { totalCredits } = getSocietyEconomySummary(society, frame, input.settings.anchors);
      assert.equal(typeof totalCredits, "number");
      snapshots.push({ tick, at, travelling, parked, parkedAt: frame.parkedAt, vehicles: frame.vehicles, totalCredits, events,
        sales, variables: sample.variables, occupancy: sample.occupancy, transit: digest(sample.transit), walks: digest(detail ?? null) });
      console.log({ city, seed, jump, tick, ms, travelling, vehicles: frame.vehicles?.length, totalCredits, sales, events });
    }
    return snapshots;
  }

  const played = measure(false);
  assert.deepEqual(measure(true), played);
}, 1_800_000);
