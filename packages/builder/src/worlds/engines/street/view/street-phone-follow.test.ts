import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { setRenderLook, type NormalizedLiveFrame } from "../../../core/index.ts";
import { floorInWorld, eyeCamera, metres, streetLocator, streetNavigation, type SitMotion } from "../../../shared/layout/index.ts";
import { placeLabel } from "../../../shared/view/index.ts";
import { loadStreetData, streetContext } from "../layout/street-paths-context.ts";
import { homeViews } from "../layout/street-home-shot-test-support.ts";
import { roomLevels, shotWorld } from "../layout/street-shot-world.ts";
import { NO_OFFSET, poseAngles, type Vec3 } from "../layout/street-shot.ts";
import { cameraShots, cameraSolids } from "./street-camera-shots.ts";
import { streetLinen } from "./street-linen.ts";
import { actorPose } from "./street-view-adapters.ts";
import { HomeWalks } from "./street-home-walk.ts";

// Check the silhouette in screen space, including the corners of the open book.
// The seat anchor stays still as the reader moves to the stand point and turns.
function silhouette(at: Vec3, height: number, heading: number, posture: string, sit?: SitMotion) {
  const up = sit ? 1 - sit.settled : 0, stand = sit?.stand ?? at;
  const turn = (sit?.facing ?? heading) - heading;
  const angle = heading + up * Math.atan2(Math.sin(turn), Math.cos(turn));
  const c = Math.cos(angle), s = Math.sin(angle), points: Vec3[] = [];
  function box(forward: number, y: number, depth: number, width: number, rise: number) {
    for (const f of [forward - depth, forward + depth]) for (const r of [-width, width])
      for (const z of [y - rise, y + rise]) points.push([
        at[0] + up * (stand[0] - at[0]) + (c * f - s * r) * height, at[1] + z * height,
        at[2] + up * (stand[2] - at[2]) + (s * f + c * r) * height,
      ]);
  }
  if (posture === "sleeping") {
    box(.34, .22, .13, .12, .13);
    box(-.12, .14, .09, .2, .08);
  } else {
    const seated = posture === "seated";
    box(0, seated ? .62 + up * .18 : 1.07, .1, .1, .14);
    box(.21, seated ? .32 + up * .18 : .68, .11, .22, .1);
    if (seated) box(metres(.312), metres(.36 + .24 * up), metres(.096), metres(.133), metres(.09));
  }
  return points;
}

test("phone Follow keeps the head, hands and book clear of controls throughout the day and the reading turn", async ({ onTestFinished }) => {
  onTestFinished(() => setRenderLook("current"));
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const city = streetContext(project)()!.city, home = city.places.get("home-mara-julian")!;
  const locate = streetLocator(city, project, streetNavigation(city, project).resolve);
  const floor = floorInWorld(home.building, home.floor), { beds, fixtures } = floor;
  const solids = cameraSolids(city.residentScale!, () => floor), { ceiling } = roomLevels(home);
  assert.equal(solids(home.id, [0, 0, 0], home)?.home, floor);
  const routine = streetLinen(project, locate);
  setRenderLook("detailed");
  routine.open({ layers: [], inside: { index: home.floor, beds, fixtures } }, eyeCamera(beds[0]!.at, 0, .45, 54, 360, 676),
    { localMinute: 1109, tickSeconds: 60, tick: 689, renderTick: 689 } as NormalizedLiveFrame);
  const results = [];
  for (const [w, h] of [[360, 676], [384, 720]] as const) {
    const controls = [{ x: 0, y: 0, w, h: 60 }, { x: 0, y: h - 106, w, h: 106 }];
    const picker = { offsetWidth: 168, offsetHeight: 40, hidden: true, textContent: "", style: {}, classList: { contains: () => false } };
    placeLabel(picker as unknown as HTMLElement, { x: 0, y: 0 }, { w, h }, controls, { edge: true, anchor: 0 });
    assert.equal(controls.length, 3);
    const shots = cameraShots();
    let clipped = 0, covered = 0, day = 0, steps = 0, samples = 0;
    function check(at: Vec3, height: number, heading: number, homePosture: string, sit?: SitMotion) {
      samples++;
      const subject = { at, height, heading: Math.PI / 2 - heading, ceiling, homePosture, sit };
      const pose = shots.aim("closeup", subject, home, NO_OFFSET, .05, () =>
        shotWorld(undefined, home, [], solids(home.id, at, home), subject), () => {}, false, w, h)!;
      const { yaw, tilt } = poseAngles(pose);
      const camera = eyeCamera(pose.eye, yaw, tilt, pose.fov, w, h);
      const points = silhouette(at, height, heading, homePosture, sit).map(p => camera.project(p));
      const xs = points.map(p => p.x), ys = points.map(p => p.y);
      if (Math.min(...xs) < 0 || Math.max(...xs) > w || Math.min(...ys) < 0 || Math.max(...ys) > h) clipped++;
      if (controls.some(r => Math.min(...xs) < r.x + r.w && Math.max(...xs) > r.x &&
        Math.min(...ys) < r.y + r.h && Math.max(...ys) > r.y)) covered++;
    }
    for (const [step, pair] of homeViews.entries()) for (const [i, [anchor]] of pair.entries()) {
      const spot = routine.houseSpot(home.id, i ? "julian" : "mara", 420 + step * 15)!;
      shots.reset();
      check([anchor[0], anchor[1] - .55 * spot.scale, anchor[2]], spot.scale, spot.heading, spot.posture);
      day++;
    }
    for (const id of ["mara", "julian"]) {
      const walks = new HomeWalks(), anchor = locate(home.id, id);
      assert.ok(!anchor.offstage);
      shots.reset();
      let tick = 0;
      for (let minute = 420; minute <= 1410; minute++) {
        const phase = routine.housePhase(home.id, minute, id);
        const reading = id === "mara" && minute >= 1109 && minute <= 1112;
        if (!reading && minute !== 420 && phase === routine.housePhase(home.id, minute - 1, id)) continue;
        const spot = routine.houseSpot(home.id, id, minute)!;
        // Sample each change at 20 Hz. Include the still frames around the reading turn.
        for (let frame = 0; frame < (reading ? 100 : 400); frame++) {
          walks.frame(tick++ / 100, 5, minute);
          const pose = walks.cached(id, home.id, phase) ?? walks.arrive(home.id, phase,
            { id, interiorScale: anchor.interiorScale }, anchor, spot);
          if (reading && pose.sit?.rising && pose.sit.settled < 1 && pose.sit.settled > 0) steps++;
          const person = actorPose(pose)!, [x, y, z] = person.at!;
          check([x!, y!, z!], person.scale ?? spot.scale, person.heading ?? spot.heading, person.posture ?? "standing", person.sit);
          if (!reading && !pose.moving && (!pose.bed || pose.bed.exit === 0) && (!pose.sit || pose.sit.settled === 1)) break;
        }
      }
    }
    assert.ok(samples > 3000);
    assert.ok(steps > 5);
    results.push({ w, day, clipped, covered });
  }
  assert.deepEqual(results, [360, 384].map(w => ({ w, day: 134, clipped: 0, covered: 0 })));
});
