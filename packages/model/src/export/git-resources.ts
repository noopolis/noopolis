// Git repository workspace resources and harness contracts: lowers attached repos into
// Spawnfile's shared.workspace.resources (kind: git), TEAM.md harness guidance, optional
// MCP repo-reader connections, and git-ready README/.gitignore export files.
import type { Connection, GitResource, Society } from "../project/schema.ts";

const ID_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;

export function slugifyRepoId(raw: string): string {
  const slug = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return ID_RE.test(slug) ? slug : "repo";
}

export function normalizeMountPath(mount: string, id: string): string {
  const clean = mount.trim().replace(/^\/+/, "");
  if (!clean) return "${workspace}/repos/" + id;
  if (clean.startsWith("${workspace}/")) return clean;
  return "${workspace}/" + clean;
}

export function normalizeGitResource(input: GitResource): GitResource {
  const id = slugifyRepoId(input.id || input.name || "repo");
  const url = input.url.trim();
  const branch = input.branch?.trim() || undefined;
  const mount = normalizeMountPath(input.mount || "", id);
  const mode = input.mode === "readonly" ? "readonly" : "mutable";
  // Spawnfile git resources always use per_agent working copies to prevent .git/index races.
  const sharing = "per_agent" as const;
  const harness = input.harness
    ? {
        ...(input.harness.setup?.trim() ? { setup: input.harness.setup.trim() } : {}),
        ...(input.harness.test?.trim() ? { test: input.harness.test.trim() } : {}),
        ...(input.harness.lint?.trim() ? { lint: input.harness.lint.trim() } : {}),
        ...(input.harness.conventions?.trim() ? { conventions: input.harness.conventions.trim() } : {}),
        ...(input.harness.mcpTool ? { mcpTool: true } : {}),
      }
    : undefined;
  return {
    id,
    name: input.name.trim() || id,
    url,
    ...(branch ? { branch } : {}),
    mount,
    mode,
    sharing,
    ...(harness && Object.keys(harness).length ? { harness } : {}),
  };
}

// Emits Spawnfile shared.workspace.resources YAML lines for git resources.
export function gitResourceYaml(resources: readonly GitResource[] | undefined): string[] {
  if (!resources?.length) return [];
  const lines = ["    resources:"];
  for (const raw of resources) {
    const r = normalizeGitResource(raw);
    if (!r.url) continue;
    lines.push(
      `      - id: ${JSON.stringify(r.id)}`,
      `        kind: git`,
      `        url: ${JSON.stringify(r.url)}`,
      ...(r.branch ? [`        branch: ${JSON.stringify(r.branch)}`] : []),
      `        mount: ${JSON.stringify(r.mount)}`,
      `        mode: ${r.mode}`,
      `        sharing: ${r.sharing}`,
    );
  }
  return lines.length > 1 ? lines : [];
}

// Generates a TEAM.md Repository harness section describing mounted repos and verification steps.
export function repoHarnessDoc(resources: readonly GitResource[] | undefined): string {
  if (!resources?.length) return "";
  const blocks: string[] = [];
  for (const raw of resources) {
    const r = normalizeGitResource(raw);
    if (!r.url) continue;
    const h = r.harness;
    const lines = [
      `### ${r.name} (\`${r.mount}\`)`,
      `- Repository: \`${r.url}\`${r.branch ? ` (branch \`${r.branch}\`)` : ""}`,
      `- Access: ${r.mode === "readonly" ? "read-only" : "writable"} · ${r.sharing === "per_agent" ? "one working copy per agent" : "shared across the team"}`,
    ];
    if (h?.mcpTool) {
      lines.push(`- Repo tool: use the \`repo-${r.id}\` MCP tool to read, search, and inspect files instead of raw git CLI.`);
    }
    if (h?.setup) lines.push(`- Setup: \`${h.setup}\``);
    if (h?.lint) lines.push(`- Lint / check: \`${h.lint}\``);
    if (h?.test) lines.push(`- Test: \`${h.test}\``);
    if (h?.conventions) lines.push(`- Conventions: ${h.conventions}`);
    blocks.push(lines.join("\n"));
  }
  return blocks.join("\n\n");
}

