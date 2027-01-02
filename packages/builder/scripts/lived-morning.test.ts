import { beforeEach, expect, it, vi } from "vitest";
import { emptySociety } from "@noopolis/model";
import { livedMorning, morningElsewhere } from "./lived-morning.ts";
import type { Morning } from "./personal-morning-types.ts";
import type { SocietyOptions } from "./society-options.ts";
import type { WorldObservation } from "./society-observation.ts";

const disk = vi.hoisted(() => new Map<string, unknown>());
vi.mock("../src/simulation/live/index.ts", () => ({
  savedRunValue: async (store: string, key: string[]) => disk.get([store, ...key].join("/")),
  putRunValue: async (store: string, key: string[], value: unknown) => { disk.set([store, ...key].join("/"), value); },
}));
beforeEach(() => { disk.clear(); });
const project = emptySociety("Flat"), shown = (tick: number, minute: number) => ({ tick, minute, agents: [] }) as unknown as WorldObservation;
const lived = { startMinute: 560, people: [] } as unknown as Morning;

it("begins at the minute the world shows first, and finds the morning of an earlier opening", async () => {
  const first = await livedMorning("flat", { project }, shown(0, 560), false);
  expect(first).toMatchObject({ project, startMinute: 560 });
  expect(first?.saved).toBeUndefined();
  expect(await first?.read?.({} as Morning)).toBeUndefined();
  await first?.keep?.({} as Morning, lived);
  const second = await livedMorning("flat", { project }, shown(0, 560), false);
  expect(await second?.read?.({} as Morning)).toBe(lived);
  expect(second?.own).toBeUndefined(); // another opening may be of an edited scene, so the key decides
});

it("gives a run that goes on the morning it began with, and nobody a morning in the middle of a day", async () => {
  expect(await livedMorning("flat", { project }, shown(900, 575), false)).toBeUndefined();
  expect(await livedMorning("flat", { project }, shown(900, 575), true)).toBeUndefined();
  disk.set("mindFeed/flat/morning", lived);
  expect(await livedMorning("flat", { project }, shown(900, 575), true)).toMatchObject({ saved: lived, own: true, startMinute: 560 });
});

it("has the morning lived elsewhere, and lets go of it when the run stops", async () => {
  const posted: object[] = [], mornings = morningElsewhere(message => { posted.push(message); });
  const run = { seed: "flat", agents: [], post() {}, local: null, savedProject: "flat", morning: { project, startMinute: 560, read: async () => undefined } } as unknown as SocietyOptions;
  const first = mornings.live(run, {} as Morning, async () => { throw Error("not here"); });
  expect(posted).toEqual([{ kind: "live-morning", request: { seed: "flat", agents: [], morning: { project, startMinute: 560 } } }]);
  mornings.answer({ type: "society-morning", morning: lived });
  expect(await first).toBe(lived);
  const second = mornings.live(run, {} as Morning, async () => { throw Error("not here"); });
  mornings.drop();
  await expect(second).rejects.toThrow("stopped");
  expect(posted.at(-1)).toEqual({ kind: "live-morning" });
});
