// Residents who decide for themselves ride the city's real lines between the places of their own day: from where they stand to
// the real stop, aboard, and on to where they go. In the office scene the harbour lies between some homes and work.
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { CITY_UNIT, validateSociety } from "@noopolis/model";
import { afterAll, expect, test } from "vitest";
import { registryDocument } from "../catalog/index.ts";
import { liveChecks, projectFiles } from "../export/index.ts";
import { boardingLines, sessionInput } from "../live/index.ts";
import type { LiveSession } from "../live/live-runtime.ts";
import type { SessionInput } from "../live/live-types.ts";

const dir = await mkdtemp(path.join(tmpdir(), "noopolis-rides-"));
afterAll(() => rm(dir, { recursive: true, force: true }));
const file = path.join(dir, "city.mjs");
await writeFile(file, liveChecks(JSON.stringify({ ticks: 30, world: "Simfile" }))["preview/engine.mjs"] ?? "");
const { createSession } = await import(pathToFileURL(file).href) as { createSession(input: SessionInput): LiveSession };

function inputFor(scene: string, agents: string[], startMinute: number): SessionInput {
  const project = validateSociety(registryDocument(scene));
  project.liveSession = { ...project.liveSession, agents, startMinute, ownChoice: true };
  return sessionInput(projectFiles(project));
}

/** Plays one trip each by the day's line: where everybody was, where they waited and their quickest step on foot. */
function ride(input: SessionInput, trips: Record<string, { line: string; to: string }>) {
  const session = createSession(input), lines = boardingLines(input).lines, seconds = (input.minutesPerTick ?? 1 / 60) * 60;
  const trail = new Map(Object.keys(trips).map(id => [id, [] as string[]])), at = new Map<string, number[]>(), asked = new Set<string>();
  const waited = new Map<string, number[]>();
  let fastest = 0;
  for (let i = 0; i < 500; i += 1) {
    const { frame } = session.step();
    for (const [id, { line, to }] of Object.entries(trips)) {
      const me = frame.agents.find(agent => agent.id === id)!, way = trail.get(id)!;
      if (!i) session.act([{ actor: id, act_id: "board-" + id, action: "board", line, stop: lines[me.place!]!.find(l => l.line === line)!.to[to]!.stop }]);
      const where = me.place ?? me.stage ?? "on the way", before = at.get(id), now = me.at;
      const onFoot = (me.stage === "access" || me.stage === "egress") && way.at(-1) === where;
      if (way.at(-1) !== where) way.push(where);
      if (me.stage === "riding" && !asked.has(id)) {
        asked.add(id);
        session.act([{ actor: id, act_id: "leave-" + id, action: "leave", to }]);
      }
      if (now && before && onFoot) fastest = Math.max(fastest, Math.hypot(now[0]! - before[0]!, now[2]! - before[2]!) / seconds);
      if (me.stage === "waiting" && now) waited.set(id, [...now]);
      if (now) at.set(id, [...now]); else at.delete(id);
    }
    if ([...trail].every(([id, way]) => way.length > 1 && way.at(-1) === trips[id]!.to)) break;
  }
  return { trail: Object.fromEntries(trail), fastest, waited };
}
const WALK = 1.34 / CITY_UNIT;

test("people on the far shore take the ferry they need and walk to work", () => {
  const input = inputFor("society/scene-office-day", ["tom", "sanne", "ana"], 470), { lines } = boardingLines(input);
  expect(lines["home-de-wit"]?.map(l => l.name)).toEqual(["Ferry F7"]);
  expect(lines["home-visser"]?.map(l => l.name)).toEqual(["Ferry F4"]);
  // Ana lives on the office's own shore: no line takes her there sooner than her feet.
  expect(lines["home-ferreyra"]).toBeUndefined();
  const { trail, fastest } = ride(input, { tom: { line: "line-ferry-f7", to: "slipway-office" }, sanne: { line: "line-ferry-f4", to: "slipway-office" } });
  expect(trail).toEqual({
    tom: ["home-de-wit", "access", "waiting", "riding", "egress", "slipway-office"],
    sanne: ["home-visser", "access", "waiting", "riding", "egress", "slipway-office"],
  });
  expect(fastest).toBeLessThan(WALK * 1.25);
}, 30_000);

test("two people of one Berlin home take the tram from the side that leads to their own work", () => {
  const input = inputFor("society/berlin", ["stefan-becker", "katrin-becker"], 360), { lines } = boardingLines(input);
  const tram = lines["home-becker"]!.find(l => l.line === "line-m5")!;
  expect(tram).toMatchObject({ name: "Tram M5", to: { hauptbahnhof: { stop: "u-naturkundemuseum" }, "rotes-rathaus": { stop: "u-naturkundemuseum-r" } } });
  const { trail, fastest } = ride(input, { "stefan-becker": { line: tram.line, to: "hauptbahnhof" }, "katrin-becker": { line: tram.line, to: "rotes-rathaus" } });
  for (const [id, work] of [["stefan-becker", "hauptbahnhof"], ["katrin-becker", "rotes-rathaus"]] as const) {
    expect(trail[id]!.filter(stage => stage !== "waiting")).toEqual(["home-becker", "access", "riding", "egress", work]);
  }
  expect(fastest).toBeLessThan(WALK * 1.25);
}, 60_000);

test("two people of one home wait for the same ferry without standing in each other's way", () => {
  const scene = validateSociety(registryDocument("society/scene-office-day")), sanne = scene.people.find(p => p.id === "sanne")!;
  Object.assign(scene.people.find(p => p.id === "mei")!, { teamIds: sanne.teamIds, trips: sanne.trips });
  scene.liveSession = { ...scene.liveSession, agents: ["sanne", "mei"], startMinute: 470, ownChoice: true };
  const trip = { line: "line-ferry-f4", to: "slipway-office" }, { trail, waited } = ride(sessionInput(projectFiles(scene)), { sanne: trip, mei: trip });
  for (const id of ["sanne", "mei"]) expect(trail[id]).toEqual(["home-visser", "access", "waiting", "riding", "egress", "slipway-office"]);
  const [a, b] = [waited.get("sanne")!, waited.get("mei")!];
  expect(Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!) * CITY_UNIT).toBeGreaterThan(.5);
}, 30_000);
