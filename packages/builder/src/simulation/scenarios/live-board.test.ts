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
const engine = path.join(dir, "engine.mjs");
await writeFile(engine, liveChecks('{"ticks":30,"world":"Simfile"}')["preview/engine.mjs"] ?? "");
const { createSession } = (await import(pathToFileURL(engine).href)) as { createSession(input: SessionInput): LiveSession };
const LINE = "bus-line/skin-metropolis";

test("a steered resident boards the bus at a stop place, rides and leaves for the other stop place", () => {
  const project: Society = validateSociety(registryDocument("skin/metropolis"));
  for (const id of ["home-3", "north-press"]) {
    const team = project.teams.find((entry) => entry.id === id);
    assert.ok(team);
    team.bundles = [{ bundle: "room-with-rules" }, { bundle: "transit-stop" }];
  }
  project.liveSession = { ...project.liveSession, agents: ["clara-silva"] };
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
