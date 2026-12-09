import assert from "node:assert/strict";
import { test } from "vitest";
import { compileProject } from "./project-export.ts";
import { gitResourceYaml, projectGitScaffold, repoHarnessDoc, repoMcpConnections } from "./git-resources.ts";
import type { GitResource, Society } from "../project/schema.ts";

const sampleRepo: GitResource = {
  id: "newsroom-archive",
  name: "Newsroom archive",
  url: "https://github.com/noopolis/newsroom-archive.git",
  branch: "main",
  mount: "${workspace}/repos/archive",
  mode: "mutable",
  sharing: "team",
  harness: {
    setup: "pnpm install",
    lint: "pnpm lint",
    test: "pnpm test",
    conventions: "Commit one report per branch.",
    mcpTool: true,
  },
};

test("gitResourceYaml emits valid Spawnfile shared.workspace.resources entries", () => {
  const yaml = gitResourceYaml([sampleRepo]).join("\n");
  assert.match(yaml, /resources:/);
  assert.match(yaml, /id: "newsroom-archive"/);
  assert.match(yaml, /kind: git/);
  assert.match(yaml, /url: "https:\/\/github\.com\/noopolis\/newsroom-archive\.git"/);
  assert.match(yaml, /branch: "main"/);
  assert.match(yaml, /mount: "\$\{workspace\}\/repos\/archive"/);
  assert.match(yaml, /mode: mutable/);
  assert.match(yaml, /sharing: per_agent/);
});

test("compileProject lowers attached git resources into Spawnfile, TEAM.md harness and agent MCP tools", () => {
  const society: Society = {
    id: "press-org",
    name: "Press Org",
    description: "Newsroom with a git archive.",
    resources: [sampleRepo],
    teams: [
      {
        id: "desk",
        name: "Desk",
        parentId: null,
        color: "blue",
        description: "Editorial desk",
        mode: "swarm",
        leadId: null,
        groupType: "Team",
        dynamics: "",
        members: [],
      },
    ],
    people: [
      {
        id: "kit",
        mind: { body: "llm" },
        runtime: "openclaw",
        name: "Kit",
        role: "Reporter",
        story: "",
        goal: "",
        instructions: "Write reports.",
        teamIds: ["desk"],
        tools: [],
      },
    ],
    relations: [],
  };
  const files = compileProject(society, () => ({}));
  assert.match(String(files.Spawnfile), /kind: git/);
  assert.match(String(files["TEAM.md"]), /## Repository harness/);
  assert.match(String(files["TEAM.md"]), /pnpm test/);
  assert.match(String(files["TEAM.md"]), /repo-newsroom-archive/);
  assert.match(String(files["agents/kit/Spawnfile"]), /repo-newsroom-archive/);
  assert.equal(repoMcpConnections([sampleRepo])[0]?.name, "repo-newsroom-archive");
  assert.match(repoHarnessDoc([sampleRepo]), /Newsroom archive/);
  const scaffold = projectGitScaffold(society);
  assert.match(scaffold["README.md"] ?? "", /Newsroom archive/);
  assert.match(scaffold[".gitignore"] ?? "", /\.spawn\//);
});
