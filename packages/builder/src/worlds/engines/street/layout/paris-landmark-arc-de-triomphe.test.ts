import assert from "node:assert/strict";
import { test } from "vitest";
import { compileProject, parseWorldSource, validateSociety } from "@noopolis/model";
import { parisSociety } from "../../../../simulation/catalog/index.ts";
import { engineModule, liveSessionFiles, sessionInput } from "../../../../simulation/live/index.ts";
import type { LiveFrame, SessionInput } from "../../../../simulation/live/index.ts";
import { citySolids } from "../../../shared/layout/city-solids.ts";
import { floorInPlan } from "../../../shared/layout/city-floors.ts";
import { streetLocator } from "../../../shared/layout/live-anchors.ts";
import { streetNavigation } from "../../../shared/layout/street-site-navigation.ts";
import { cityMap } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { cityMapScene } from "./city-map-scene.ts";
import type { NavWorld, Session } from "./navigation-test-support.ts";
import { ARC_DE_TRIOMPHE, ARC_MUSEUM_Y, ARC_TERRACE_Y, ARC_TOP } from "./paris-landmark-arc-de-triomphe.ts";

const { createSession }: { createSession(input: SessionInput): Session<LiveFrame> } = await import(
  "data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64")
);

const map = cityMap("paris");
const arcBuilding = map.buildings.find((b) => b.name === "Arc de Triomphe" && !b.hidden && b.partOf === undefined)!;

test("Arc de Triomphe exterior builds 50 m triumphal arch with reliefs, shields, and glowing Eternal Flame", () => {
  const m = citySolids();
  const top = ARC_DE_TRIOMPHE.draw(m, map, arcBuilding);
  assert.ok(Math.abs(top * CITY_UNIT - 50) < 1, "top matches 50 m");
  assert.ok(Math.abs(ARC_TOP * CITY_UNIT - 50) < 1);
  let maxY = 0, flameGlow = 0, nightLitStone = 0, highSelfLit = 0, cornerPierSpan = 0;
  for (const face of m.faces) {
    let fMinY = Infinity, fMaxY = 0;
    for (const p of face.points) {
      const y = p[1] ?? 0;
      maxY = Math.max(maxY, y);
      fMinY = Math.min(fMinY, y);
      fMaxY = Math.max(fMaxY, y);
    }
    if (face.paint.selfLit && fMaxY < 3 / CITY_UNIT && face.paint.rgb[0] > 0.6) flameGlow++;
    if (face.paint.selfLit && fMaxY >= 3 / CITY_UNIT) highSelfLit++;
    if (face.paint.emissive && !face.paint.selfLit && fMaxY > 15 / CITY_UNIT && fMaxY < 41 / CITY_UNIT) nightLitStone++;
    if (fMinY <= 3 / CITY_UNIT && fMaxY >= 18.8 / CITY_UNIT) cornerPierSpan++;
  }
  assert.ok(Math.abs(maxY * CITY_UNIT - 50) < 1.5, "drawn height near 50 m (" + (maxY * CITY_UNIT).toFixed(1) + " m)");
  assert.ok(flameGlow >= 10, "Eternal Flame self-lit under the vault (" + flameGlow + ")");
  assert.equal(highSelfLit, 0, "cornice and vault stay limestone by day (no selfLit above Eternal Flame)");
  assert.ok(nightLitStone >= 10, "coffered arch vault and cornice use dusk-only illuminated glow (" + nightLitStone + ")");
  assert.ok(cornerPierSpan >= 16, "all four corner piers rise continuously from plinth to 19 m with no floating gap (" + cornerPierSpan + ")");
});

test("Arc de Triomphe lays out 3 walkable levels reachable by stairs up to the 50 m rooftop terrace", () => {
  const project = validateSociety(parisSociety());
  const scene = cityMapScene(project, false, false);
  const b = scene.buildings.get("arc-de-triomphe");
  assert.ok(b?.frame, "arc-de-triomphe is laid out on its real map footprint");
  assert.equal(b.plan.floors.length, 3);
  assert.equal(b.frame.lifts, undefined, "Arc de Triomphe terrace is reached by stairs, not a lift");
  assert.ok(Math.abs((b.frame.levels[1] ?? 0) - ARC_MUSEUM_Y) < 0.01);
  assert.ok(Math.abs((b.frame.levels[2] ?? 0) - ARC_TERRACE_Y) < 0.01);
  assert.equal(b.frame.guestFloor, 2);

  assert.ok(Math.abs(floorInPlan(b, 1).base * CITY_UNIT - 36) < 1);
  assert.ok(Math.abs(floorInPlan(b, 2).base * CITY_UNIT - 48.6) < 1);

  const { resolve } = streetNavigation(scene, project);
  const locate = streetLocator(scene, project, resolve);
  const guide = locate("arc-de-triomphe", "romain-fabre");
  assert.ok(!guide.offstage);
  assert.equal(guide.inside?.id, "arc-de-triomphe");
  assert.equal(guide.inside?.floor, 2);
  const volunteer = locate("arc-de-triomphe", "odette-fabre");
  assert.ok(!volunteer.offstage);
  assert.equal(volunteer.inside?.id, "arc-de-triomphe");
  assert.equal(volunteer.inside?.floor, 1);
  const guest = locate("arc-de-triomphe", "valentin-duval");
  assert.ok(!guest.offstage && !guest.outside);
  assert.equal(guest.inside?.id, "arc-de-triomphe");
  assert.equal(guest.inside?.floor, 2);
  assert.ok(Math.abs((guest.at?.[1] ?? 0) * CITY_UNIT - 48.6) < 1.5, "guest reaches 50 m rooftop terrace");
});

test("a walking visit to the Arc de Triomphe climbs the stairs to the rooftop terrace in the live session", () => {
  const project = validateSociety(parisSociety());
  const guest = project.people.find((p) => p.id === "valentin-duval")!;
  const home = guest.teamIds[0]!;
  for (const person of project.people) {
    person.trips = person.id === guest.id
      ? [{ id: "arc-visit", from: home, to: "arc-de-triomphe", departure: "09:00", mode: "Walk", minutes: 25, channels: ["Neighborhood noticeboard"] }]
      : [];
  }
  const files = compileProject(project, liveSessionFiles);
  const input = sessionInput(files);
  const world = parseWorldSource(input.world, input.worldFiles) as unknown as NavWorld & {
    routes: Record<string, { to: string; travel_ticks: number; ride?: unknown }>;
  };
  const route = Object.values(world.routes).find((r) => r.to === "arc-de-triomphe");
  assert.ok(route && !route.ride, "Arc de Triomphe visit is a stair walk, not a lift ride");
  assert.ok(world.navigation.single_file?.includes("walk/stairs/arc-de-triomphe"), "internal stair link is registered");

  const session = createSession(input);
  let arrived = -1;
  for (let i = 0; i < (route.travel_ticks ?? 220) + 120; i++) {
    const step = session.step();
    if (step.events.some((e) => e.kind === "presence.arrived" && e.actor === guest.id && e.payload.place === "arc-de-triomphe")) {
      arrived = step.frame.tick;
      break;
    }
  }
  assert.ok(arrived > 0, "visitor walked up the stairs and arrived on the Arc de Triomphe terrace");
});
