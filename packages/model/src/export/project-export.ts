// What a design exports, and what the browser runs. A simulation's people are mechanical bodies unless promoted to
// LLM agents (project/agent-body.ts). The browser seats every person in its organization: mechanical bodies make
// their scripted choices and talk in rooms through it, bound to the browser-only `mechanical` runtime. The exported
// project deploys only its LLM agents: the root Spawnfile holds them and the teams they belong to, and the root
// Simfile links it only when there is one. The browser's full organization travels under preview/organization/, so
// the preview replays the same run.
import { isLlmAgent, isSimulation } from "../project/agent-body.ts";
import type { Person, ProjectFiles, Society } from "../project/schema.ts";
import { stripComposedWorld } from "./composed-world.ts";
import { compileOrganization, type LiveSessionFiles } from "./spawnfile.ts";

/** The runtime binding that seats a mechanical body in the browser's organization. Never deployed. */
export const BROWSER_BODY_RUNTIME = "mechanical";

const ORGANIZATION = /^(Spawnfile|TEAM\.md|Moltnet|(teams|agents|infrastructure|harness)\/.*)$/u;
const PREVIEW = /^(live-session\.json|browser-agents\.json|preview\/.*)$/u;
const PREVIEW_ORGANIZATION = "preview/organization/";

const seatAll = (society: Society): Society => !isSimulation(society) ? society : {
  ...society,
  people: society.people.map((person): Person => isLlmAgent(society, person) ? person : { ...person, runtime: BROWSER_BODY_RUNTIME }),
};

/** The files the browser compiles its live session from: every person seated in one organization. */
export const compileBrowserSession = (society: Society, liveSession: LiveSessionFiles): ProjectFiles =>
  compileOrganization(seatAll(society), liveSession);

/** The design narrowed to its LLM agents, the teams that hold them and the ties between what is left. */
function deployableView(society: Society, agents: readonly Person[]): Society {
  const ids = new Set(agents.map((person) => person.id));
  const parent = new Map(society.teams.map((team) => [team.id, team.parentId]));
  const kept = new Set<string>();
  for (const person of agents)
    for (const id of person.teamIds)
      for (let team: string | null | undefined = id; team && !kept.has(team); team = parent.get(team)) kept.add(team);
  const known = (id: string): boolean => ids.has(id) || kept.has(id);
  const teams = society.teams.filter((team) => kept.has(team.id)).map((team) =>
    team.mode === "hierarchical" && team.leadId && !known(team.leadId) ? { ...team, mode: "swarm" as const, leadId: null } : team);
  return { ...society, people: [...agents], teams, relations: society.relations.filter((tie) => known(tie.from) && known(tie.to)) };
}

const relink = (simfile: string, to: string | null): string => to === null
  ? simfile.replace(/^spawnfile:.*\n/mu, "")
  : simfile.replace(/^spawnfile:.*$/mu, "spawnfile: " + to);

/** The preview bundle: the browser's session files, its full organization moved under preview/organization/. */
function previewBundle(browser: ProjectFiles): ProjectFiles {
  const settings = browser["live-session.json"];
  if (typeof settings !== "string") return {};
  const out: ProjectFiles = {};
  for (const [path, body] of Object.entries(browser)) {
    if (PREVIEW.test(path)) out[path] = body;
    else if (ORGANIZATION.test(path)) out[PREVIEW_ORGANIZATION + path] = body;
  }
  const live = JSON.parse(settings) as { world?: string };
  const world = live.world === "Simfile" ? browser.Simfile : browser["preview/Simfile"];
  if (typeof world !== "string") return out;
  out["preview/Simfile"] = relink(stripComposedWorld(world), "./organization/Spawnfile");
  if (live.world === "Simfile") out["live-session.json"] = JSON.stringify({ ...live, world: "preview/Simfile" }, null, 2) + "\n";
  return out;
}

/**
 * Compiles a design into its exported project: the deployable Spawnfile organization of its LLM agents, the
 * world, and the preview that replays the browser's run. A design with no mechanical bodies exports as compiled.
 */
export function compileProject(society: Society, liveSession: LiveSessionFiles): ProjectFiles {
  const browser = compileBrowserSession(society, liveSession);
  const agents = society.people.filter((person) => isLlmAgent(society, person));
  if (agents.length === society.people.length) return browser;
  const world = typeof browser.Simfile === "string" ? stripComposedWorld(browser.Simfile) : undefined;
  let deployable: ProjectFiles;
  if (agents.length) deployable = compileOrganization(deployableView(society, agents), undefined, world);
  else {
    deployable = Object.fromEntries(Object.entries(browser).filter(([path]) =>
      !ORGANIZATION.test(path) && !PREVIEW.test(path) && !path.startsWith("composed/")));
    if (world !== undefined) deployable.Simfile = relink(world, null);
    if (society.follows?.length && browser.Moltnet !== undefined) deployable.Moltnet = browser.Moltnet;
  }
  return { ...deployable, ...previewBundle(browser) };
}
