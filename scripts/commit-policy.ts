import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ALLOWED_COMMIT_TYPES = [
  "feat",
  "fix",
  "docs",
  "style",
  "refactor",
  "perf",
  "test",
  "build",
  "ci",
  "chore",
  "revert",
] as const;

export interface CommitIdentity {
  readonly name: string;
  readonly email: string;
}

export interface PrCommitInfo {
  readonly sha: string;
  readonly message: string;
  readonly author: CommitIdentity;
  readonly committer: CommitIdentity;
}

export interface PullRequestPolicyInput {
  readonly title: string;
  readonly body: string;
  readonly commits: readonly PrCommitInfo[];
}

const CONVENTIONAL_RE =
  /^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([A-Za-z0-9._/-]+\))?!?: \S/;

const COMMIT_OR_TITLE_TOOL_RE =
  /\b(?:claude|anthropic|codex|copilot|chatgpt|gemini|antigravity|t3[\s-]?code)\b/i;

const PR_BODY_HARNESS_RE =
  /\b(?:claude[\s-]+code|claude\.ai\/code|codex|copilot|chatgpt|antigravity|t3[\s-]?code)\b|noreply@anthropic\.com|claude@anthropic\.com|copilot@github\.com|cursoragent/i;

const COMMIT_CREDIT_RE =
  /\b(?:co-authored-by|signed-off-by|generated\s+(?:with|by))\b|\u{1F916}/iu;

const PR_BODY_CREDIT_RE =
  /\bco-authored-by\b|\u{1F916}|noreply@anthropic\.com|claude@anthropic\.com|copilot@github\.com/iu;

