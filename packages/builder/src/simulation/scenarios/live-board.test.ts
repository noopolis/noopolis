// A resident its mind steers boards the city's bus at a place with the transit-stop bundle, rides it and leaves at
// the next stop serving another such place, through Simfile's generic board and leave acts.
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { validateSociety, type Society } from "@noopolis/model";
import { afterAll, test } from "vitest";
import { registryDocument } from "../catalog/index.ts";
import { liveChecks, projectFiles } from "../export/index.ts";
import { sessionInput } from "../live/live-input.ts";
import type { LiveSession } from "../live/live-runtime.ts";
import type { SessionInput } from "../live/live-types.ts";

const dir = await mkdtemp(path.join(tmpdir(), "noopolis-board-"));
afterAll(() => rm(dir, { recursive: true, force: true }));
async function builtEngine(name: string, settings: object) {
  const file = path.join(dir, name + ".mjs");
  await writeFile(file, liveChecks(JSON.stringify({ ticks: 30, world: "Simfile", ...settings }))["preview/engine.mjs"] ?? "");
  return (await import(pathToFileURL(file).href)) as { createSession(input: SessionInput): LiveSession };
}
const { createSession } = await builtEngine("city", {});
const LINE = "bus-line/skin-metropolis";

function stopPlaces(): Society {
  const project: Society = validateSociety(registryDocument("skin/metropolis"));
  for (const id of ["home-3", "north-press"]) {
    const team = project.teams.find((entry) => entry.id === id);
    assert.ok(team);
    team.bundles = [{ bundle: "room-with-rules" }, { bundle: "transit-stop" }];
  }
  project.liveSession = { ...project.liveSession, agents: ["clara-silva"] };
  return project;
}

test("a steered resident boards the bus at a stop place, rides and leaves for the other stop place", () => {
  const project = stopPlaces();
  const session = createSession(sessionInput(projectFiles(project)));
  // Past the morning rush, when the household's doorway is clear.
  for (let i = 0; i < 120; i += 1) session.step();
  const start = session.step().frame.agents.find((agent) => agent.id === "clara-silva")?.place;
  session.act([{ actor: "clara-silva", act_id: "board-0", action: "board", line: LINE }]);
  const results: unknown[] = [], trail: string[] = [String(start)];
  let rode = false;
  for (let i = 0; i < 1500 && trail.at(-1) !== "north-press"; i += 1) {
    const step = session.step();
    results.push(...step.actResults.filter((result) => /board-0|leave-0/.test(JSON.stringify(result))));
    const clara = step.frame.agents.find((agent) => agent.id === "clara-silva");
    const where = clara?.place ?? (clara?.service ? "riding " + clara.service : "walking to " + clara?.to);
    if (trail.at(-1) !== where) trail.push(where);
    // Asked once while riding, the run holds the leave until the bus stands at the stop serving the printshop.
    if (clara?.stage === "riding" && !rode) {
      rode = true;
      session.act([{ actor: "clara-silva", act_id: "leave-0", action: "leave", to: "north-press" }]);
    }
  }
  // Boarded, then off once: at the printshop's stop, after any stop Simfile turned down.
  const accepted = results.map((result) => (result as { accepted: boolean }).accepted);
  assert.deepEqual([accepted[0], accepted.at(-1), accepted.filter(Boolean).length], [true, true, 2], JSON.stringify(results));
  assert.ok(rode, trail.join(" > "));
  assert.equal(trail[0], "home-3", trail.join(" > "));
  assert.equal(trail.at(-1), "north-press", trail.join(" > "));
});

test("a bus drives on with a passenger whose stop comes later, and the buses behind it move", async () => {
  const walking = await builtEngine("walking", { steeredWalking: true });
  const session = walking.createSession(sessionInput(projectFiles(stopPlaces())));
  for (let i = 0; i < 120; i += 1) session.step();
  session.act([{ actor: "clara-silva", act_id: "board-0", action: "board", line: LINE }]);
  const refusedAt = new Set<string>(), visited = new Map<string, Set<string>>();
  let rides = 0, place: string | undefined;
  for (let i = 0; i < 900 && place !== "north-press"; i += 1) {
    const { frame, actResults } = session.step();
    const clara = frame.agents.find((agent) => agent.id === "clara-silva");
    place = clara?.place;
    const own = frame.vehicles?.find((car) => car.id === clara?.vehicleId)?.stop;
    if (own && JSON.stringify(actResults).includes('"unknown_place"')) refusedAt.add(own);
    // She asks only after the printshop's stop has gone by, so the next stops are not hers.
    if (clara?.stage === "riding" && (rides += 1) === 15) session.act([{ actor: "clara-silva", act_id: "leave-0", action: "leave", to: "north-press" }]);
    if (rides > 15) for (const car of frame.vehicles ?? []) if (car.id.startsWith("bus/") && car.stop) visited.set(car.id, (visited.get(car.id) ?? new Set()).add(car.stop));
  }
  assert.ok(refusedAt.size > 1, "no wrong stop was asked");
  assert.equal(place, "north-press");
  assert.ok(visited.size > 1 && [...visited.values()].every((stops) => stops.size > 3), JSON.stringify([...visited].map(([id, stops]) => [id, stops.size])));
});
