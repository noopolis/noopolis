// @ts-nocheck
import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import { buildingLayout } from "../../../shared/layout/building-layout.ts";
import { buildingFloor } from "../../../shared/three/building-mesh.ts";
import { anchorsOnly } from "../../../shared/three/city-mesh.ts";
import { canalMetropolis, registryWorld, blankProject } from "../../../../simulation/catalog/index.ts";
import { buildingLocator } from "../../../shared/three/live-anchors.ts";
import { streetContext } from "../view/street-paths-context.ts";
import { engineModule, sessionInput, frameTransition } from "../../../../simulation/live/index.ts";
import { teamFields, validateSociety } from "@noopolis/model";
import { agentPose, normalizeLiveFrame } from "../../../contract/live-frame.ts";
import { projectFiles } from "../../../../simulation/export/index.ts";

const { createSession } = await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
const gap = (a, b) => Math.hypot(...a.slice(0, 3).map((x, i) => x - b[i]));

function workshop() {
  const project = blankProject("Canal Print Works", "organization", "building");
  const rooms = ["dispatch", "ink", "binding", "press", "proofs", "store", "upstairs"];
  for (const id of rooms) {
    project.teams.push({ ...teamFields(id, id, project.rootGroupId), groupType: "Team" });
    if (id !== "upstairs") project.people.push({
      id: "host-" + id, name: id + " host", teamIds: [id], role: "Print operator",
      story: "Runs the " + id + " room at Canal Print Works.", goal: "Prepare the next print run.",
      instructions: "", traits: [], tools: [], trips: [],
    });
  }
  for (const id of ["brass", "copper", "reed", "zinc"]) {
    project.people.push({ id, name: id, teamIds: ["upstairs"], role: "Print courier",
      story: "Carries proofs between the two floors.", goal: "Deliver the next set of proofs.",
      instructions: "", traits: [], tools: [],
      trips: [{ id: "delivery", from: "upstairs", to: "dispatch", departure: "09:00", minutes: 15, mode: "Walk", channels: [] }] });
  }
  return validateSociety(project);
}

test("four workshop agents share the real stairs, yield for one another and reach distinct visitor spaces", () => {
  const project = workshop(), input = sessionInput(projectFiles(project)), world = parse(input.world);
  const nav = world.navigation, layout = buildingLayout(project), locate = buildingLocator(layout, project);
  const course = Object.values(world.routes)[0].walk, stairs = "walk/stairs/" + layout.root.id;
  assert.ok(nav.single_file.includes(stairs));
  const gates = nav.links.filter(([, , section]) => section === stairs);
  assert.equal(gates.filter(([a, b]) => nav.nodes[a][1] !== nav.nodes[b][1]).length, 2);
  assert.ok(gates.some(([a, b]) => nav.nodes[a][1] === nav.nodes[b][1]), "the landing and flight share one narrow passage");
  const starts = project.people.filter(p => p.trips.length).map(({ id }) => nav.nodes[(course.by_agent?.[id] || course).via[0][1]]);
  assert.equal(new Set(starts).size, 4);
  const session = createSession(input);
  const steps = Array.from({ length: 18 }, () => session.step());
  assert.ok(steps.some(step => step.sample.transit.some(a => a.navigation === "crowded")));
  const arrivals = steps.flatMap(step => step.events.filter(e => e.kind === "presence.arrived" && e.payload.place === "dispatch" && e.actor !== "host-dispatch"));
  assert.deepEqual(arrivals.map(event => event.actor).sort(), ["brass", "copper", "reed", "zinc"]);
  assert.ok(new Set(arrivals.map(e => e.payload.tick)).size > 1);
  assert.equal(steps.at(-1).sample.occupancy.dispatch.length, 5);
  const seen = new Set();
  for (let i = 3; i < steps.length; i++) {
    const transition = frameTransition(steps[i - 1].frame, steps[i].frame);
    if (!transition) continue;
    for (let k = 0; k < 96; k++) {
      const frame = normalizeLiveFrame(transition(k / 96));
      const poses = frame.agents.map(a => {
        const p = agentPose(a, locate);
        if (a.at) {
          assert.ok(gap(a.at, p.at) < .001, "the floor displays the actual observed feet, including sidesteps");
          if (a.at[1] > 1 && a.at[1] < layout.story) seen.add(a.id);
        }
        return p;
      });
      for (const [j, p] of poses.entries()) for (const other of poses.slice(j + 1)) {
        assert.ok(gap(p.at, other.at) >= nav.foot_spacing - .002,
          p.id + " overlaps " + other.id + " at " + frame.renderTick);
      }
    }
  }
  assert.equal(seen.size, 4);
  const replay = createSession(input);
  for (const step of steps) assert.deepEqual(replay.step().frame, step.frame);
});

test("a resident leaves their side of a shared bedroom while their housemate stays home", () => {
  const project = registryWorld("society/european-summit-district");
  for (const person of project.people) if (person.id !== "quill-3") person.trips = [];
  const input = sessionInput(projectFiles(project)), run = createSession(input);
  const steps = Array.from({ length: 14 }, () => run.step());
  assert.ok(steps.some(step => step.sample.occupancy.hospital?.includes("quill-3")));
  const home = project.people.find(person => person.id === "dial-6").teamIds[0];
  assert.ok(steps.every(step => step.sample.occupancy[home].includes("dial-6")));
});

