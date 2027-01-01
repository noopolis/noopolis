import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { fixtureFootprint, floorInPlan, isFixtureName, STANDING_PHONE_REACH, streetLocator, streetNavigation, toPlan, toWorld, windowSpot } from "../../../shared/layout/index.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { loadStreetData, streetContext } from "../layout/street-paths-context.ts";
import type { StreetPose } from "../three/street-movement.ts";
import { HomeWalks, type BalconyPassage } from "./street-home-walk.ts";
import { homeWindows } from "./street-home-windows.ts";

test("Mara and Julián open their balcony door before stepping out for the applause and close it after returning", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const city = streetContext(project)()!.city, home = city.places.get("home-mara-julian")!;
  const locate = streetLocator(city, project, streetNavigation(city, project).resolve);
  const walks = new HomeWalks(), windows = homeWindows(project);
  const anchors = home.members.map(p => locate(home.id, p.id));
  const frame = (minute: number, second: number) => {
    walks.frame(second / 60, 60, minute);
    const people = home.members.map((person, i) => {
      const phase = locate.housePhase(home.id, minute, person.id), anchor = anchors[i]!;
      assert.ok(!anchor.offstage);
      return walks.cached(person.id, home.id, phase) ?? walks.arrive(home.id, phase,
        { id: person.id, mode: "walk", interiorScale: anchor.interiorScale }, anchor, locate.houseSpot(home.id, person.id, minute));
    });
    const leaves = windows.poses(people, second);
    return { people, leaves };
  };
  const t = 20 * 60 + 53, before = frame(t - 1, 0);
  assert.equal(before.leaves.length, 0);
  const play = (minute: number, start: number) => Array.from({ length: 600 }, (_, i) => frame(minute, start + (i + 1) / 20));
  const outward = play(t, 0), out = outward.at(-1)!.people, open = outward.at(-1)!.leaves;
  assert.equal(open.length, 2, "one pair of French doors serves both balcony positions");
  for (const [i, pose] of out.entries()) {
    const target = locate.houseSpot(home.id, pose.id, t)!;
    assert.deepEqual(pose.at, target.at);
    const opening = outward.find(f => {
      const passage = f.people[i]!["balconyPassage"] as BalconyPassage | undefined;
      return passage && passage.open > 0 && passage.open < 1;
    });
    if (i === 0) {
      assert.ok(opening && !opening.people[i]!.moving && opening.leaves.length === 2, "pause inside to open the door");
      assert.notDeepEqual(opening.leaves.map(l => l.heading), open.map(l => l.heading), "the hinges turn during the pause");
    }
    const door = target.balconyDoor!.at, h = target.heading;
    const outside = (p: StreetPose) => (p.at![0]! - door[0]) * Math.cos(h) + (p.at![2]! - door[2]) * Math.sin(h) > 0;
    if (opening) assert.ok(!outside(opening.people[i]!));
    assert.ok(outside(pose));
    for (const f of outward.filter(f => outside(f.people[i]!)))
      assert.deepEqual(f.leaves.map(l => l.heading), open.map(l => l.heading), "open before crossing");
  }
  // With the walls up the street sees it as a neighbour's: the pane drawn in the home's solids left out, the lit room
  // behind it and the two of them at the sill; with the flat cut open, its own walls lift and only the leaves show.
  // The session's context skips the building mesh, so the panes come from the scene the view draws.
  const up = windows.wallsUp(undefined), glass = new Set(cityMapScene(project, true, false).mesh.faces.flatMap((face) => face.figure?.startsWith("glass:home-mara-julian:") ? [face.figure] : []));
  assert.ok(up.shut.size >= 1 && [...up.shut].every((figure) => glass.has(figure)), "each open window's own pane is left out");
  assert.deepEqual(up.props.map((p) => p.vehicleModel), [...up.shut].map(() => "window-room"));
  assert.deepEqual(up.people.map((p) => [p.id, p.inside]), [["mara", undefined], ["julian", undefined]]);
  const cut = windows.wallsUp({ id: home.id, amount: 1 });
  assert.deepEqual([cut.shut.size, cut.props.length, cut.people.length], [0, 0, 0]);
  const inward = play(21 * 60 + 30, 30);
  for (const f of inward) for (const [i, person] of f.people.entries()) {
    const { balconyDoor, heading } = locate.houseSpot(home.id, person.id, t)!;
    const [x, , z] = balconyDoor!.at;
    if ((person.at![0]! - x) * Math.cos(heading) + (person.at![2]! - z) * Math.sin(heading) >= 0)
      assert.deepEqual(f.leaves.map(l => l.heading), open.map(l => l.heading), out[i]!.id + " returns through the open door");
  }
  assert.equal(inward.at(-1)!.leaves.length, 0);
  for (const person of inward.at(-1)!.people) assert.deepEqual(person.at, locate.houseSpot(home.id, person.id, 21 * 60 + 30)!.at);
  const seek = frame(t, 600);
  assert.deepEqual(seek.leaves, open, "seeking into the applause restores the open door");
  assert.equal(frame(t - 1, 0).leaves.length, 0, "rewinding before the applause restores the shut door");
}, 120_000);

