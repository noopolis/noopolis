import { wireTools } from "./tool-wiring.js";
import { stringify } from "yaml";
import { cityEnvironment, generatedCityWorld } from "./city-environment.js";
export { tickMinutes } from "./sim-time.js";
export function tripPlace(label, person, sites) {
  if (!label) return null;
  const match = value => value?.toLowerCase() === label.toLowerCase();
  const exact = sites.find(site => match(site.id) || match(site.anchor)) || sites.find(site => match(site.name));
  if (exact) return exact.id;
  const homes = sites.filter(site => site.groupType === "Household" && person.teamIds.includes(site.id));
  return homes.length === 1 && (match("home") || person.story?.includes(" at " + label + " in ")) ? homes[0].id : null;
}
export const yamlText = (value) => stringify(value, { lineWidth: 0 });
export function simulationSource(s) {
  if (s.worldFiles?.Simfile !== undefined) return s.worldFiles.Simfile;
  const source = { simfile_version: "0.1", name: s.id, spawnfile: "./Spawnfile", clock: { seed: s.id, tick: "1s" } };
  return yamlText(cityEnvironment(s) ? generatedCityWorld(s, source) : source);
}
export function teamDirectory(s, id) {
  const teams = new Map(s.teams.map((t) => [t.id, t]));
  const parts = [],
    seen = new Set();
  for (let t = teams.get(id); t && t.id !== s.rootGroupId; t = teams.get(t.parentId)) {
    if (seen.has(t.id)) throw Error("A group cannot contain itself.");
    seen.add(t.id);
    parts.unshift("teams/" + t.id);
  }
  return parts.join("/");
}
export function worldFiles(s) {
  const files = {};
  if (s.newsReplay) {
    files["briefing/news.jsonl"] = s.newsReplay.archive.map((row) => JSON.stringify(row)).join("\n") + "\n";
    files["briefing/scenario.json"] =
      JSON.stringify(
        {
          edition: s.newsReplay.edition,
          cutoff: s.newsReplay.cutoff,
          interests: s.newsReplay.interests,
        },
        null,
        2,
      ) + "\n";
  }
  const native = s.worldFiles || {};
  if (s.sourceNotes?.length)
    files["SOURCE-NOTES.md"] =
      "# Source folder dependencies\n\n" + s.sourceNotes.map((line) => "- " + line).join("\n") + "\n";
  for (const [path, body] of Object.entries(native)) {
    if (!["Simfile", "board/Simfile", "reader/follows.yaml"].includes(path) || typeof body !== "string")
      throw Error("Unsupported world project file.");
    files[path] = body;
  }
  files.Simfile ??= simulationSource(s);
  const receiver = {
    version: "moltnet.v1",
    network: { id: s.id, name: s.name },
    server: { listen_addr: "127.0.0.1:8787", human_ingress: false, direct_messages: false },
    auth: { mode: "open", public_read: false },
    storage: { kind: "sqlite", sqlite: { path: ".moltnet/local.sqlite" } },
  };
  if (s.follows?.length) receiver.follows = s.follows;
  files.Moltnet = yamlText(receiver);
  return files;
}
export function agentSource(person) {
  const docs = { system: "AGENTS.md" };
  if (person.soul !== undefined) docs.soul = "SOUL.md";
  if (person.toolNotes) docs.extras = { tools: "TOOLS.md" };
  if (person.seed) docs.memory = "MEMORY.md";
  const manifest = {
    spawnfile_version: "0.1",
    kind: "agent",
    name: person.id,
    ...(person.summary ? { description: person.summary } : {}),
    runtime: person.runtime || "openclaw",
    workspace: { docs },
  };
  if (person.execution) manifest.execution = person.execution;
  if (person.memory?.length) manifest.memory = person.memory;
  const filter = wireTools(person, manifest);
  if (person.surfaces) manifest.surfaces = person.surfaces;
  if (person.schedule) manifest.schedule = person.schedule;
  return { source: yamlText(manifest), filter };
}
