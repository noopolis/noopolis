// Corridor access is layout times behavior: the Amsterdam preset narrows what each corridor class physically fits,
// the compiled session carries the resolved table, and no skin changes a byte of it.
import { test } from "vitest";
import assert from "node:assert/strict";
import { parse } from "yaml";
import {
  compileProject, effectiveCorridorRule, registryBehaviorCatalog, registrySkinCatalog, setSkin, validateSociety, type ProjectFiles, type Society,
} from "@noopolis/model";
import registry from "@noopolis/registry/registry.json" with { type: "json" };
import { liveSessionFiles } from "../live/index.ts";
import { registryDocument } from "./projects.ts";

const behaviors = registryBehaviorCatalog(registry), skins = registrySkinCatalog(registry);
const compile = (project: Society): ProjectFiles => compileProject(project, liveSessionFiles);
const text = (files: ProjectFiles): Record<string, string> => Object.fromEntries(Object.entries(files).map(([k, v]) => [k, String(v)]));
const session = (files: ProjectFiles): { corridors?: Record<string, Record<string, unknown>> } => {
  const name = Object.keys(files).find((file) => file.endsWith("live-session.json"));
  assert.ok(name, "the project compiles a live session");
  return JSON.parse(String(files[name])) as { corridors?: Record<string, Record<string, unknown>> };
};

test("behavior/amsterdam-cycle narrows the physical envelope and never widens it", () => {
  const amsterdam = behaviors.preset("amsterdam-cycle");
  assert.ok(amsterdam);
  const rule = (corridor: string, mode: Parameters<typeof effectiveCorridorRule>[1]) => effectiveCorridorRule(corridor, mode, amsterdam);
  assert.deepEqual([rule("quay", "car").rule, rule("quay", "bicycle").rule], ["oneway", "priority"]);
  assert.equal(rule("tram-street", "car").allowed, false);
  assert.equal(rule("tram-street", "tram").priority, true);
  for (const [corridor, mode] of [["alley", "car"], ["bike-bridge", "car"], ["quay", "bus"], ["quay", "tram"]] as const)
    assert.equal(rule(corridor, mode).reason, "physical", mode + " on " + corridor);
  assert.deepEqual(amsterdam.lines?.tram?.runsOn, ["tram-street", "ring-road"]);
});

test("the Amsterdam world preset runs by amsterdam-cycle, and its corridor table is identical in every street skin", () => {
  const project = validateSociety(registryDocument("blueprint/amsterdam"));
  assert.equal(project.behavior, "behavior/amsterdam-cycle");
  const files = compile(project), corridors = session(files).corridors;
  assert.ok(corridors, "a street world's session names its corridor classes");
  assert.deepEqual(corridors.road?.car, "allow");
  assert.equal(corridors.sidewalk?.car, undefined, "a mode a class does not fit is left out");
  const simfile = Object.keys(files).find((file) => file.endsWith("Simfile"));
  assert.ok(simfile);
  assert.equal((parse(String(files[simfile])) as { navigation?: Record<string, unknown> }).navigation?.corridors, undefined,
    "Simfile's strict navigation schema has no corridors field, so the table stays out of the Simfile");
  const before = text(files);
  for (const skin of skins.all.filter((candidate) => candidate.engine === "street" && candidate.id !== "amsterdam")) {
    const dressed = structuredClone(project);
    setSkin(dressed, dressed, skin.id);
    assert.deepEqual(text(compile(dressed)), before, "dressed as " + skin.id);
  }
});
