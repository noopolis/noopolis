// The composed-run world of an exported organization: what `simfile run ./Simfile --view` needs to host the
// people of a Spawnfile project in a world sidecar. It adds the Simfile's `dynamics`, `actors`, `world` and
// `world_sidecar` blocks, plus a portable composed/ folder (the binding, the kernel, the stage and a small
// dynamics provider). Nothing here names an absolute path: the run supplies the Simfile and Spawnfile paths.
import { parse } from "yaml";
import { exportPayload } from "#export-payload";
import type { ProjectFiles, Society } from "../project/schema.ts";
import type { ExportTeam } from "./spawnfile-model.ts";

/** One person of the organization: the Simfile actor id and the compiled organization's canonical member id. */
export interface ComposedMember { actor: string; member: string }

const SEGMENT = /^[a-z][a-z0-9-]{0,62}$/;
const MAX_DEPTH = 8;
const MAX_MEMBERS = 128;

const quote = (value: string): string => JSON.stringify(value);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The members a composed world binds. The canonical member id is the dotted path through nested teams
 * (the society itself, or the kept root group, is not part of it). Undefined when an id cannot be a Simfile
 * identifier, or the organization is too large for one composed world.
 */
export function composedMembers(
  people: readonly string[],
  teams: ReadonlyMap<string, ExportTeam>,
  rootGroupId: string | undefined,
): ComposedMember[] | undefined {
  if (people.length === 0 || people.length > MAX_MEMBERS) return undefined;
  const members: ComposedMember[] = [];
  for (const actor of people) {
    const path = [actor];
    let team = [...teams.values()].find((candidate) => candidate.people.includes(actor));
    while (team && team.id !== rootGroupId) {
      path.unshift(team.id);
      team = team.parentId === null ? undefined : teams.get(team.parentId);
    }
    if (path.length > MAX_DEPTH || !path.every((segment) => SEGMENT.test(segment))) return undefined;
    members.push({ actor, member: path.join(".") });
  }
  // Simfile's world binding refuses participants whose `<actor>_world_token` names are out of code unit order.
  return members.sort((left, right) => (`${left.actor}_world_token` < `${right.actor}_world_token` ? -1 : 1));
}

/** The live session's settings, when the project has a readable one. */
function liveSettings(files: ProjectFiles): { ticks?: unknown; world?: unknown } {
  const raw = files["live-session.json"];
  if (typeof raw !== "string") return {};
  try {
    const settings: unknown = JSON.parse(raw);
    return isRecord(settings) ? settings : {};
  } catch {
    return {};
  }
}

const SIMFILE_BLOCKS = ["dynamics", "actors", "world", "world_sidecar"];

/** Comment line that opens the appended blocks; everything after it is the composed world and nothing else. */
export const COMPOSED_WORLD_MARKER = "# noopolis composed world";

/**
 * The Simfile without the composed-world blocks this export appended. The browser engine and a folder reopened
 * for editing see the world as authored; only `simfile run --view` needs the blocks.
 */
export function stripComposedWorld(source: string): string {
  const at = source.indexOf("\n" + COMPOSED_WORLD_MARKER + "\n");
  return at < 0 ? source : source.slice(0, at).trimEnd() + "\n";
}

function simfileBlocks(worldId: string, members: readonly ComposedMember[]): string {
  const actors = members.map(({ actor }) =>
    `  ${actor}: { policy: agent, entity: ${quote("entity:" + actor)}, senses: [${quote("sense:world")}] }`);
  return [
    "",
    COMPOSED_WORLD_MARKER,
    "dynamics:",
    "  module: ./composed/world/provider.mjs",
    "  config:",
    `    participants: [${members.map(({ actor }) => quote(actor)).join(", ")}]`,
    "",
    "actors:",
    ...actors,
    "",
    "world:",
    `  id: ${quote(worldId)}`,
    "",
    "world_sidecar:",
    "  binding: ./composed/binding.mjs",
    "  composer: ./composed/world/composer.mjs",
    "",
  ].join("\n");
}

/**
 * Adds the composed world to a project whose root Simfile links its Spawnfile (`spawnfile:`). Returns the
 * files unchanged for a Simfile that already declares its own dynamics, world, actors or sidecar, for people
 * that cannot be named in one, and for a project whose root Simfile is itself the browser session's world
 * (the browser engine runs that file as written, so the composed blocks stay out of it).
 */
export function withComposedWorld(
  files: ProjectFiles,
  society: Society,
  members: readonly ComposedMember[] | undefined,
): ProjectFiles {
  const text = files.Simfile;
  const source = typeof text === "string" ? stripComposedWorld(text) : undefined;
  if (society.dynamics || source === undefined || !members?.length) return files;
  let simfile: unknown;
  try {
    simfile = parse(source);
  } catch {
    return files;
  }
  if (!isRecord(simfile) || typeof simfile.spawnfile !== "string") return files;
  if (SIMFILE_BLOCKS.some((block) => block in simfile)) return files;
  // The world is named by its own Simfile, so a copy of a society keeps the world id of the original.
  const worldId = [simfile.name, society.id].map((name) => String(name ?? "").toLowerCase()).find((name) => SEGMENT.test(name));
  if (worldId === undefined) return files;
  const live = liveSettings(files);
  if (live.world === "Simfile") return files;
  const added: ProjectFiles = {};
  for (const [name, text] of Object.entries(exportPayload()?.composed ?? {})) added[name] = text;
  const ticks = typeof live.ticks === "number" && Number.isSafeInteger(live.ticks) && live.ticks > 0 ? live.ticks : undefined;
  added["composed/run-meta.json"] = JSON.stringify({
    version: 1,
    worldId,
    participants: members,
    ...(ticks === undefined ? {} : { terminalTick: ticks }),
  }, null, 2) + "\n";
  return { ...files, Simfile: source.trimEnd() + "\n" + simfileBlocks(worldId, members), ...added };
}