const AI_ATTRIBUTION_RE =
  /\b(?:generated|created|written|authored|assisted|powered|made|built|coded|drafted|implemented|reviewed)\s+(?:with|by)\s+[[*_`"]*(?:an?\s+)?(?:ai\b|llm\b|agent\b|bot\b|claude\b|anthropic\b|openai\b|codex\b|copilot\b|chatgpt\b|gpt-?\d|gemini\b|google\s+ai\b|antigravity\b|cursor\b|t3[\s-]?code\b)/i;

const AUTHOR_TOOL_RE =
  /\b(?:claude|anthropic|codex|copilot|chatgpt|openai|gemini|antigravity|t3[\s-]?code|cursor|cursoragent)\b|noreply@anthropic\.com|copilot@github\.com/i;

const CURSOR_PRODUCT_PATTERNS: readonly RegExp[] = [
  /\bcursor(?:agent|\.sh|\.com|\.ai|rules)\b/i,
  /\.cursor(?:rules|ignore)?\b/i,
  /\bcursor[\s-]+(?:ide|ai|editor|agent|composer|cli|rules|app|bot|tab|chat|pro|ultra)\b/i,
  /\b(?:generated|created|written|authored|assisted|powered|made|built|coded|implemented|fixed|refactored|edited|reviewed|drafted|suggested|co-authored)\s+(?:with|by|via|using|in)\s+[[*_`"]*cursor\b/i,
  /\b(?:with|by|via|using|from|in|on)\s+Cursor\b/,
  /\bCursor\b(?!\s+(?:position|pos|coords?|coordinates?|pointer|icon|shape|style|state|index|offset|range|selection|hover|focus|move|movement|tracking|snap|snapping|replay|timeline|scrub|playhead|handle|ring|crosshair|highlight|overlay|hit|ray|target|lock|visibility)\b)/,
];

export function mentionsCursorProduct(text: string): boolean {
  return CURSOR_PRODUCT_PATTERNS.some((pattern) => pattern.test(text));
}

function stripGitComments(raw: string): string[] {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  for (const line of lines) {
    if (/^# -+ >8 -+$/.test(line)) break;
    if (line.startsWith("#")) continue;
    out.push(line);
  }
  while (out.length > 0 && (out[out.length - 1] ?? "").trim() === "") out.pop();
  return out;
}

function trimTrailingEmptyLines(raw: string): string[] {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  while (lines.length > 0 && (lines[lines.length - 1] ?? "").trim() === "") lines.pop();
  return lines;
}

export function validateCommitMessage(
  raw: string,
  options: { readonly stripComments?: boolean } = {},
): string[] {
  const lines = options.stripComments ? stripGitComments(raw) : trimTrailingEmptyLines(raw);
  if (lines.length === 0) {
    return ["Commit message is empty."];
  }
  const errors: string[] = [];
  if (lines.length > 1) {
    errors.push("Commit message must be one line with no body or trailers.");
  }
  const subject = lines[0] ?? "";
  if (!CONVENTIONAL_RE.test(subject)) {
    errors.push(
      `Commit message must use Conventional Commits (type(scope)!: summary; allowed types: ${ALLOWED_COMMIT_TYPES.join(", ")}).`,
    );
  }
  const full = lines.join("\n");
  if (COMMIT_CREDIT_RE.test(full) || AI_ATTRIBUTION_RE.test(full)) {
    errors.push("Commit message must not contain co-authors, trailers, attribution, or robot emoji.");
  }
  if (COMMIT_OR_TITLE_TOOL_RE.test(full) || mentionsCursorProduct(full)) {
    errors.push("Commit message must not name tools, harnesses, or models.");
  }
  return errors;
}

export function validateCommitIdentity(
  identity: CommitIdentity,
  role: "author" | "committer",
): string[] {
  const combined = `${identity.name} <${identity.email}>`;
  if (AUTHOR_TOOL_RE.test(combined)) {
    return [`Commit ${role} must not be a tool or model: ${combined}`];
  }
  return [];
}

export function validatePrTitle(title: string): string[] {
  const lines = trimTrailingEmptyLines(title);
  if (lines.length === 0) {
    return ["PR title is empty."];
  }
  const errors: string[] = [];
  if (lines.length > 1) {
    errors.push("PR title must be one line.");
  }
  const subject = lines[0] ?? "";
  if (!CONVENTIONAL_RE.test(subject)) {
    errors.push(
      `PR title must use Conventional Commits (type(scope)!: summary; allowed types: ${ALLOWED_COMMIT_TYPES.join(", ")}).`,
    );
  }
  if (COMMIT_CREDIT_RE.test(title) || AI_ATTRIBUTION_RE.test(title)) {
    errors.push("PR title must not contain co-authors, trailers, attribution, or robot emoji.");
  }
  if (COMMIT_OR_TITLE_TOOL_RE.test(title) || mentionsCursorProduct(title)) {
    errors.push("PR title must not name tools, harnesses, or models.");
  }
  return errors;
}

export function validatePrBody(body: string): string[] {
  const errors: string[] = [];
  if (PR_BODY_CREDIT_RE.test(body) || AI_ATTRIBUTION_RE.test(body)) {
    errors.push("PR text must not contain attribution, co-authors, or robot emoji.");
  }
  if (PR_BODY_HARNESS_RE.test(body) || mentionsCursorProduct(body)) {
    errors.push("PR text must not name coding harnesses.");
  }
  return errors;
}

export function validatePullRequest(input: PullRequestPolicyInput): string[] {
  const errors: string[] = [
    ...validatePrTitle(input.title),
    ...validatePrBody(input.body),
  ];
  if (input.commits.length === 0) {
    errors.push("PR has no commits to check.");
    return errors;
  }
  for (const commit of input.commits) {
    const shortSha = commit.sha.slice(0, 9);
    const commitErrors = [
      ...validateCommitMessage(commit.message, { stripComments: false }),
      ...validateCommitIdentity(commit.author, "author"),
      ...validateCommitIdentity(commit.committer, "committer"),
    ];
    for (const err of commitErrors) {
      errors.push(`Commit ${shortSha}: ${err}`);
    }
  }
  return errors;
}

function readGitIdent(which: "GIT_AUTHOR_IDENT" | "GIT_COMMITTER_IDENT"): CommitIdentity {
  try {
    const raw = execFileSync("git", ["var", which], { encoding: "utf8" }).trim();
    const match = /^(.*) <([^>]*)>/.exec(raw);
    if (match) return { name: match[1] ?? "", email: match[2] ?? "" };
  } catch {
    // Fallback to empty values when git var is unavailable.
  }
  return { name: "", email: "" };
}

interface GithubCommitApiEntry {
  readonly sha?: string;
  readonly commit?: {
    readonly message?: string;
    readonly author?: { readonly name?: string; readonly email?: string };
    readonly committer?: { readonly name?: string; readonly email?: string };
  };
}

interface GithubCompareResponse {
  readonly commits?: readonly GithubCommitApiEntry[];
}

function toPrCommitInfo(entry: GithubCommitApiEntry): PrCommitInfo {
  return {
    sha: entry.sha ?? "",
    message: entry.commit?.message ?? "",
    author: {
      name: entry.commit?.author?.name ?? "",
      email: entry.commit?.author?.email ?? "",
    },
    committer: {
      name: entry.commit?.committer?.name ?? "",
      email: entry.commit?.committer?.email ?? "",
    },
  };
}

function parseNextLink(header: string | null): string | null {
  if (!header) return null;
  for (const part of header.split(",")) {
    const match = /<([^>]+)>;\s*rel="next"/.exec(part);
    if (match?.[1]) return match[1];
  }
  return null;
}

function apiHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    accept: "application/vnd.github+json",
    "user-agent": "noopolis-commit-policy",
    "x-github-api-version": "2022-11-28",
  };
  if (token) headers.authorization = `Bearer ${token}`;
  return headers;
}

