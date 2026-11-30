import source from "./voice-payload.json" with { type: "json" };
import { teamDirectory } from "../project/project-config.ts";
import type { ProjectFiles, Society } from "../project/schema.ts";
import type { ExportTeam } from "./spawnfile-model.ts";

interface CompileUnit { source: string; speakers: string[] }

// Spawnfile v0.1 accepts at most 128 distinct agents in a native organization.
const nativeLimit = 128;
const publicAdapter = "adapters:\n  scripted-voice: ./harness/adapter.mjs\n";

function compileUnits(society: Society, teams: Map<string, ExportTeam>, root: ExportTeam): CompileUnit[] {
  const rosters = new Map<ExportTeam, Set<string>>();
  const team = (id: string): ExportTeam => teams.get(id) as ExportTeam;
  function roster(group: ExportTeam): Set<string> {
    const ids = new Set(group.people);
    for (const child of group.children)
      for (const id of roster(team(child))) ids.add(id);
    rosters.set(group, ids);
    return ids;
  }
  roster(root);
  const units: CompileUnit[] = [];
  function cut(group: ExportTeam): void {
    const speakers = [...rosters.get(group) ?? []].sort();
    if (speakers.length <= nativeLimit) {
      if (speakers.length) units.push({ source: group === root ? "." : teamDirectory(society, group.id), speakers });
      return;
    }
    const covered = new Set<string>();
    for (const id of group.children) {
      const child = team(id);
      cut(child);
      for (const speaker of rosters.get(child) ?? []) covered.add(speaker);
    }
    for (const id of group.people.filter((speaker) => !covered.has(speaker)))
      units.push({ source: "agents/" + id, speakers: [id] });
  }
  cut(root);
  return units;
}

export function addScriptedHarness(files: ProjectFiles, society: Society, teams: Map<string, ExportTeam>, root: ExportTeam): void {
  const scripted = society.people.filter((p) => (typeof p.runtime === "object" ? p.runtime.name : p.runtime) === "scripted-voice");
  if (!scripted.length) return;
  files.Spawnfile = String(files.Spawnfile) + "\n" + publicAdapter;
  files["harness/adapter.mjs"] = source["adapter.mjs"];
  files["harness/voice.mjs"] = source["voice.mjs"];
  if (scripted.length !== society.people.length) return;
  const units = compileUnits(society, teams, root);
  files["rehearse.mjs"] = source["rehearse.mjs"];
  files["rehearsal.json"] = JSON.stringify({ units }, null, 2) + "\n";
  files["REHEARSAL.md"] = [
    "# Rehearse " + society.name.replace(/[\r\n]+/gu, " "), "",
    "Unzip this folder and open a terminal here. Use Node 22 or later and a Spawnfile CLI supporting project-local adapters.", "",
    "```sh", "node rehearse.mjs compile", "node rehearse.mjs run > transcript.jsonl", "```", "",
    "If Spawnfile is installed in another checkout, pass its absolute CLI path after compile.", "",
    "This cast has " + scripted.length + " voices. The compiler builds " + units.length + " native Spawnfile project(s). " +
      (units.length > 1 ? "Each project comes from a branch of the organization, within Spawnfile's 128-agent limit. " : "") +
      "The full organization and its team and agent sources are in this folder.", "",
    "Each compiled voice runs locally in Node. It reads its own script and speaks one line per round. " +
      "The transcript lists speakers by ID within each round. Shared members speak once per round. " +
      "The rehearsal needs no model, account, Docker daemon or messaging service.", "",
    "Edit a voice in the builder with Edit profile, Speaking lines. Export and compile again to hear the change. " +
      "You can also edit runtime.options.lines in an agent's Spawnfile. The run reads the last successful compilation in .rehearsal.", "",
  ].join("\n");
}
