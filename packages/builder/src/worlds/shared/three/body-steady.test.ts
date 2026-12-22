// People on the screen stay who they are while the viewer walks: a full cache of close-up parts never takes them from
// those in view, and whoever wears an authored character is drawn as it from the first frame.
import { createHash } from "node:crypto";
import { CITY_UNIT } from "@noopolis/model";
import { beforeAll, expect, it, vi } from "vitest";
import { eyeCamera } from "../layout/index.ts";
import { preloadBodyModels } from "./body-models.ts";
import { cityMesh } from "./city-mesh.ts";
import { robotBodyFrame } from "./robot-body-render.ts";
import { trafficInstances } from "./traffic-models.ts";

beforeAll(() => preloadBodyModels(["people-near", "people-mid"]));

const metre = 1 / CITY_UNIT;
/** `rows` rows of ten people ahead of the eye, `apart` metres from row to row, the first `from` metres away. */
function crowd(name: string, rows: number, from: number, apart: number, worn?: (id: string) => string | undefined) {
  const people = Array.from({ length: rows * 10 }, (_, i) => ({ id: name + i, mode: "walk", moving: true, stride: .4,
    at: [(i % 10 - 4.5) * .8 * metre, 0, -(from + Math.floor(i / 10) * apart) * metre] as [number, number, number] }));
  const looks = Object.assign(() => "person" as const, worn && { character: worn });
  const walkers = trafficInstances(people, "modern", {}, undefined, looks), mesh = cityMesh();
  mesh.looks = looks;
  return (walked: number, budget: number) => robotBodyFrame(eyeCamera([0, 1.65 * metre, -walked * metre], 0, .05, 50, 1200, 800), mesh, null, walkers,
    Infinity, null, { tick: 5, idle: 5 }, budget);
}

it("keeps the parts of everyone who stays on the screen, however many come into view", () => {
  const draw = crowd("still-", 40, 4, 1), staying = (id: string | undefined): boolean => Number(id?.slice(6)) >= 300;
  let made = 0, seen = 0;
  const before = new Map<string, Set<unknown>>();
  // Each step may bring someone a finer model; nobody may lose the one they had.
  for (let step = 0; step <= 48; step++) {
    const now = new Map<string, Set<unknown>>();
    for (const part of draw(step < 24 ? step : 48 - step, Infinity).traffic!) if (part.id && staying(part.id)) now.set(part.id, (now.get(part.id) ?? new Set()).add(part.mesh));
    for (const [id, meshes] of now) {
      seen++;
      const had = before.get(id);
      if (had && had.size === meshes.size && [...meshes].every((mesh) => !had.has(mesh))) made++;
      before.set(id, meshes);
    }
  }
  expect(seen).toBe(49 * 100);
  expect(made, "people whose parts were all made again").toBe(0);
});

it("gives everyone the same body whoever was seen before them", async () => {
  const seen = async (ids: readonly string[]): Promise<Map<string, string>> => {
    vi.resetModules();
    await (await import("./body-models.ts")).preloadBodyModels(["people-near", "people-mid"]);
    const { lookModel } = await import("./body-look-models.ts");
    return new Map(ids.map((id) => {
      const look = lookModel("person", id)!, hash = createHash("md5");
      for (const mesh of [...look.near, ...look.close]) hash.update(new Uint8Array(new Float32Array(mesh.vertices).buffer));
      return [id, hash.digest("hex")];
    }));
  };
  const ids = Array.from({ length: 160 }, (_, i) => "order-" + i), first = await seen(ids), last = await seen(ids.toReversed());
  expect(ids.filter((id) => first.get(id) !== last.get(id))).toEqual([]);
});

it("draws whoever wears a character as it while the crowd's parts are still being built, there and back", () => {
  const wears = (id: string): string | undefined => Number(id.slice(5)) % 5 === 0 ? "someone" : undefined, draw = crowd("walk-", 6, 9, 14, wears);
  const others: string[] = [];
  let drawn = 0;
  for (const walked of [0, 1, 2, 3, 4, 3, 2, 1, 0]) for (const part of draw(walked, 0).traffic!) {
    if (!part.id || !wears(part.id)) continue;
    drawn++;
    if (!("character" in part && part.character)) others.push(`${part.id} after ${walked} m`);
  }
  expect(others).toEqual([]);
  expect(drawn).toBeGreaterThan(100);
});
