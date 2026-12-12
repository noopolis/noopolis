import { expect, test } from "vitest";
import { compilePopulation, type PopulationPlace } from "./compile.ts";
import { mergePopulation } from "./merge.ts";
import type { PopulationSettings } from "./schema.ts";

const place = (id: string, kind: string): PopulationPlace => ({
  id, kind, isHome: kind === "home", affordances: [{ kind, satisfies: [kind] }],
});
const places = [place("house", "home"), place("store", "work"), place("bank", "work")];

const preset: PopulationSettings = { groups: [
  { id: "staff", label: "Staff", size: { count: 100 }, home: { affordance: "home" }, work: { affordance: "work", places: ["store"] },
    routine: { activities: [{ id: "shift", need: "work", at: "work", start: "09:00", stay: 480 }] } },
  { id: "stock", label: "Stock", parent: "staff", size: { share: 0.5 } },
  { id: "cashiers", label: "Cashiers", parent: "staff", size: { share: 0.3 } },
  { id: "clerks", label: "Clerks", parent: "staff", size: { share: 0.2 }, work: { affordance: "work", places: ["bank"] } },
] };

test("city shares and project overrides allocate exact jobs to real sites", () => {
  const compile = (settings: PopulationSettings) => compilePopulation({ places, settings, seed: "jobs" }).cohorts;
  const jobs = compile(preset);
  expect([jobs.stock?.count, jobs.cashiers?.count, jobs.clerks?.count]).toEqual([50, 30, 20]);
  expect(jobs.cashiers?.anchors).toEqual({ home: ["house"], work: ["store"] });
  expect(jobs.clerks?.anchors).toEqual({ home: ["house"], work: ["bank"] });
  const override = mergePopulation(preset, { groups: [{ id: "staff", label: "Local staff", flowWindowSeconds: 30, size: { count: 20 } }] });
  const local = compile(override);
  expect(jobs.stock).not.toHaveProperty("flow_window_seconds");
  expect(local.cashiers?.flow_window_seconds).toBe(30);
  expect([local.stock?.count, local.cashiers?.count, local.clerks?.count]).toEqual([10, 6, 4]);
  expect(() => compilePopulation({ places: places.slice(0, 2), settings: preset, seed: "jobs" })).toThrow("No eligible work at bank");
});
