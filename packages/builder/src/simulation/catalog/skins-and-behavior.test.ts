// The harness invariants of the skin and behavior split: a skin is looks only, and a behavior preset
// changes the compiled world in exactly the ways it declares.
import { test } from "vitest";
import assert from "node:assert/strict";
import { setImmediate as yieldToWorker } from "node:timers/promises";
import {
  compileProject, entryRef, lineTuning, parseEntryRef, parseProjectWorld, parseRegistryIndex, registryBehaviorCatalog, registrySkinCatalog, setSkin,
  tickMinutes, transportKindIds, transportNetworks, validateSociety, chosenSkin, type BehaviorSettings, type ProjectFiles, type Society,
} from "@noopolis/model";
import registry from "@noopolis/registry/registry.json" with { type: "json" };
import { liveSessionFiles } from "../live/index.ts";
import { registryDocument } from "./projects.ts";

const { entries } = parseRegistryIndex(registry);
const skins = registrySkinCatalog(registry), behaviors = registryBehaviorCatalog(registry);
const projects = entries.filter((entry) => entry.kind !== "behavior" && entry.kind !== "layout" && entry.kind !== "blueprint" && entry.kind !== "population").map((entry) => entryRef(entry));
const compile = (project: Society): ProjectFiles => compileProject(project, liveSessionFiles);
const text = (files: ProjectFiles): Record<string, string> => Object.fromEntries(Object.entries(files).map(([k, v]) => [k, String(v)]));

interface Stop { id: string; dwell_ticks: number; travel_ticks: number }
interface World {
  clock: { sim_per_tick?: string };
  services?: Record<string, { mode: string; terminal?: string; stops: Stop[] }>;
  bodies?: Record<string, { service?: { line?: string } }>;
  routes?: Record<string, { mode?: string }>;
}
const world = (files: ProjectFiles): World =>
  parseProjectWorld(files, files["preview/Simfile"] ? "preview/Simfile" : "Simfile").world as World;
const withBehavior = (project: Society, settings: BehaviorSettings): Society => ({ ...structuredClone(project), behaviorSettings: settings });

// The loops below compile every registry project several times. Each project yields to the event loop once, so the
// worker answers the runner's progress calls instead of starving them past vitest's 60 second RPC timeout.
// With all real-city and grid skins, the full matrix runs ~135 s on a single worker, past the 120 s default.
test("every registry project compiles byte-identical in every other skin on the same engine", async () => {
  for (const ref of projects) {
    await yieldToWorker();
    const project = validateSociety(registryDocument(ref));
    const own = skins.get(chosenSkin(project));
    assert.ok(own, ref + " names its skin");
    const before = text(compile(project));
    const others = skins.all.filter((skin) => skin.engine === own.engine && skin.id !== own.id);
    for (const other of others) {
      const dressed = structuredClone(project);
      setSkin(dressed, dressed, other.id);
      assert.deepEqual(text(compile(dressed)), before, ref + " dressed as " + other.id);
    }
  }
}, 300_000);

test("modern-city is today's default behavior: every registry project compiles byte-identical under it", async () => {
  for (const ref of projects) {
    await yieldToWorker();
    const project = validateSociety(registryDocument(ref));
    if (project.behavior) continue;
    assert.deepEqual(text(compile({ ...project, behavior: "behavior/modern-city" })), text(compile(project)), ref);
  }
});

test("a project's own settings override its preset, field by field", () => {
  const project = validateSociety(registryDocument("society/canal-ward"));
  const preset = compile({ ...project, behavior: "behavior/historical-rome" });
  const own = compile({ ...withBehavior(project, { transport: { bus: { speed: 12, dwell: 15 } } }), behavior: "behavior/historical-rome" });
  const buses = (files: ProjectFiles) => Object.values(world(files).services ?? {}).filter((line) => line.mode === "bus");
  assert.notDeepEqual(buses(own), buses(preset));
  assert.equal(Object.values(world(own).bodies ?? {}).filter((body) => body.service?.line?.startsWith("bus-line/")).length, 1,
    "the preset's fleet still applies");
  assert.throws(() => compile({ ...project, behavior: "behavior/atlantis" }), /No behavior preset named behavior\/atlantis/);
});

