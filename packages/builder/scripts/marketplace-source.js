// @ts-check
import { readdir } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { readSource, inspectContained, readRegistryEntries, readRegistryProjects } from "@noopolis/model/folder";
import { liveSessionFiles } from "../src/simulation/live/index.ts";
import { projectFiles } from "../src/simulation/export/index.ts";
import { validateSociety } from "@noopolis/model";

// The registry's data, wherever @noopolis/registry is installed (packages/registry in a checkout).
export const registryDirectory = path.dirname(createRequire(import.meta.url).resolve("@noopolis/registry/package.json")) + path.sep;
export const organizationFolder = "organizations";

/** Every registry entry manifest and the authored project of each project.json entry. */
export async function loadRegistry(registry = registryDirectory) {
  const entries = await readRegistryEntries(registry);
  return { entries, projects: await readRegistryProjects(registry, entries) };
}

/** @typedef {{ slug: string, design: import("@noopolis/model").Society }} OrganizationExample */
/** Organizations whose registry folder holds a Spawnfile source/ folder, by slug. */
/** @returns {Promise<OrganizationExample[]>} */
export async function loadOrganizations(registry = registryDirectory) {
  const entries = await readdir(path.join(registry, organizationFolder), { withFileTypes: true }).catch(() => []);
  /** @type {OrganizationExample[]} */
  const examples = [];
  for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    const slug = entry.name, at = organizationFolder + "/" + slug;
    try {
      if (!entry.isDirectory() || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))
        throw Error("Use one directory per organization with a lowercase, hyphenated name.");
      const source = await inspectContained(registry, at + "/source");
      // An organization that carries a default world instead of a Spawnfile source.
      if (!source.exists && (await inspectContained(registry, at + "/entry.json")).exists) continue;
      const folder = source.abs;
      const { society, unmapped } = await readSource(folder, liveSessionFiles);
      if (!society) throw Error("Expected an exported noopolis.json or a team Spawnfile in source/.");
      const design = await inspectContained(folder, "noopolis.json");
      if (design.exists && society.projectType !== "organization")
        throw Error("Export an organization project.");
      const root = society.teams.find((t) => !t.parentId);
      if (!root) throw Error("An organization needs a root team.");
      if (unmapped.length) throw Error(unmapped.join(" "));
      society.projectType = "organization";
      society.rootGroupId = root.id;
      if (!design.exists) root.groupType = "Organization";
      validateSociety(society);
      projectFiles(society);
      examples.push({ slug, design: society });
    } catch (error) {
      throw Error("packages/registry/" + organizationFolder + "/" + entry.name + ": " + /** @type {Error} */ (error).message, { cause: error });
    }
  }
  return examples;
}

// GitHub supplies the source repository when it builds a pull request or release.
const repository = process.env.GITHUB_REPOSITORY;
export const marketplaceRepository =
  /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(repository || "") &&
  [undefined, "https://github.com"].includes(process.env.GITHUB_SERVER_URL)
    ? "https://github.com/" + repository
    : null;
