import { readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { readSource } from "../server/import.js";
import { inspectContained } from "../server/fsafe.js";
import { projectFiles } from "../src/spawnfile.js";
import { validateSociety } from "../src/model.js";

const repo = fileURLToPath(new URL("../", import.meta.url));

export async function loadOrganizations(base = repo) {
  const source = await inspectContained(base, "marketplace/organizations");
  const entries = await readdir(source.abs, { withFileTypes: true });
  const examples = [];
  for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    if (entry.name === ".DS_Store") continue;
    const slug = entry.name;
    try {
      if (!entry.isDirectory() || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))
        throw Error("Use one directory per organization with a lowercase, hyphenated name.");
      const folder = path.join(source.abs, slug);
      const { society, unmapped } = await readSource(folder);
      if (!society) throw Error("Expected an exported noopolis.json or a team Spawnfile.");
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
      throw Error("marketplace/organizations/" + slug + ": " + error.message, { cause: error });
    }
  }
  return examples;
}

export const organizationExamples = await loadOrganizations();

// GitHub supplies the source repository when it builds a pull request or release.
const repository = process.env.GITHUB_REPOSITORY;
export const marketplaceRepository =
  /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(repository || "") &&
  [undefined, "https://github.com"].includes(process.env.GITHUB_SERVER_URL)
    ? "https://github.com/" + repository
    : null;