// Emits structured stdio MCP connections for attached repos that request tool-mediated access.
export function repoMcpConnections(resources: readonly GitResource[] | undefined): Connection[] {
  if (!resources?.length) return [];
  const out: Connection[] = [];
  for (const raw of resources) {
    const r = normalizeGitResource(raw);
    if (!r.url || !r.harness?.mcpTool) continue;
    const dir = r.mount.replace(/^\$\{workspace\}\//, "./");
    out.push({
      name: ("repo-" + r.id).slice(0, 64),
      transport: "stdio",
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-filesystem", dir],
      tools: r.mode === "readonly"
        ? ["read_file", "list_directory", "search_files", "directory_tree"]
        : ["read_file", "write_file", "edit_file", "list_directory", "search_files", "directory_tree"],
    });
  }
  return out;
}

export function allSocietyResources(society: Society): GitResource[] {
  return [
    ...(society.resources || []),
    ...society.teams.flatMap((team) => team.resources || []),
  ].map(normalizeGitResource);
}

// Git-ready .gitignore and README.md added when downloading or sending a project to GitHub.
export function projectGitScaffold(society: Society): Record<string, string> {
  const repos = allSocietyResources(society);
  const repoTable = repos.length
    ? [
        "",
        "## Attached repositories",
        "",
        ...repos.map((r) => `- **${r.name}** (\`${r.url}\`) mounted at \`${r.mount}\` (${r.mode}, ${r.sharing})`),
      ]
    : [];
  const readme = [
    `# ${society.name}`,
    "",
    society.description || "Exported from Noopolis as a Spawnfile and Simfile project.",
    ...repoTable,
    "",
    "## Verify locally",
    "",
    "```bash",
    "spawnfile validate ./Spawnfile",
    "spawnfile compile ./Spawnfile --out ./.compiled",
    "simfile validate ./Simfile --spawnfile-report ./.compiled/spawnfile-report.json",
    "```",
    "",
  ].join("\n");

  const gitignore = [
    ".spawn/",
    ".spawn-dev/",
    ".runtime/",
    ".sim/",
    ".compiled/",
    "node_modules/",
    ".DS_Store",
    "",
  ].join("\n");

  return { "README.md": readme, ".gitignore": gitignore };
}

export interface RepoHarnessPresetDefaults {
  name: string;
  branch?: string;
  mount: string;
  mode: "mutable" | "readonly";
  sharing: "team" | "per_agent";
  harness?: {
    setup?: string;
    test?: string;
    lint?: string;
    conventions?: string;
    mcpTool?: boolean;
  };
}

// Starter harness recipes shown in the builder UI so users can attach a working repo contract fast.
export const repoHarnessPresets: readonly { label: string; description: string; defaults: RepoHarnessPresetDefaults }[] = [
  {
    label: "App codebase harness",
    description: "Writable git repo with setup, lint, test commands, and branch-first PR conventions.",
    defaults: {
      name: "App repository",
      branch: "main",
      mount: "${workspace}/repos/app",
      mode: "mutable",
      sharing: "per_agent",
      harness: {
        setup: "pnpm install",
        lint: "pnpm lint",
        test: "pnpm test",
        conventions: "Work on a feature branch, run lint and tests before pushing, and open a pull request.",
        mcpTool: true,
      },
    },
  },
  {
    label: "Newsroom / knowledge archive",
    description: "Shared team repository where agents publish notes, drafts, and verified records.",
    defaults: {
      name: "Shared archive",
      branch: "main",
      mount: "${workspace}/repos/archive",
      mode: "mutable",
      sharing: "per_agent",
      harness: {
        test: "node scripts/check-entries.mjs",
        conventions: "Write one dated Markdown entry per report and cite sources before committing.",
        mcpTool: true,
      },
    },
  },
  {
    label: "Read-only reference repo",
    description: "Mounted read-only with an MCP reader tool so agents inspect docs and code safely.",
    defaults: {
      name: "Reference docs",
      branch: "main",
      mount: "${workspace}/repos/reference",
      mode: "readonly",
      sharing: "per_agent",
      harness: {
        conventions: "Read-only reference source; never attempt direct commits here.",
        mcpTool: true,
      },
    },
  },
];
