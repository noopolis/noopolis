// The registry's governments: the Senate of Rome in the Curia and the Municipal Council in the neutral Metropolis grid sample.
// Each compiles its roles and rulebook tool to Spawnfile and its laws to Simfile, and its agenda plays in the
// deterministic browser run as world.act events. Amsterdam stays without one.
import { test } from "vitest";
import assert from "node:assert/strict";
import { parse } from "yaml";
import { civicEventOf, setAgentMind, validateSociety, type Society } from "@noopolis/model";
import { projectFiles } from "../export/index.ts";
import { sessionInput } from "../live/index.ts";
import { loadEngine, must, textFile } from "../world/world-test-support.ts";
import { registryWorld } from "../catalog/index.ts";
import { metropolisGridPreview } from "../cities/index.ts";

interface Decision { id: string; agent: string; tick: number }
interface AgentManifest { environment?: { mcp_servers?: { name: string; tools?: string[] }[] } }

async function playedLaws(project: Society, until: number): Promise<[number, string, number][]> {
  const engine = await loadEngine();
  const session = engine.createSession(sessionInput(projectFiles(project)));
  const laws: [number, string, number][] = [];
  for (let tick = 0; tick <= until; tick++)
    for (const event of session.step().events) {
      const law = civicEventOf(project, event);
      if (law) laws.push([tick, law.change.id, law.version]);
    }
  return laws;
}

test("the Senate of Rome sits in the Curia and plays its agenda as Simfile acts", { timeout: 120_000 }, async () => {
  const rome = validateSociety(registryWorld("society/rome"));
  // Start before the 06:16 agenda. The new 10:30 opening (#126) has already passed all three acts.
  rome.liveSession = { ...rome.liveSession, startMinute: 375 };
  for (const person of rome.people) setAgentMind(person, { body: "llm" });
  assert.equal(rome.civics?.government?.seat, "rome-curia");
  const files = projectFiles(rome);
  const team = textFile(files, "TEAM.md");
  assert.match(team, /## Civic order\n\nGovernment: Senate of Rome, seated in `rome-curia` \(Curia Julia\)/);
  // The Quirinal adds two senators to the roll (#151).
  assert.match(team, /Rank 2, Senator \(`senator`\), reports to Consul \(`consul`\)\. May read the rulebook, enact, amend and repeal rules\. Held by `toga-08`, `sextus-anicius-paulinus`, `flavius-optatus`, `lucius-fabius-cilo`, `aulus-licinius-hortensis`, `quintus-fulvius-maximus`, `lucius-betitius-perpetuus`\./);
  assert.match(textFile(files, "agents/toga-08/AGENTS.md"), /## Civic role\n\nYou are Senator \(`senator`\), rank 2\./);
  const tools = (id: string) => (parse(textFile(files, "agents/" + id + "/Spawnfile")) as AgentManifest).environment?.mcp_servers
    ?.find((server) => server.name === "rulebook")?.tools;
  assert.deepEqual(tools("toga-08"), ["read_rulebook", "change_rule"]);
  assert.deepEqual(tools("curator-07"), ["read_rulebook", "report_violation", "list_reports"]);
  assert.deepEqual(tools("iudex-09"), ["read_rulebook", "list_reports"]);
  assert.deepEqual(tools("octavia-secunda"), ["read_rulebook"]);
  assert.ok(files["infrastructure/civics.tar"] instanceof Uint8Array);
  const world = parse(textFile(files, "preview/Simfile")) as { variables: Record<string, { initial?: number; fed_by?: string }> };
  assert.deepEqual(world.variables.law_no_carts_by_day, { scope: "global", range: "0..999", initial: 1, fed_by: "toga-08" });
  assert.equal(world.variables.law_grain_dole?.initial, 0);
  assert.equal(world.variables.civic_reports_curator_07?.fed_by, "curator-07");
  const secondsPerTick = must(sessionInput(files).minutesPerTick, "tick duration") * 60;
  const { decisions } = JSON.parse(textFile(files, "browser-agents.json")) as { decisions: Decision[] };
  assert.deepEqual(decisions.filter((d) => d.id.startsWith("civic.")).map((d) => [d.id, d.agent, d.tick * secondsPerTick]),
    [["civic.grain-dole", "toga-08", 60], ["civic.light-scale", "curator-07", 180], ["civic.carts-at-night", "toga-08", 240]]);
  const laws = await playedLaws(rome, 240 / secondsPerTick);
  assert.deepEqual(laws.map(([tick, id, version]) => [tick * secondsPerTick, id, version]),
    [[60, "grain-dole", 1], [180, "light-scale", 1], [240, "carts-at-night", 2]]);
});

test("the Municipal Council sits in City Hall; Amsterdam has no government", { timeout: 120_000 }, async () => {
  const metro = validateSociety(metropolisGridPreview());
  const civics = must(metro.civics, "civics");
  assert.equal(civics.government?.seat, "city-hall");
  const mayor = must(metro.people.find((p) => p.civicRole === "mayor"), "a mayor");
  assert.ok(mayor.teamIds.includes("city-hall"));
  assert.equal(metro.people.filter((p) => p.civicRole === "police" && p.teamIds.includes("police-station")).length, 1);
  assert.deepEqual(civics.rulebook.rules.map((r) => r.id), ["quiet-hours", "cycle-lane-clearance", "sidewalk-seating"]);
  assert.deepEqual(await playedLaws(metro, 51), [[27, "park-care", 1], [51, "cycle-lane-report", 1]]);
  const amsterdam = registryWorld("society/amsterdam");
  assert.equal(amsterdam.civics, undefined);
  assert.ok(amsterdam.people.every((p) => p.civicRole === undefined));
});
