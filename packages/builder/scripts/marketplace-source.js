// @ts-check
import { readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { readSource, inspectContained } from "../src/folder/index.js";
import { projectFiles } from "../src/export/index.js";
import { validateSociety } from "../src/core/index.js";

// Each organization is a registry package named org-<slug>. Its editable source is in source/.
export const registryDirectory = fileURLToPath(new URL("../../registry/", import.meta.url));
export const organizationPrefix = "org-";

/** @typedef {{ slug: string, design: { projectType: string, rootGroupId: string, name: string, description?: string,
 *   teams: { id: string, parentId?: string | null, groupType?: string }[], people: { id: string, name: string, role: string }[] } }} OrganizationExample */
/** @returns {Promise<OrganizationExample[]>} */
export async function loadOrganizations(registry = registryDirectory) {
  const entries = await readdir(registry, { withFileTypes: true });
  /** @type {OrganizationExample[]} */
  const examples = [];
  for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    if (!entry.name.startsWith(organizationPrefix)) continue;
    const slug = entry.name.slice(organizationPrefix.length);
    try {
      if (!entry.isDirectory() || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))
        throw Error("Use one directory per organization with a lowercase, hyphenated name.");
      const folder = (await inspectContained(registry, entry.name + "/source")).abs;
      const { society, unmapped } = await readSource(folder);
      if (!society) throw Error("Expected an exported noopolis.json or a team Spawnfile in source/.");
      const design = await inspectContained(folder, "noopolis.json");
      if (design.exists && society.projectType !== "organization")
        throw Error("Export an organization project.");
      const root = society.teams.find((/** @type {{ id: string, parentId?: string, groupType?: string }} */ t) => !t.parentId);
      if (!root) throw Error("An organization needs a root team.");
      if (unmapped.length) throw Error(unmapped.join(" "));
      society.projectType = "organization";
      society.rootGroupId = root.id;
      if (!design.exists) root.groupType = "Organization";
      validateSociety(society);
      projectFiles(society);
      examples.push({ slug, design: society });
    } catch (error) {
      throw Error("packages/registry/" + entry.name + ": " + /** @type {Error} */ (error).message, { cause: error });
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