test("the walk finishes at the phone position and leaves room by the window", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const city = streetContext(project)()!.city, home = city.places.get("home-mara-julian")!;
  const locate = streetLocator(city, project, streetNavigation(city, project).resolve);
  const floor = floorInPlan(home.building, home.floor);
  const unit = floor.fixtures!.find(f => f.name === "cooker-60")!.scale[1]!;
  assert.deepEqual(locate.houseSpot(home.id, "mara", 1144)!.at, locate.houseSpot(home.id, "mara", 1145)!.at,
    "putting the phone down from the ear does not move the feet");
  for (const [id, minute] of [["mara", 820], ["julian", 533], ["mara", 1125], ["julian", 710], ["julian", 1080]] as const) {
    const target = locate.houseSpot(home.id, id, minute)!;
    const window = windowSpot(home, id, () => floor, "window")!;
    const other = windowSpot(home, id === "mara" ? "julian" : "mara", () => floor, "scroll")!;
    const place = floor.passages.flatMap(p => p.homePlaces ?? []).find(p =>
      p.window && toWorld(floor.frame!, p.at).every((v, i) => Math.abs(v - window.at[i]!) < 1e-6));
    assert.ok(place?.rest?.sill, "looking outside stays at the original sill");
    const back = ((window.at[0] - target.at[0]) * Math.cos(window.heading) + (window.at[2] - target.at[2]) * Math.sin(window.heading)) / unit;
    // The deepest curtain fold, then the reach of the case and sleeves checked in flat-phone.test.ts.
    const clearance = place.rest.sill / unit + back - .342 - STANDING_PHONE_REACH;
    assert.ok(clearance > .03, id + " curtain clearance " + clearance);
    assert.ok(Math.hypot(target.at[0] - other.at[0], target.at[2] - other.at[2]) / unit > .75);
    const [x, , z] = toPlan(floor.frame!, target.at);
    for (const f of floor.fixtures ?? []) {
      if (!isFixtureName(f.name) || f.name === "rug") continue;
      const [l, r, n, b] = fixtureFootprint(f.name, [f.at[0]!, f.at[1]!, f.at[2]!], f.heading, f.scale);
      assert.ok(Math.hypot(Math.max(l - x, 0, x - r), Math.max(n - z, 0, z - b)) / unit > .30, f.name);
    }
    const anchor = locate(home.id, id);
    assert.ok(!anchor.offstage);
    const walks = new HomeWalks();
    const step = (at: number, elapsed: number) => {
      walks.frame(elapsed / 60, 60, at);
      const phase = locate.housePhase(home.id, at, id);
      return walks.cached(id, home.id, phase) ?? walks.arrive(home.id, phase,
        { id, mode: "walk", interiorScale: anchor.interiorScale }, anchor, locate.houseSpot(home.id, id, at));
    };
    let previous = step(minute - 1, 0), walking = false;
    let arrival: StreetPose | undefined;
    for (let frame = 1; frame <= 1800; frame++) {
      const current = step(minute, frame / 60);
      if (current.moving) walking = true;
      if (walking && !current.moving && current.rest) { arrival = current; break; }
      previous = current;
    }
    const turn = previous.heading! - target.heading;
    const gap = Math.hypot(previous.at![0]! - target.at[0], previous.at![2]! - target.at[2]) / unit;
    assert.deepEqual(arrival?.at, target.at);
    assert.equal(arrival?.heading, target.heading);
    assert.ok(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < .01, id + " turned on arrival " + turn);
    assert.ok(gap < .005, id + " slid on arrival " + gap);
  }
}, 120_000);
