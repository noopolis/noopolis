import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { setRenderLook, type NormalizedLiveFrame } from "../../../core/index.ts";
import { eyeCamera, floorInWorld, streetLocator, streetNavigation } from "../../../shared/layout/index.ts";
import { loadStreetData, streetContext } from "../layout/street-paths-context.ts";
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
    assert.equal(visit(0, 470).stage, "made");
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