test("office walkers stop on the approach while opposing traffic clears the shared flight", () => {
  const project = workshop();
  const upward = project.people.find(p => p.id === "zinc");
  upward.teamIds = ["dispatch"];
  Object.assign(upward.trips[0], { from: "dispatch", to: "upstairs" });
  const layout = buildingLayout(project), locate = buildingLocator(layout, project);
  const bottom = locate("dispatch", upward.id).at[1], top = bottom + layout.story;
  const { foot, top: landing } = buildingFloor(layout, 0, { mesh: anchorsOnly }).stairs;
  const input = sessionInput(projectFiles(project)), { foot_spacing: diameter } = parse(input.world).navigation;
  const run = createSession(input);
  const steps = Array.from({ length: 18 }, () => run.step());
  const traversed = new Set();
  let approachWait = false;
  for (let i = 1; i < steps.length; i++) {
    const between = frameTransition(steps[i - 1].frame, steps[i].frame, true);
    for (let k = 0; k < 48; k++) {
      const { agents } = normalizeLiveFrame(between(k / 48));
      for (const a of agents) if (a.at && Math.abs(a.at[1] - bottom) < .01 &&
        a.at[0] > foot[0] + .35 && a.at[0] < landing[0] - .15)
        assert.ok(Math.abs(a.at[2] - foot[2]) > .57, "a ground-floor walker uses the aisle beside the steps");
      const onStairs = agents.filter(a => a.at && a.at[1] > bottom + .05 && a.at[1] < top - .05);
      if (!onStairs.length) continue;
      for (const a of onStairs) traversed.add(a.id);
      assert.ok(onStairs.every(a => a.id === upward.id) || onStairs.every(a => a.id !== upward.id));
      if (agents.some(a => {
        if (a.navigation !== "crowded" || a.footMoving !== false || !a.at || !a.from) return false;
        const seat = locate(a.from, a.id).at;
        return Math.abs(a.at[1] - seat[1]) < .01 && gap(a.at, seat) > diameter;
      })) approachWait = true;
    }
  }
  assert.deepEqual([...traversed].sort(), ["brass", "copper", "reed", "zinc"]);
  assert.ok(approachWait, "a walker who already left their seat is stationary on the origin floor while someone uses the stairs");
  const last = steps.at(-1).sample.occupancy;
  assert.ok(last.upstairs.includes(upward.id));
  for (const id of ["brass", "copper", "reed"]) assert.ok(last.dispatch.includes(id));
});

test("two apartment residents can swap floors through a single switchback stairwell", () => {
  const project = canalMetropolis(3);
  for (const person of project.people) person.trips = [];
  const trips = [
    ["relay-001", "home-alder", "home-anvil"],
    ["orbit-006", "home-anvil", "home-alder"],
  ];
  for (const [id, from, to] of trips) project.people.find(p => p.id === id).trips.push({
    id: "visit", from, to, mode: "Walk", departure: "08:00", minutes: 15, channels: [],
  });
  const input = sessionInput(projectFiles(project)), { navigation } = parse(input.world);
  const shafts = navigation.single_file.filter(s => s.startsWith("walk/stairs/"));
  assert.equal(shafts.length, 1);
  const gates = navigation.links.filter(([, , section]) => section === shafts[0]);
  const ascents = gates.filter(([a, b]) => navigation.nodes[a][1] < navigation.nodes[b][1]);
  assert.equal(ascents.length, 2, "both flights share the landing between the three storeys");
  const run = createSession(input);
  const steps = Array.from({ length: 18 }, () => run.step());
  assert.ok(steps.some(s => s.sample.transit.some(a => a.navigation === "crowded")));
  for (const [id, , destination] of trips) assert.ok(steps.at(-1).sample.occupancy[destination].includes(id));
});

test("only scheduled unbound destinations get seats and a cyclist occupies the exact rendered desk", () => {
  const project = registryWorld("society/european-summit-district"), cyclist = "moss-4";
  for (const person of project.people) if (person.id !== cyclist) person.trips = [];
  const input = sessionInput(projectFiles(project)), world = parse(input.world);
  assert.deepEqual(Object.keys(world.navigation.foot_places || {}), [cyclist]);
  const slots = world.navigation.foot_places[cyclist];
  const home = project.people.find(a => a.id === cyclist).teamIds[0];
  assert.deepEqual(Object.keys(slots).sort(), [home, "hospital"].sort());
  const run = createSession(input), steps = Array.from({ length: 16 }, () => run.step());
  const arrived = steps.flatMap(s => s.events).find(e => e.kind === "presence.arrived" && e.actor === cyclist && e.target === "hospital");
  assert.deepEqual(arrived.payload.at, world.navigation.nodes[slots.hospital]);
  assert.ok(gap(arrived.payload.at, streetContext(project)().locate("hospital", cyclist).at) < .00001);
  assert.equal(arrived.payload.footPlacement, true);
  const frame = steps.find(s => s.events.includes(arrived)).frame;
  assert.equal(frame.agents.find(a => a.id === cyclist).arrivalFoot, undefined, "a fixed desk supplies no intermediate cycling positions");
});
