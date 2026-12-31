import { liveSessionFiles, sessionInput } from "@noopolis/builder/live";
import { registryDocument } from "@noopolis/builder/presets";
import { bodyRecorder, compileProject, setAgentMind, validateSociety } from "@noopolis/model";
import { expect, it } from "vitest";
import { indoorRecorder } from "./headless-run.ts";

it("records the shared space and exact work area separately throughout a studio day", () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  const indoor = indoorRecorder(project);
  const place = "home-mara-julian", agent = "mara";
  const frames = bodyRecorder();
  const pose = (tick: number) => {
    const frame = indoor.frame({ tick, loop: 0, agents: [{ id: agent, place }] }, 570);
    frames.ingest(frame);
    return frame.agents[0];
  };
  indoor.note({ kind: "sleep", agent, place, asleep: true });
  expect(pose(0)).toMatchObject({ sleeping: true, zone: "bedroom", room: "open room" });
  indoor.note({ kind: "sleep", agent, place, asleep: false });
  indoor.note({ kind: "spot", agent, place, room: "living room" });
  expect(pose(1)).toMatchObject({ zone: "living room", room: "open room" });
  indoor.note({ kind: "spot", agent, place, room: "kitchen" });
  expect(pose(2)).toMatchObject({ zone: "kitchen", room: "open room" });
  indoor.note({ kind: "home-action", agent, place, room: "kitchen", taskId: "cup", prop: "kettle", action: "pour cup", durationSec: 20 });
  expect(pose(3)).toMatchObject({ zone: "kitchen", room: "open room", taskId: "cup" });
  indoor.note({ kind: "spot", agent, place, room: "bathroom" });
  expect(pose(4)).toMatchObject({ room: "bathroom", activity: null });
  expect(frames.record.spans.map(a => a.zone)).toEqual(["bedroom", "living room", "kitchen", "kitchen", undefined]);
});

it("uses the same sleep state for perception and the recorded body, including a daytime nap and a late wake", () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  const id = "mara", place = "home-mara-julian";
  const person = project.people.find(p => p.id === id);
  if (!person) throw Error("Missing resident");
  setAgentMind(person, { body: "llm" });
  const recorder = indoorRecorder(project);
  const observe = recorder.observations(sessionInput(compileProject(project, liveSessionFiles)));
  function states(tick: number, minute: number) {
    const frame = { tick, loop: 0, agents: [{ id, place }] };
    const sample = { tick, sim_time: tick, variables: { local_minute: minute }, occupancy: {}, transit: [] };
    const seen = observe({ frame, sample, events: [], actions: [], messages: [], actResults: [], done: false });
    return [seen.agents[0]?.sleeping ?? false, recorder.frame(frame, minute).agents[0]?.sleeping];
  }
  expect(states(0, 600)).toEqual([false, false]);
  recorder.note({ kind: "sleep", agent: id, place, asleep: true });
  expect(states(1, 600)).toEqual([true, true]);
  recorder.note({ kind: "sleep", agent: id, place, asleep: false });
  expect(states(2, 120)).toEqual([false, false]);
  expect(indoorRecorder(project).frame({ tick: 0, loop: 0, agents: [{ id, place }] }, 120).agents[0]?.sleeping).toBe(true);
});

it("feeds a world refusal back to the mind, even if there was no visible change of place", () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  const observe = indoorRecorder(project).observations(sessionInput(compileProject(project, liveSessionFiles)));
  const frame = { tick: 50, loop: 0, agents: [{ id: "tomas", to: "home-vega" }] };
  const sample = { tick: 50, sim_time: 50, variables: {}, occupancy: {}, transit: [] };
  const actResults = [{ act_id: "mind-tomas-50", accepted: false, code: "already_travelling" }];
  const observed = observe({ frame, sample, actResults, events: [], actions: [], messages: [], done: false });
  expect(observed.travel).toEqual([{ actId: "mind-tomas-50", accepted: false, code: "already_travelling" }]);
  expect(observed.agents[0]).toMatchObject({ id: "tomas", moving: true, to: "home-vega" });
});

it("records the same map scale that the mind uses when walkers pass", () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  const recorder = indoorRecorder(project);
  const observe = recorder.observations(sessionInput(compileProject(project, liveSessionFiles)));
  const pair = (tick: number, x: number) => {
    const frame = { tick, loop: 0, agents: [{ id: "tomas", to: "dia-market", at: [0, 0, 0] },
      { id: "lucia", to: "dia-market", at: [x, 0, 0] }] };
    const sample = { tick, sim_time: tick, variables: {}, occupancy: {}, transit: [] };
    const seen = observe({ frame, sample, actResults: [], events: [], actions: [], messages: [], done: false });
    expect(recorder.frame(frame, seen.minute)).toMatchObject({ metersPerWorldUnit: 2.4 });
    return seen.agents[0]?.nearby;
  };
  expect(pair(20, 2)).toMatchObject([{ id: "lucia", distanceM: 4.8 }]);
  expect(pair(21, 3)).toEqual([]);
});
