import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import { buildingLayout, buildingFloor, buildingLocator, agentPose } from "../../../shared/layout/index.ts";
import { anchorsOnly } from "../../../shared/three/index.ts";
import { blankProject, organizationStart } from "../../../../simulation/catalog/index.ts";
import { gridSociety } from "../../../../simulation/cities/index.ts";
import { summitNeighborhood } from "../../../../simulation/catalog/summit-neighborhood-test-support.ts";
import { streetContext } from "./street-paths-context.ts";
import { engineModule, sessionInput, frameTransition } from "../../../../simulation/live/index.ts";
import { setLayout, teamFields, validateSociety } from "@noopolis/model";
import { normalizeLiveFrame } from "../../../core/index.ts";
import { projectFiles } from "../../../../simulation/export/index.ts";
import type { LiveFrame, SessionInput } from "../../../../simulation/live/index.ts";
import { must } from "../../../shared/layout/layout-test-support.ts";
import { extendWalk, pedestrianGraph } from "./indoor-navigation.ts";
import type { NavWorld, Session } from "./navigation-test-support.ts";

const { createSession }: { createSession(input: SessionInput): Session<LiveFrame> } = await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
// The height of a point, which every observed foot position carries.
const height = (at: readonly number[]): number => must(at[1]);
const gap = (a: readonly number[], b: readonly number[]): number => Math.hypot(...a.slice(0, 3).map((x, i) => x - must(b[i])));

