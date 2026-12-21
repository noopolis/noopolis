import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { readDesign } from "./design-io.ts";
import { installSceneDynamics } from "./scene-compile.ts";
import type { SimWorld } from "./simfile.ts";

const example = new URL("../../../../skills/noopolis-simulation/references/supermarket.noopolis.json", import.meta.url);
const market = readDesign(readFileSync(example, "utf8"));
const world = (): SimWorld => ({ simfile_version: "0.2", name: "trace", clock: { tick: "1s" } });

test("upgrading a trace retains unrelated variables and serializes native probes", () => {
  const variable = { scope: "global", range: "0..10", initial: 4 };
  const out = installSceneDynamics(market, { ...world(), variables: { weather: variable } });
  expect(out.variables?.weather).toEqual(variable);
  expect(out.clock).toMatchObject({ sim_per_tick: "60s", seed: "morning-market" });
  expect(out.simfile_version).toBe("0.3");
  expect(out.dynamics).toBeUndefined();
  expect(out.probes?.scene_served).toMatchObject({ expect: { at_end: true } });
  expect(out.external_inputs).toMatchObject({ door: { to: "scene_count_line" }, van: { to: "scene_count_bread" } });
});

test("rejects trusted modules, duplicate channels and reserved names", () => {
  expect(() => installSceneDynamics(market, Object.assign(world(), { dynamics: { module: "./runtime" } }))).toThrow(/module/);
  expect(() => installSceneDynamics(market, { ...world(), external_inputs: {} })).toThrow(/external inputs/);
  expect(() => installSceneDynamics(market, { ...world(), probes: { scene_empty: {} } })).toThrow(/scene_empty/);
});