test("line tuning changes each line's travel and terminal ticks and nothing else", () => {
  const project = validateSociety(registryDocument("society/canal-ward"));
  const tuning = { speed: 6, dwell: 45 };
  const before = compile(project), after = compile(withBehavior(project, { transport: { bus: tuning, train: tuning, tram: tuning } }));
  const a = world(before), b = world(after);
  assert.ok(Object.keys(a.services ?? {}).length >= 2, "the fixture runs a bus and a rail line");
  const minutes = tickMinutes(a.clock);
  for (const [id, line] of Object.entries(a.services ?? {})) {
    const tuned = b.services?.[id];
    assert.ok(tuned, id);
    const defaults = lineTuning({}, line.mode === "bus" ? "bus" : line.mode === "tram" ? "tram" : "train");
    line.stops.forEach((stop, i) => {
      const next = tuned.stops[i];
      assert.ok(next);
      assert.equal(next.id, stop.id);
      assert.ok(next.travel_ticks >= stop.travel_ticks, "slower vehicles take at least as long");
      assert.equal(next.dwell_ticks, stop.id === line.terminal ? Math.max(2, Math.ceil(tuning.dwell / minutes)) : 1);
      assert.equal(stop.dwell_ticks, stop.id === line.terminal ? Math.max(2, Math.ceil(defaults.dwell / minutes)) : 1);
    });
    assert.ok(tuned.stops.some((stop, i) => stop.travel_ticks > (line.stops[i]?.travel_ticks ?? 0)), id + " runs slower");
  }
  // Nothing else moves: the same world once the tuned ticks are put back.
  for (const [id, line] of Object.entries(b.services ?? {}))
    line.stops.forEach((stop, i) => Object.assign(stop, { travel_ticks: a.services?.[id]?.stops[i]?.travel_ticks, dwell_ticks: a.services?.[id]?.stops[i]?.dwell_ticks }));
  assert.deepEqual(b, a);
  for (const file of Object.keys(before).filter((name) => !name.endsWith("Simfile") && name !== "preview/world-data/services.json"))
    assert.equal(String(after[file]), String(before[file]), file);
});

test("a fleet sets the buses a line starts with, and travel modes swap trips to their equivalents", () => {
  const project = validateSociety(registryDocument("society/canal-ward"));
  const buses = (w: World) => Object.values(w.bodies ?? {}).filter((body) => body.service?.line?.startsWith("bus-line/")).length;
  const rail = (w: World) => Object.entries(w.services ?? {}).filter(([id]) => id.startsWith("rail-line/"));
  const before = world(compile(project)), after = world(compile(withBehavior(project, { transport: { bus: { fleet: 1 } } })));
  assert.ok(buses(before) > 1);
  assert.equal(buses(after), 1);
  assert.deepEqual(rail(after), rail(before), "rail runs as before");
  const modes = (w: World) => new Set(Object.values(w.routes ?? {}).map((route) => route.mode));
  const roman = world(compile(withBehavior(project, { travelModes: ["walk", "horse", "cart", "boat"] })));
  assert.ok(modes(before).has("car") || modes(before).has("bicycle"), "the fixture drives or cycles");
  for (const mode of ["car", "bicycle"]) assert.equal(modes(roman).has(mode), false, mode);
});

test("the Roman Empire runs by historical-rome, which keeps its output as it was before presets", () => {
  const entry = entries.find((candidate) => entryRef(candidate) === "society/roman-empire");
  assert.ok(entry && entry.kind === "society");
  assert.equal(entry.behavior, "behavior/historical-rome");
  const project = validateSociety(registryDocument("society/roman-empire"));
  assert.equal(project.behavior, "behavior/historical-rome");
  const plain = structuredClone(project);
  delete plain.behavior;
  assert.deepEqual(text(compile(project)), text(compile(plain)));
});

test("every transport kind and network a skin dresses is one the transport schema knows", () => {
  for (const skin of skins.all) {
    for (const kind of Object.keys(skin.transport)) assert.ok((transportKindIds as readonly string[]).includes(kind), skin.id + " dresses " + kind);
    for (const [network, dressing] of Object.entries(skin.networks)) {
      assert.ok((transportNetworks as readonly string[]).includes(network), skin.id + " dresses " + network);
      if (dressing.drawAs) assert.ok(transportNetworks.includes(dressing.drawAs), skin.id + " draws " + network + " as " + dressing.drawAs);
    }
  }
  assert.deepEqual(behaviors.all.map((entry) => entry.slug), ["modern-city", "amsterdam-cycle", "florence-ztl", "paris-transit", "tokyo-transit", "historical-rome"]);
  for (const entry of entries)
    if ((entry.kind === "society" || entry.kind === "organization" || entry.kind === "team" || entry.kind === "blueprint") && entry.behavior)
      assert.ok(behaviors.preset(parseEntryRef(entry.behavior).slug), entryRef(entry));
});
