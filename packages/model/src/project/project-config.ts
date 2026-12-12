// The exported project checks bundle simulationSource and teamDirectory (scripts/build-project-checks.ts),
// so type changes here must not change the emitted JavaScript.
import { exportedRuntime } from "./agent-execution.ts";
import { wireTools, type AgentManifest } from "./tool-wiring.ts";
import { installSceneDynamics } from "./scene-compile.ts";
import { parse, stringify } from "yaml";
import { cityEnvironment, generatedCityWorld } from "./city-environment.ts";
import type { Person, Society, Team } from "./schema.ts";
import { CURRENT_SIMFILE_VERSION, upgradeSimfileSource, type SimWorld } from "./simfile.ts";
import { FIXED_WORLD_FILES, referencedWorldProjectPaths } from "../export/world-sidecar-paths.ts";
export { tickMinutes, tickSeconds } from "./sim-time.ts";

// A place a journey can name: a group, an outdoor place or a shared room.
export interface TripSite { id: string; name: string; anchor?: string | undefined; groupType?: string | undefined }

export function tripPlace(label: string | null | undefined, person: Person, sites: TripSite[]): string | null {
  if (!label) return null;
  const match = (value: string | undefined) => value?.toLowerCase() === label.toLowerCase();
  const exact = sites.find(site => match(site.id) || match(site.anchor)) || sites.find(site => match(site.name));
  if (exact) return exact.id;
  const homes = sites.filter(site => site.groupType === "Household" && person.teamIds.includes(site.id));
  return homes.length === 1 && (match("home") || person.story?.includes(" at " + label + " in ")) ? homes[0]?.id ?? null : null;
}
export const yamlText = (value: unknown): string => stringify(value, { lineWidth: 0 });
export function simulationSource(s: Society): string {
  if (s.worldFiles?.Simfile !== undefined) {
    const text = upgradeSimfileSource(s.worldFiles.Simfile);
    return s.dynamics ? yamlText(installSceneDynamics(s, parse(text) as SimWorld)) : text;
  }
  const source: SimWorld = { simfile_version: CURRENT_SIMFILE_VERSION, name: s.id, spawnfile: "./Spawnfile", clock: { seed: s.id, tick: "1s" } };
  return yamlText(installSceneDynamics(s, cityEnvironment(s) ? generatedCityWorld(s, source) : source));
}
export function teamDirectory(s: Society, id: string): string {
  const teams = new Map<string | null, Team>(s.teams.map((t) => [t.id, t]));
  const parts: string[] = [],
    seen = new Set<string>();
  for (let t = teams.get(id); t && t.id !== s.rootGroupId; t = teams.get(t.parentId)) {
    if (seen.has(t.id)) throw Error("A group cannot contain itself.");
    seen.add(t.id);
    parts.unshift("teams/" + t.id);
  }
  return parts.join("/");
}
export function worldFiles(s: Society): Record<string, string> {
  const files: Record<string, string> = {};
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
  const referenced = referencedWorldProjectPaths(native);
  for (const [path, body] of Object.entries(native)) {
    const allowed = FIXED_WORLD_FILES.has(path) || referenced.has(path);
    if (!allowed || typeof body !== "string")
      throw Error("Unsupported world project file.");
    files[path] = path === "Simfile" || path === "board/Simfile" ? upgradeSimfileSource(body) : body;
  }
  if (!files.Simfile || s.dynamics) files.Simfile = simulationSource(s);
  const receiver: Record<string, unknown> = {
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
// wire adds manifest fields the export owns elsewhere (the rulebook tool) before the manifest is written.
export function agentSource(person: Person, wire?: (manifest: AgentManifest) => void): { source: string; filter: boolean } {
  const docs: Record<string, unknown> = { system: "AGENTS.md" };
  if (person.soul !== undefined) docs.soul = "SOUL.md";
  if (person.toolNotes) docs.extras = { tools: "TOOLS.md" };
  if (person.seed) docs.memory = "MEMORY.md";
  const repos = person.resources?.filter((r) => r.kind);
  const manifest: AgentManifest = {
    spawnfile_version: "0.1",
    kind: "agent",
    name: person.id,
    ...(person.summary ? { description: person.summary } : {}),
    runtime: exportedRuntime(person),
    workspace: { docs, ...(repos?.length ? { resources: repos } : {}) },
  };
  if (person.execution) manifest.execution = person.execution;
  if (person.memory?.length) manifest.memory = person.memory;
  const filter = wireTools(person, manifest);
  wire?.(manifest);
  if (person.surfaces) manifest.surfaces = person.surfaces;
  if (person.schedule) manifest.schedule = person.schedule;
  return { source: yamlText(manifest), filter };
}
