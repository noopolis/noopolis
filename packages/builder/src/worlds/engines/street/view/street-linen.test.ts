import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { setRenderLook, type NormalizedLiveFrame } from "../../../core/index.ts";
import { eyeCamera, floorInWorld, linenFrame, streetLocator, streetNavigation } from "../../../shared/layout/index.ts";
import { loadStreetData, streetContext } from "../layout/street-paths-context.ts";
import { streetLive } from "./street-live.ts";
import { createStreetWalkers } from "./street-walkers.ts";
import { streetLinen } from "./street-linen.ts";
import type { StreetCut } from "./street-playback-types.ts";

test("the couple share one clock, keeper and basket across visits, observers and looks", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const city = streetContext(project)()!.city, home = city.places.get("home-mara-julian")!;
  const schedule = streetLocator(city, project, streetNavigation(city, project).resolve);
  const { beds, fixtures } = floorInWorld(home.building, home.floor!);
  const cut: StreetCut = { layers: [], inside: { index: home.floor!, beds, fixtures } };
  const camera = eyeCamera(beds[0]!.at, 0, .45, 54, 640, 480), observer = streetLinen(project, schedule);
  const visit = (day: number, minute: number, other = false) => {
    const clock = { localMinute: minute, tickSeconds: 5, renderTick: 12 * (1440 * day + minute - 420) } as NormalizedLiveFrame;
    const visitor = other ? streetLinen(structuredClone(project), schedule) : observer;
    visitor.open(cut, camera, clock);
    assert.equal(cut.flat!.beds.length, 1);
    return cut.flat!.beds[0]!;
  };
  try {
    setRenderLook("detailed");
    const making = visit(0, 455);
    assert.equal(making.plan.keeper.id, "mara");
    assert.equal(making.stage, "making");
    assert.equal(observer.houseSpot(home.id, "mara", 455)?.rest?.act, "linen");
    assert.notEqual(observer.houseSpot(home.id, "julian", 455)?.rest?.act, "linen");
    const now = { localMinute: 455, tickSeconds: 60, renderTick: 35 } as NormalizedLiveFrame;
    observer.open(cut, camera, now, [{ id: "julian" }]);
    assert.equal(cut.flat!.beds[0]!.plan.keeper.id, "julian");
    assert.equal(observer.houseSpot(home.id, "julian", 455)?.rest?.act, "linen");
    observer.open(cut, camera, now, []);
    assert.equal(cut.flat!.beds[0]!.stage, "mess");
    assert.equal(cut.flat!.beds[0]!.straight, 0);
    assert.equal(visit(0, 470).stage, "made");
    assert.equal(visit(0, 840).stage, "sleep");
    assert.equal(visit(0, 1400).stage, "sleep");
    for (const worldLayout of ["athens", "florence"] as const) {
      const other = { ...cut };
      streetLinen({ ...project, worldLayout }, schedule).open(other, camera, { localMinute: 455, renderTick: 35 } as NormalizedLiveFrame);
      assert.equal(other.flat, undefined);
    }
    const stripped = visit(4, 470);
    assert.equal(stripped.stage, "bare");
    assert.equal(visit(4, 580).stage, "made");
    assert.deepEqual(visit(4, 470, true), stripped);
    assert.deepEqual(visit(0, 455, true), making);
    const sofa = fixtures?.findLast(f => f.name === "sofa-arm");
    assert.ok(sofa);
    const [x, y, z] = sofa.at;
    const frame = { localMinute: 720, tickSeconds: 5, renderTick: 3600 } as NormalizedLiveFrame;
    const nearSeat = eyeCamera([x! + .62, y! + 2 / 3, z!], 0, .35, 54, 640, 480);
    observer.open(cut, nearSeat, frame);
    assert.equal(cut.flat?.near, true);
    observer.open(cut, eyeCamera([x!, y! + 8, z!], 0, .35, 54, 640, 480), frame);
    assert.equal(cut.flat?.near, false);
    for (const look of ["current", "pixel"] as const) {
      setRenderLook(look);
      observer.open(cut, nearSeat, frame);
      assert.equal(cut.flat?.near, false);
      assert.deepEqual(visit(4, 470), stripped);
      assert.equal(cut.flat?.near, false);
      assert.equal(visit(0, 470).stage, "made");
      assert.equal(observer.housePhase(home.id, 455, "mara"), schedule.housePhase(home.id, 455, "mara"));
    }
    cut.amount = .6;
    observer.open(cut, camera, undefined);
    assert.equal(cut.flat, undefined);
  } finally { setRenderLook("current"); }
});

test("street traffic opens the room on a cold seek and keeps the resident on the correct side of the furniture", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const city = streetContext(project)()!.city, home = city.places.get("home-mara-julian")!;
  const { beds, fixtures } = floorInWorld(home.building, home.floor!);
  const cut: StreetCut = { id: home.building.id, amount: 1, layers: [], inside: { index: home.floor!, beds, fixtures } };
  const camera = eyeCamera(beds[0]!.at, 0, .45, 54, 640, 480);
  const pane = { dataset: {}, closest: () => null, querySelector: () => null, append() {} };
  const canvas = { parentElement: pane, dataset: {}, getContext: () => null } as unknown as HTMLCanvasElement;
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => null, setAttribute() {}, remove() {} }) });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("getComputedStyle", () => ({}));
  setRenderLook("detailed");
  const live = streetLive(canvas, city, project, streetNavigation(city, project).resolve, createStreetWalkers(city, project));
  const set = (minute: number) => live.set({ localMinute: minute, tick: minute - 420, tickSeconds: 60,
    playbackSecondsPerTick: 60, agents: beds.map(b => ({ id: b.id, place: home.id, moving: false })) });
  const resident = () => live.traffic(cut, camera).items.find(t => t.body?.id === "mara")!;
  try {
    await set(455);
    resident();
    await vi.waitFor(() => {
      const item = resident();
      assert.equal(cut.flat?.beds[0]?.stage, "making");
      assert.equal(item.body?.rest?.act, "linen");
      const { origin, heading, unit, width } = linenFrame(beds[0]!);
      const side = (item.at[2]! - origin[2]) * Math.cos(heading) - (item.at[0]! - origin[0]) * Math.sin(heading);
      assert.ok(Math.abs(side) / unit > width / 2 + .2);
    });
    await set(1230);
    assert.equal(resident().body?.posture, "seated");
    await set(435);
    assert.ok(resident().body?.bed);
    await set(435.15);
    assert.ok(resident().body?.bed?.exit);
    await set(435.55);
    assert.equal(resident().body?.bed, undefined);
    assert.ok(cut.flat?.pyjamas?.has("mara"));
    await set(447);
    resident();
    assert.ok(!cut.flat?.pyjamas?.has("mara"));
    setRenderLook("pixel");
    resident();
    assert.ok(!cut.flat?.near);
  } finally {
    live.dispose();
    vi.unstubAllGlobals();
    setRenderLook("current");
  }
});
