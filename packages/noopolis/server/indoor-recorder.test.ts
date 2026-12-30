import { registryDocument } from "@noopolis/builder/presets";
import { bodyRecorder, validateSociety } from "@noopolis/model";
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
