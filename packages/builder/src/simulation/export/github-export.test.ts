import assert from "node:assert/strict";
import { test } from "vitest";
import { sendProjectToGitHub } from "./github-export.ts";

test("sendProjectToGitHub creates a repo, uploads text and binary blobs, commits and updates the branch", async () => {
  const calls: string[] = [];
  const mockFetch = (async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    const method = init?.method || "GET";
    calls.push(`${method} ${url.replace("https://api.github.com", "")}`);
    const ok = (body: unknown): Response => new Response(JSON.stringify(body), { status: 200 });
    if (method === "POST" && url.endsWith("/user/repos")) {
      return ok({ full_name: "octo/press-shift", html_url: "https://github.com/octo/press-shift", default_branch: "main" });
    }
    if (method === "GET" && url.includes("/git/ref/heads/main")) return ok({ object: { sha: "base-sha" } });
    if (method === "GET" && url.includes("/git/commits/base-sha")) return ok({ tree: { sha: "base-tree" } });
    if (method === "POST" && url.endsWith("/git/blobs")) return ok({ sha: "blob-" + calls.length });
    if (method === "POST" && url.endsWith("/git/trees")) return ok({ sha: "new-tree" });
    if (method === "POST" && url.endsWith("/git/commits")) return ok({ sha: "new-commit" });
    if (method === "PATCH" && url.includes("/git/refs/heads/main")) return ok({ ref: "refs/heads/main" });
    return new Response(JSON.stringify({ message: "unexpected " + url }), { status: 404 });
  }) as typeof fetch;

  const result = await sendProjectToGitHub({
    token: "github_pat_test",
    repoName: "press-shift",
    description: "Newsroom society",
    isPrivate: true,
    files: { Spawnfile: "kind: team\n", "filter.tar": new Uint8Array([1, 2, 3]) },
    fetchFn: mockFetch,
  });

  assert.equal(result.url, "https://github.com/octo/press-shift");
  assert.equal(result.filesCount, 2);
  assert.deepEqual(calls, [
    "POST /user/repos",
    "GET /repos/octo/press-shift/git/ref/heads/main",
    "GET /repos/octo/press-shift/git/commits/base-sha",
    "POST /repos/octo/press-shift/git/blobs",
    "POST /repos/octo/press-shift/git/blobs",
    "POST /repos/octo/press-shift/git/trees",
    "POST /repos/octo/press-shift/git/commits",
    "PATCH /repos/octo/press-shift/git/refs/heads/main",
  ]);
});
