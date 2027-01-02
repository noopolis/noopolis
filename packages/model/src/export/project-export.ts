// What a design exports, and what the browser runs. A simulation's people are mechanical bodies unless promoted to
// LLM agents (project/agent-body.ts). The browser seats every person in its organization: mechanical bodies make
// their scripted choices and talk in rooms through it, bound to the browser-only `mechanical` runtime. The exported
// project deploys only its LLM agents: the root Spawnfile holds them and the teams they belong to, and its
// Simfiles link it only when there is one. The browser's full organization travels under preview/organization/,
// named by live-session.json's `organization`, so the preview replays the same run over the same world files.
import { isLlmAgent, isSimulation } from "../project/agent-body.ts";
import type { Person, ProjectFiles, Society } from "../project/schema.ts";
import { stripComposedWorld } from "./composed-world.ts";
import { occupiedView } from "./occupied-view.ts";
import { compileOrganization, type LiveSessionFiles } from "./spawnfile.ts";

/** The runtime binding that seats a mechanical body in the browser's organization. Never deployed. */
export const BROWSER_BODY_RUNTIME = "mechanical";

const ORGANIZATION = /^(Spawnfile|TEAM\.md|Moltnet|(teams|agents|infrastructure|harness)\/.*)$/u;
const PREVIEW = /^(live-session\.json|browser-agents\.json|preview\/.*)$/u;
const PREVIEW_ORGANIZATION = "preview/organization/";

/** The design as the browser seats it: every mechanical body bound to the browser runtime. */
export const seatAll = (society: Society): Society => !isSimulation(society) ? society : {
  ...society,
  people: society.people.map((person): Person => isLlmAgent(society, person) ? person : { ...person, runtime: BROWSER_BODY_RUNTIME }),
};

/** The files the browser compiles its live session from: every person seated in one organization. `innerMinds: false`
 *  leaves out the seats of a person's inner parts, as in saves from before inputs were kept. */
export const compileBrowserSession = (society: Society, liveSession: LiveSessionFiles, innerMinds = true): ProjectFiles =>
  compileOrganization(seatAll(society), society.dynamics ? (_seated, files) => liveSession(society, files) : liveSession, undefined, innerMinds);

const unlink = (simfile: string): string => simfile.replace(/^spawnfile:.*\n/mu, "");
const isWorld = (path: string): boolean => path === "Simfile" || path.endsWith("/Simfile");

/** The root Simfile as exported: a simulation with no LLM agent deploys no organization for it to link. */
export const exportedSimfile = (society: Society, simfile: string): string =>
  isSimulation(society) && society.people.length && !society.people.some((person) => isLlmAgent(society, person)) ? unlink(simfile) : simfile;

/**
 * The preview bundle: the browser's session files as compiled, its full organization moved under
 * preview/organization/, which live-session.json names as the organization the preview seats.
 */
function previewBundle(browser: ProjectFiles): ProjectFiles {
  const settings = browser["live-session.json"];
  if (typeof settings !== "string") return {};
  const out: ProjectFiles = {};
  for (const [path, body] of Object.entries(browser)) {
    if (PREVIEW.test(path)) out[path] = body;
    else if (ORGANIZATION.test(path)) out[PREVIEW_ORGANIZATION + path] = body;
  }
  const live = JSON.parse(settings) as Record<string, unknown>;
  out["live-session.json"] = JSON.stringify({ ...live, organization: PREVIEW_ORGANIZATION + "Spawnfile" }, null, 2) + "\n";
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
  if (agents.length) deployable = compileOrganization(occupiedView(society, agents), undefined, world);
  else {
    // No organization is deployed, so no world links one: nested worlds lose their link like the root one.
    deployable = Object.fromEntries(Object.entries(browser).filter(([path]) =>
      !ORGANIZATION.test(path) && !PREVIEW.test(path) && !path.startsWith("composed/"))
      .map(([path, body]) => [path, isWorld(path) && typeof body === "string" ? unlink(body) : body]));
    if (world !== undefined) deployable.Simfile = exportedSimfile(society, world);
    if (society.follows?.length && browser.Moltnet !== undefined) deployable.Moltnet = browser.Moltnet;
  }
  return { ...deployable, ...previewBundle(browser) };
}
