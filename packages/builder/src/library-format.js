import { FORMAT, portraitOf, traitsOf, validateSociety } from "./model.js";
import { assetKinds, isProfileAsset } from "./catalog.js";
import { mergeConnections } from "./access.js";

export const LIBRARY_FORMAT = "noopolis.library.v1";
export const AGENT_FORMAT = "noopolis.agent.v1";
export const ASSET_FORMAT = "noopolis.asset.v1";
export const kindCategory = {
  society: "societies", organization: "organizations", team: "teams", family: "families", agent: "agents",
  ...Object.fromEntries(Object.keys(assetKinds).map((kind) => [kind, kind])),
};
const slug = (value) => typeof value === "string" && /^[a-z0-9][a-z0-9-]{0,95}$/.test(value);
const named = (value) => typeof value === "string" && !!value.trim();

export function libraryUrl(input, base) {
  try {
    if (!named(input)) throw Error();
    const url = new URL(input.trim(), base);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw Error();
    url.hash = "";
    return url.href;
  } catch {
    throw Error("Enter an HTTP or HTTPS link to a JSON file.");
  }
}

export function agentDefinition(profile) {
  const agent = structuredClone(profile);
  agent.portrait = portraitOf(profile);
  agent.traits = traitsOf(profile);
  for (const key of ["teamIds", "toolContext", "mnemeId", "position", "overviewPosition"])
    delete agent[key];
  return { format: AGENT_FORMAT, agent };
}

export function readDefinition(kind, document) {
  if (kind === "agent" && document?.format === AGENT_FORMAT && document.agent) {
    const agent = { role: "", story: "", goal: "", instructions: "", tools: [], ...document.agent, teamIds: [] };
    delete agent.toolContext;
    const id = agent.id === "profile" ? "profile-1" : "profile";
    validateSociety({ id, name: "Profile", description: "", teams: [], people: [agent], relations: [] });
    return agentDefinition(agent);
  }
  if (Object.hasOwn(assetKinds, kind) && document?.format === ASSET_FORMAT) {
    const asset = document.asset;
    if (asset?.kind !== kind || !named(asset.name)) throw Error("The asset definition needs a matching kind and name.");
    const result = { kind, name: asset.name, description: String(asset.description || ""), notes: String(asset.notes || "") };
    if (isProfileAsset(asset)) {
      if (!named(asset.text)) throw Error("The profile needs a Markdown document.");
      result.text = asset.text;
    } else {
      const inputs = asset.connections || (kind === "server" && asset.server ? [asset.server] : null);
      if (!Array.isArray(inputs) || !inputs.length || (kind === "server" && inputs.length !== 1))
        throw Error("The definition needs its MCP connections.");
      result.connections = mergeConnections(inputs);
      if (kind === "server") result.server = result.connections[0];
    }
    return { format: ASSET_FORMAT, asset: result };
  }
  if (document?.format === FORMAT && document.society) {
    const design = validateSociety(document.society);
    const type = design.projectType || "society";
    const root = design.teams.find((team) => team.id === design.rootGroupId);
    if (kind === type || (kind === "family" && type === "team" && root?.groupType === "Household"))
      return { format: FORMAT, society: design };
  }
  throw Error("The definition does not match the listed kind (" + kind + ").");
}

export function readLibrary(doc, base) {
  if (doc?.format !== LIBRARY_FORMAT || !slug(doc.id) || !named(doc.name) || !Array.isArray(doc.entries))
    throw Error("Expected a noopolis.library.v1 JSON file with an id, name and entries.");
  const ids = new Set();
  const entries = doc.entries.map((entry) => {
    if (!slug(entry?.id) || !named(entry.name) || typeof entry.kind !== "string" || !Object.hasOwn(kindCategory, entry.kind))
      throw Error("Each library entry needs a unique id, a name and a supported kind.");
    if (ids.has(entry.id)) throw Error("Duplicate library entry: " + entry.id);
    ids.add(entry.id);
    if (Object.hasOwn(entry, "url") === Object.hasOwn(entry, "definition"))
      throw Error("Give " + entry.name + " either a definition or a JSON URL.");
    return {
      id: entry.id, name: entry.name.trim(), kind: entry.kind, description: String(entry.description || ""),
      ...(Object.hasOwn(entry, "url")
        ? { url: libraryUrl(entry.url, base) }
        : { definition: readDefinition(entry.kind, entry.definition) }),
    };
  });
  return { format: LIBRARY_FORMAT, id: doc.id, name: doc.name.trim(), entries };
}

export async function fetchLibraryJson(url, signal) {
  let response;
  try {
    response = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", cache: "no-cache", signal });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw Error("Could not read that link. Check the address and that its host allows browser access (CORS).");
  }
  if (!response.ok) throw Error("Could not read the JSON file (HTTP " + response.status + ").");
  let json;
  try { json = await response.json(); }
  catch (error) {
    if (error.name === "AbortError") throw error;
    throw Error("That link did not return a JSON file.");
  }
  return { json, url: response.url || url };
}