function workshop(town = false) {
  const project = blankProject("Zeedijk Print Works", "organization", town ? organizationStart : undefined);
  if (!town) setLayout(project, project, "building");
  const rooms = ["dispatch", "ink", "binding", "press", "proofs", "store", "upstairs"];
  for (const id of rooms) {
    project.teams.push({ ...teamFields(id, id, project.rootGroupId), groupType: "Team" });
    if (id !== "upstairs") project.people.push({
      id: "host-" + id, name: id + " host", teamIds: [id], role: "Print operator",
      story: "Runs the " + id + " room at Zeedijk Print Works.", goal: "Prepare the next print run.",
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

test.each(["starter", "saved"] as const)("town office (%s) couriers walk from upstairs to dispatch within 30 ticks", source => {
  const town = workshop(true);
  // Older designs can mark the office by map symbol alone.
  if (source === "saved") {
    const root = must(town.teams.find(t => t.id === town.rootGroupId));
    root.name = "Zeedijk Office";
    delete root.buildingUse;
  }
  const project = source === "saved" ? validateSociety(JSON.parse(JSON.stringify(town))) : town;
  const input = sessionInput(projectFiles(project)), run = createSession(input);
  const steps = Array.from({ length: 30 }, () => run.step());
  const arrivals = steps.flatMap(step => step.events.filter(e => e.kind === "presence.arrived" && e.payload.place === "dispatch"));
  const couriers = ["brass", "copper", "reed", "zinc"];
  assert.deepEqual(arrivals.map(e => e.actor).filter(id => couriers.includes(id)).sort(), couriers, input.settings.warnings.join(", "));
  assert.deepEqual(input.settings.warnings, []);
  const { locate } = must(streetContext(project)());
  for (const id of couriers) {
    const start = must(must(locate("upstairs", id)).at), end = must(must(locate("dispatch", id)).at);
    assert.ok(gap(start, end) > 0, id + " has distinct desks");
    assert.ok(must(steps.at(-1)).sample.occupancy.dispatch?.includes(id), id + " stays at dispatch");
    assert.ok(steps.some(({ frame }) => frame.agents.some(a => a.id === id && a.at &&
      gap(a.at, start) > .01 && gap(a.at, end) > .01)), id + " walks between desks");
  }
});

test("four workshop agents share the real stairs, yield for one another and reach distinct visitor spaces", () => {
  const project = workshop(), input = sessionInput(projectFiles(project)), world: NavWorld = parse(input.world);
  const nav = world.navigation, layout = buildingLayout(project), locate = buildingLocator(layout, project);
  const course = must(must(Object.values(world.routes)[0]).walk), stairs = "walk/stairs/" + layout.root.id;
  assert.ok(must(nav.single_file).includes(stairs));
  const gates = nav.links.filter(([, , section]) => section === stairs);
  assert.equal(gates.filter(([a, b]) => must(nav.nodes[a])[1] !== must(nav.nodes[b])[1]).length, 2);
  assert.ok(gates.some(([a, b]) => must(nav.nodes[a])[1] === must(nav.nodes[b])[1]), "the landing and flight share one narrow passage");
  const starts = project.people.filter(p => p.trips?.length).map(({ id }) => nav.nodes[must(must((course.by_agent?.[id] || course).via[0])[1])]);
  assert.equal(new Set(starts).size, 4);
  const session = createSession(input);
  // At 5s/tick physical walking pace (1.4 m/s), four agents sharing a single-file flight finish in ~24 ticks.
  const steps = Array.from({ length: 28 }, () => session.step());
  assert.ok(steps.some(step => step.sample.transit.some(a => a.navigation === "crowded")));
  const arrivals = steps.flatMap(step => step.events.filter(e => e.kind === "presence.arrived" && e.payload.place === "dispatch" && e.actor !== "host-dispatch"));
  assert.deepEqual(arrivals.map(event => event.actor).sort(), ["brass", "copper", "reed", "zinc"]);
  assert.ok(new Set(arrivals.map(e => e.payload.tick)).size > 1);
  assert.equal(must(steps.at(-1)).sample.occupancy.dispatch?.length, 5);
  const seen = new Set<string>();
  for (let i = 3; i < steps.length; i++) {
    const transition = frameTransition(must(steps[i - 1]).frame, must(steps[i]).frame);
    if (!transition) continue;
    for (let k = 0; k < 96; k++) {
      const frame = must(normalizeLiveFrame(transition(k / 96)));
      const poses = frame.agents.map(a => {
        const p = agentPose(a, locate);
        if (a.at) {
          assert.ok(gap(a.at, must(p.at)) < .001, "the floor displays the actual observed feet, including sidesteps");
          if (height(a.at) > 1 && height(a.at) < layout.story) seen.add(a.id);
        }
        return p;
      });
      for (const [j, p] of poses.entries()) for (const other of poses.slice(j + 1)) {
        assert.ok(gap(must(p.at), must(other.at)) >= nav.foot_spacing - .002,
          p.id + " overlaps " + other.id + " at " + frame.renderTick);
      }
    }
  }
  assert.equal(seen.size, 4);
  const replay = createSession(input);
  for (const step of steps) assert.deepEqual(replay.step().frame, step.frame);
});

test("a resident leaves their side of a shared bedroom while their housemate stays home", () => {
  const project = summitNeighborhood();
  for (const person of project.people) if (person.id !== "quill-3") person.trips = [];
  const input = sessionInput(projectFiles(project)), run = createSession(input);
  const steps = Array.from({ length: 14 }, () => run.step());
  assert.ok(steps.some(step => step.sample.occupancy.hospital?.includes("quill-3")));
  const home = must(must(project.people.find(person => person.id === "dial-6")).teamIds[0]);
  assert.ok(steps.every(step => must(step.sample.occupancy[home]).includes("dial-6")));
});

test("office walkers stop on the approach while opposing traffic clears the shared flight", () => {
  const project = workshop();
  const upward = must(project.people.find(p => p.id === "zinc"));
  upward.teamIds = ["dispatch"];
  Object.assign(must(must(upward.trips)[0]), { from: "dispatch", to: "upstairs" });
  const layout = buildingLayout(project), locate = buildingLocator(layout, project);
  const bottom = must(must(locate("dispatch", upward.id)).at)[1], top = bottom + layout.story;
  const { foot, top: landing } = must(buildingFloor(layout, 0, { mesh: anchorsOnly }).stairs);
  const input = sessionInput(projectFiles(project)), { foot_spacing: diameter } = (parse(input.world) as NavWorld).navigation;
  const run = createSession(input);
  // At 5s/tick physical walking pace, three downward walkers plus one opposing walker finish in ~27 ticks.
  const steps = Array.from({ length: 30 }, () => run.step());
  const traversed = new Set<string>();
  let approachWait = false;
  for (let i = 1; i < steps.length; i++) {
    const between = must(frameTransition(must(steps[i - 1]).frame, must(steps[i]).frame, true));
    for (let k = 0; k < 48; k++) {
      const { agents } = must(normalizeLiveFrame(between(k / 48)));
      for (const a of agents) if (a.at && Math.abs(height(a.at) - bottom) < .01 &&
        must(a.at[0]) > foot[0] + .35 && must(a.at[0]) < landing[0] - .15)
        assert.ok(Math.abs(must(a.at[2]) - foot[2]) > .57, "a ground-floor walker uses the aisle beside the steps");
      if (agents.some(a => {
        if (a.navigation !== "crowded" || a.footMoving !== false || !a.at || !a.from) return false;
        if (!agents.some(other => other.id !== a.id && other.from === a.to && other.to === a.from)) return false;
        const seat = must(locate(a.from, a.id).at);
        return Math.abs(height(a.at) - height(seat)) < .01 && gap(a.at, seat) > diameter;
      })) approachWait = true;
      const onStairs = agents.filter(a => a.at && height(a.at) > bottom + .05 && height(a.at) < top - .05);
      if (!onStairs.length) continue;
      for (const a of onStairs) traversed.add(a.id);
      assert.ok(onStairs.every(a => a.id === upward.id) || onStairs.every(a => a.id !== upward.id));
    }
  }
  assert.deepEqual([...traversed].sort(), ["brass", "copper", "reed", "zinc"]);
  assert.ok(approachWait, "a walker who already left their seat is stationary on the origin floor while opposing traffic clears");
  const last = must(steps.at(-1)).sample.occupancy;
  assert.ok(must(last.upstairs).includes(upward.id));
  for (const id of ["brass", "copper", "reed"]) assert.ok(must(last.dispatch).includes(id));
});

test("two apartment residents can swap floors through a single switchback stairwell", () => {
  const project = gridSociety(3, { layout: "metropolis" });
  for (const person of project.people) person.trips = [];
  const trips: [string, string, string][] = [
    ["nora-lin", "home-1", "home-3"],
    ["clara-silva", "home-3", "home-1"],
  ];
  for (const [id, from, to] of trips) must(must(project.people.find(p => p.id === id)).trips).push({
    id: "visit", from, to, mode: "Walk", departure: "08:00", minutes: 15, channels: [],
  });
  const input = sessionInput(projectFiles(project)), { navigation }: NavWorld = parse(input.world);
  const shafts = must(navigation.single_file).filter(s => s.startsWith("walk/stairs/"));
  assert.equal(shafts.length, 1);
  const gates = navigation.links.filter(([, , section]) => section === shafts[0]);
  const ascents = gates.filter(([a, b]) => must(navigation.nodes[a])[1] < must(navigation.nodes[b])[1]);
  assert.equal(ascents.length, 2, "both flights share the landing between the three storeys");
  const run = createSession(input);
  // At 5s/tick physical walking pace, two residents swapping floors through a switchback finish at tick 18.
  const steps = Array.from({ length: 20 }, () => run.step());
  assert.ok(steps.some(s => s.sample.transit.some(a => a.navigation === "crowded")));
  for (const [id, , destination] of trips) assert.ok(must(must(steps.at(-1)).sample.occupancy[destination]).includes(id));
});

test("only scheduled unbound destinations get seats and an unbound rider occupies the exact rendered desk", () => {
  const project = summitNeighborhood(), rider = "moss-4";
  for (const person of project.people) {
    if (person.id !== rider) person.trips = [];
    else for (const trip of person.trips || []) trip.mode = "Horse";
  }
  const input = sessionInput(projectFiles(project)), world: NavWorld = parse(input.world);
  assert.deepEqual(Object.keys(world.navigation.foot_places || {}), [rider]);
  const slots = must(world.navigation.foot_places?.[rider]);
  const home = must(must(project.people.find(a => a.id === rider)).teamIds[0]);
  assert.deepEqual(Object.keys(slots).sort(), [home, "hospital"].sort());
  const run = createSession(input), steps = Array.from({ length: 16 }, () => run.step());
  const arrived = must(steps.flatMap(s => s.events).find(e => e.kind === "presence.arrived" && e.actor === rider && e.target === "hospital"));
  assert.deepEqual(arrived.payload.at, must(world.navigation.nodes[must(slots.hospital)]));
  const desk = must(streetContext(project)()).locate("hospital", rider);
  const observed = arrived.payload.at;
  assert.ok(gap(must(observed), must(must(desk).at)) < .001);
  assert.equal(arrived.payload.footPlacement, true);
  const frame = must(steps.find(s => s.events.includes(arrived))).frame;
  assert.equal(must(frame.agents.find(a => a.id === rider)).arrivalFoot, undefined, "a fixed desk supplies no intermediate riding positions");
});

test("extendWalk keeps the final indoor leg when a penultimate gate would round onto the start mark", () => {
  const nav = { nodes: [[10, 0, 0, 0], [20, 0, 0, 0]], links: [[0, 1, "walk/doorway/a"]] as [number, number, string?][] };
  const graph = pedestrianGraph(nav, 1);
  const before = [
    { from: [0, 0, 0], to: [9.8, 0, 0], length: 9.8 },
    { from: [9.8, 0, 0], to: [10, 0, 0], length: .2 },
  ];
  const via = extendWalk(graph, [[.014, 0], [1, 1]], before);
  const pairs = new Set(nav.links.map(([a, b]) => a + ">" + b));
  for (let i = 1; i < via.length; i++) {
    assert.ok(via[i]![0] > via[i - 1]![0], "progress strictly increases");
    assert.ok(pairs.has(via[i - 1]![1] + ">" + via[i]![1]), "every consecutive gate is linked");
  }
});
