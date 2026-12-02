// Pure client-side static-site GitHub exporter: creates a repository under the user's GitHub
// account and commits the full Spawnfile + Simfile + git scaffold tree via GitHub's REST & Git Data APIs.
// Tokens are used only in memory for the single request and are never persisted.
import type { ProjectFiles } from "@noopolis/model";

export interface GitHubExportOptions {
  token: string;
  repoName: string;
  description?: string | undefined;
  isPrivate: boolean;
  files: Readonly<ProjectFiles>;
  fetchFn?: typeof fetch | undefined;
}

export interface GitHubExportResult {
  url: string;
  fullName: string;
  branch: string;
  filesCount: number;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i] ?? 0);
  return btoa(binary);
}

async function ghRequest<T>(
  fetchFn: typeof fetch,
  token: string,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetchFn("https://api.github.com" + path, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: "Bearer " + token,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  const data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  if (!res.ok) {
    const msg = typeof data.message === "string" ? data.message : `GitHub API error (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export async function sendProjectToGitHub(options: GitHubExportOptions): Promise<GitHubExportResult> {
  const token = options.token.trim();
  const repoName = options.repoName.trim();
  if (!token) throw new Error("Enter a GitHub personal access token.");
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(repoName)) {
    throw new Error("Repository name may contain letters, numbers, dots, underscores and hyphens.");
  }
  const fetchFn = options.fetchFn ?? globalThis.fetch;

  const repo = await ghRequest<{ full_name: string; html_url: string; default_branch: string }>(
    fetchFn,
    token,
    "/user/repos",
    {
      method: "POST",
      body: JSON.stringify({
        name: repoName,
        description: options.description || "Exported from Noopolis",
        private: options.isPrivate,
        auto_init: true,
      }),
    },
  );
  const branch = repo.default_branch || "main";
  const ref = await ghRequest<{ object: { sha: string } }>(
    fetchFn,
    token,
    `/repos/${repo.full_name}/git/ref/heads/${encodeURIComponent(branch)}`,
  );
  const baseCommitSha = ref.object.sha;
  const baseCommit = await ghRequest<{ tree: { sha: string } }>(
    fetchFn,
    token,
    `/repos/${repo.full_name}/git/commits/${baseCommitSha}`,
  );

  const entries = Object.entries(options.files);
  const treeItems: { path: string; mode: "100644"; type: "blob"; sha: string }[] = [];
  for (const [filePath, content] of entries) {
    const isBinary = content instanceof Uint8Array;
    const blob = await ghRequest<{ sha: string }>(fetchFn, token, `/repos/${repo.full_name}/git/blobs`, {
      method: "POST",
      body: JSON.stringify({
        content: isBinary ? toBase64(content) : content,
        encoding: isBinary ? "base64" : "utf-8",
      }),
    });
    treeItems.push({ path: filePath, mode: "100644", type: "blob", sha: blob.sha });
  }

  const tree = await ghRequest<{ sha: string }>(fetchFn, token, `/repos/${repo.full_name}/git/trees`, {
    method: "POST",
    body: JSON.stringify({ base_tree: baseCommit.tree.sha, tree: treeItems }),
  });

  const commit = await ghRequest<{ sha: string }>(fetchFn, token, `/repos/${repo.full_name}/git/commits`, {
    method: "POST",
    body: JSON.stringify({
      message: "feat: initial Noopolis Spawnfile and Simfile export",
      tree: tree.sha,
      parents: [baseCommitSha],
    }),
  });

  await ghRequest(fetchFn, token, `/repos/${repo.full_name}/git/refs/heads/${encodeURIComponent(branch)}`, {
    method: "PATCH",
    body: JSON.stringify({ sha: commit.sha }),
  });

  return { url: repo.html_url, fullName: repo.full_name, branch, filesCount: entries.length };
}