async function fetchPaginatedCommits(startUrl: string, token?: string): Promise<PrCommitInfo[] | null> {
  const commits: PrCommitInfo[] = [];
  let nextUrl: string | null = startUrl;
  while (nextUrl) {
    const res = await fetch(nextUrl, { headers: apiHeaders(token), signal: AbortSignal.timeout(20_000) });
    if (res.status === 403 && token) return null;
    if (!res.ok) {
      throw new Error(`GitHub commits API returned HTTP ${res.status} for ${nextUrl}`);
    }
    const page = (await res.json()) as GithubCommitApiEntry[];
    for (const entry of page) commits.push(toPrCommitInfo(entry));
    nextUrl = parseNextLink(res.headers.get("link"));
  }
  return commits;
}

export async function fetchPullRequestCommits(opts: {
  readonly commitsUrl: string;
  readonly compareUrl?: string;
  readonly token?: string;
}): Promise<PrCommitInfo[]> {
  const url = opts.commitsUrl.includes("?")
    ? `${opts.commitsUrl}&per_page=100`
    : `${opts.commitsUrl}?per_page=100`;
  if (opts.token) {
    const withToken = await fetchPaginatedCommits(url, opts.token);
    if (withToken) return withToken;
  }
  if (opts.compareUrl && opts.token) {
    const res = await fetch(opts.compareUrl, {
      headers: apiHeaders(opts.token),
      signal: AbortSignal.timeout(20_000),
    });
    if (res.ok) {
      const data = (await res.json()) as GithubCompareResponse;
      if (Array.isArray(data.commits)) {
        return data.commits.map(toPrCommitInfo);
      }
    }
  }
  const anonymous = await fetchPaginatedCommits(url);
  if (!anonymous) {
    throw new Error(`Failed to fetch PR commits from ${url}`);
  }
  return anonymous;
}

interface GithubPullRequestEvent {
  readonly repository?: { readonly full_name?: string };
  readonly pull_request?: {
    readonly number?: number;
    readonly title?: string;
    readonly body?: string | null;
    readonly commits_url?: string;
    readonly base?: { readonly sha?: string };
    readonly head?: { readonly sha?: string };
  };
}

export async function runPrGate(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  if (env.GITHUB_EVENT_NAME !== "pull_request") {
    console.log(`Skipping PR commit policy for event ${env.GITHUB_EVENT_NAME ?? "local"}.`);
    return;
  }
  const eventPath = env.GITHUB_EVENT_PATH;
  if (!eventPath) {
    throw new Error("GITHUB_EVENT_PATH is required for --pr-gate");
  }
  const payload = JSON.parse(readFileSync(eventPath, "utf8")) as GithubPullRequestEvent;
  const pr = payload.pull_request;
  if (!pr) {
    throw new Error("Missing pull_request payload in GITHUB_EVENT_PATH");
  }
  const apiBase = (env.GITHUB_API_URL || "https://api.github.com").replace(/\/+$/, "");
  const repoFullName = payload.repository?.full_name ?? "";
  const commitsUrl = pr.commits_url || `${apiBase}/repos/${repoFullName}/pulls/${pr.number ?? 0}/commits`;
  const compareUrl = repoFullName && pr.base?.sha && pr.head?.sha
    ? `${apiBase}/repos/${repoFullName}/compare/${pr.base.sha}...${pr.head.sha}`
    : undefined;
  const commits = await fetchPullRequestCommits({
    commitsUrl,
    ...(compareUrl ? { compareUrl } : {}),
    ...(env.GITHUB_TOKEN ? { token: env.GITHUB_TOKEN } : {}),
  });
  const errors = validatePullRequest({
    title: pr.title ?? "",
    body: pr.body ?? "",
    commits,
  });
  if (errors.length > 0) {
    throw new Error(`PR commit policy failed:\n${errors.map((e) => `  - ${e}`).join("\n")}`);
  }
  console.log(`PR commit policy passed (${commits.length} commit(s), title, body).`);
}

function runCommitMsgHook(messagePath: string, env: NodeJS.ProcessEnv = process.env): void {
  const raw = readFileSync(messagePath, "utf8");
  const authorFallback = readGitIdent("GIT_AUTHOR_IDENT");
  const committerFallback = readGitIdent("GIT_COMMITTER_IDENT");
  const author: CommitIdentity = {
    name: env.GIT_AUTHOR_NAME || authorFallback.name,
    email: env.GIT_AUTHOR_EMAIL || authorFallback.email,
  };
  const committer: CommitIdentity = {
    name: env.GIT_COMMITTER_NAME || committerFallback.name,
    email: env.GIT_COMMITTER_EMAIL || committerFallback.email,
  };
  const errors = [
    ...validateCommitMessage(raw, { stripComments: true }),
    ...validateCommitIdentity(author, "author"),
    ...validateCommitIdentity(committer, "committer"),
  ];
  if (errors.length > 0) {
    console.error("Commit rejected:");
    for (const err of errors) console.error(`  - ${err}`);
    process.exitCode = 1;
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args[0] === "--commit-msg" && args[1]) {
    runCommitMsgHook(args[1]);
    return;
  }
  if (args[0] === "--pr-gate") {
    await runPrGate();
    return;
  }
  throw new Error("Usage: commit-policy.ts --commit-msg <file> | --pr-gate");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
}
