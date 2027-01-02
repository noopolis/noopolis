import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { checkTemperaturePair, comparisonInputs, matchedKey, reviewerSetting, sceneContext } from "./interaction-setting.ts";

const project = {
  id: "demo", people: [{ id: "j", mind: { body: "llm" }, instructions: "do not publish", trips: [
    { from: "a", to: "b", departure: "09:10" },
  ] }], accounts: [{ id: "a", balance: 100 }],
};
const settings = { startMinute: 540, beatTicks: 1, historyWakes: 16, simLatencyMs: 0, councilMode: "selective",
  mindConfig: { preset: "deep", deliberation: "adaptive" } };
const meta = { files: [], model: { source: "endpoint", model: "my-model" }, seed: "a", comparison: comparisonInputs(project, settings) };

test("matched reviews catch scene drift, a model change or one scheduling change", () => {
  const key = matchedKey(meta);
  const different = [
    { seed: "b" }, { model: { ...meta.model, model: "other" } },
    { comparison: comparisonInputs({ ...project, accounts: [{ id: "a", balance: 0 }] }, settings) },
    { comparison: comparisonInputs({ ...project, people: [{ id: "j", mind: { body: "mechanical" } }] }, settings) },
    ...[{ beatTicks: 2 }, { startMinute: 546 }, { historyWakes: 3 }, { requestPolicy: "serial-seeded-v1" }, { actionFormat: "schema-v1" }, { simLatencyMs: 2000 },
      { councilMode: "always" }, { mindConfig: { ...settings.mindConfig, deliberation: "s1" } }]
      .map(change => ({ comparison: comparisonInputs(project, { ...settings, ...change }) })),
  ];
  for (const change of different) expect(matchedKey({ ...meta, ...change })).not.toBe(key);
  const reordered = { accounts: project.accounts, people: project.people, id: project.id };
  expect(matchedKey({ ...meta, comparison: comparisonInputs(reordered, settings), runId: "other" })).toBe(key);
  expect(JSON.stringify(meta.comparison)).not.toContain("do not publish");
  for (const patch of [{ files: undefined }, { comparison: undefined }, { comparison: {} }, { seed: undefined }, { model: {} }]) {
    expect(() => matchedKey({ ...meta, ...patch })).toThrow("Matched review");
  }
});

test("a same-ID scene with a different departure cannot provide a judge's background", async t => {
  const dir = await mkdtemp(join(tmpdir(), "noopolis-setting-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, "scene.json");
  await writeFile(path, JSON.stringify({ society: project }));
  const original = await reviewerSetting(path, project.id, meta.comparison);
  expect(original).toContain("09:10");
  expect(original).not.toContain("do not publish");
  await writeFile(path, JSON.stringify(project).replace("09:10", "10:10"));
  await expect(reviewerSetting(path, project.id, meta.comparison)).rejects.toThrow("background differs");
  expect(await reviewerSetting(undefined, project.id, meta.comparison)).toBe("");
  expect(await reviewerSetting(path, project.id)).toContain("10:10");
});

test("use only the household roster and explicitly labelled children from the review background", () => {
  const doc = { ...project, teams: [{ groupType: "Household", id: "a" }, { groupType: "Class", id: "b" }],
    people: [{ id: "j", teamIds: ["a"] }, { id: "c", householdRole: "child", teamIds: ["a", "b"], instructions: "private" }] };
  const context = sceneContext({ society: doc }, project.id);
  expect(context.households).toEqual([{ home: "a", members: ["j", "c"], children: ["c"] }]);
  expect(JSON.stringify(context)).not.toContain("private");
  expect(sceneContext(project, project.id).households).toEqual([]);
});

test("record multi-person households without a child for shared room observations", () => {
  const teams = [{ groupType: "Household", id: "flat" }, { groupType: "Work", id: "office" }];
  const residents = ["a", "b"].map(id => ({ id, teamIds: ["flat", "office"] }));
  const homes = (people: typeof residents) => sceneContext({ ...project, teams, people }, project.id).households;
  expect(homes(residents)).toEqual([{ home: "flat", members: ["a", "b"], children: [] }]);
  expect(homes(residents.slice(0, 1))).toEqual([{ home: "flat", members: ["a"], children: [] }]);
  expect(homes([])).toEqual([]);
  expect(homes([...residents, ...residents])).toEqual([]);
});

test("temperature trials keep the ordinary key strict and vary exactly one recorded setting", () => {
  const run = (actionTemperature: number, patch = {}) => {
    const format = { actionFormat: "schema-v1", actionTemperature };
    return { ...meta, model: { ...meta.model, ...format }, comparison: comparisonInputs(project, { ...settings, ...format, ...patch }) };
  };
  const a = run(0.55), b = run(0.85);
  expect(matchedKey(a)).not.toBe(matchedKey(b));
  expect(matchedKey(a)).toEqual(matchedKey(run(0.55)));
  checkTemperaturePair([a, b]);
  checkTemperaturePair([b, run(0)]);
  for (const other of [a, meta, { ...b, model: a.model }, { ...b, comparison: a.comparison },
    { ...b, model: meta.model }, { ...b, seed: "other" }, { ...b, model: { ...b.model, model: "other" } },
    { ...b, model: { ...b.model, actionFormat: "native" } }, run(0.85, { historyWakes: 3 }), run(10)]) {
    expect(() => checkTemperaturePair([a, other])).toThrow();
  }
  expect(() => matchedKey({ ...a, model: b.model })).toThrow();
  expect(() => checkTemperaturePair([a, b, run(0)])).toThrow();
  expect(() => checkTemperaturePair([a])).toThrow();
});
