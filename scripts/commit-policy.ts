import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type TextKind = "commit" | "title" | "body";
export interface CommitIdentity { readonly name: string; readonly email: string }

const MAX_SUBJECT_LENGTH = 120;
const CONVENTIONAL_RE = /^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([A-Za-z0-9._/-]+\))?!?: \S/;
const CREDIT_RE =
  /\b(?:co-authored-by|signed-off-by|generated\s+(?:with|by)|made\s+with|powered\s+by|assisted\s+by|written\s+by)\b|\u{1F916}/iu;
const BANNED_NAME_RE =
  /\b(?:claude|anthropic|openai|chatgpt|codex|copilot|gemini|antigravity|sonnet|haiku|grok|t3|t3code)\b|\b(?:gpt|opus)[\s-]?\d/i;
const CURSOR_CASE_RE = /\bCursor\b/;
const CURSOR_PREP_RE = /\b(?:with|using|by|via)\s+cursor\b/i;
const AUTHOR_CURSOR_RE = /\bcursor\b|cursoragent/i;

function stripGitComments(raw: string): string {
  const out: string[] = [];
  for (const line of raw.replace(/\r\n/g, "\n").split("\n")) {
    if (/^# -+ >8 -+$/.test(line)) break;
    if (!line.startsWith("#")) out.push(line);
  }
  return out.join("\n");
}

function splitLines(raw: string): string[] {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  while (lines.length > 0 && (lines[lines.length - 1] ?? "") === "") lines.pop();
  return lines;
}

export function checkText(raw: string, kind: TextKind): string[] {
  const text = raw.replace(/\r\n/g, "\n");
  const errors: string[] = [];
  if (kind === "commit" || kind === "title") {
    const lines = splitLines(text);
    const subject = lines[0] ?? "";
    if (lines.length === 0 || subject.trim() === "") return [`${kind} is empty.`];
    if (lines.length > 1) errors.push(`${kind} must be one line.`);
    if (/[ \t]+$/.test(subject)) errors.push(`${kind} must not have trailing spaces.`);
    if (subject.length > MAX_SUBJECT_LENGTH) errors.push(`${kind} exceeds ${MAX_SUBJECT_LENGTH} characters.`);
    if (!CONVENTIONAL_RE.test(subject)) errors.push(`${kind} must follow Conventional Commits.`);
  }
  if (CREDIT_RE.test(text)) errors.push(`${kind} must not contain credit phrases or robot emoji.`);
  if (BANNED_NAME_RE.test(text)) errors.push(`${kind} must not name banned models or tools.`);
  if (CURSOR_CASE_RE.test(text) || CURSOR_PREP_RE.test(text)) {
    errors.push(`${kind} must not reference Cursor as a product.`);
  }
  return errors;
}

export function checkIdentity(id: CommitIdentity, role: "author" | "committer"): string[] {
  const text = `${id.name} <${id.email}>`;
  return BANNED_NAME_RE.test(text) || AUTHOR_CURSOR_RE.test(text)
    ? [`Commit ${role} must not be a tool or model: ${text}`]
    : [];
}

function gitIdent(which: "GIT_AUTHOR_IDENT" | "GIT_COMMITTER_IDENT"): CommitIdentity {
  try {
    const m = /^(.*) <([^>]*)>/.exec(execFileSync("git", ["var", which], { encoding: "utf8" }).trim());
    if (m) return { name: m[1] ?? "", email: m[2] ?? "" };
  } catch { /* ignore */ }
  return { name: "", email: "" };
}

export function readGitCommits(range: string, cwd?: string, extraArgs: readonly string[] = []): Array<{
  sha: string; message: string; author: CommitIdentity; committer: CommitIdentity;
}> {
  const raw = execFileSync(
    "git",
    ["log", ...extraArgs, "--format=%H%x1f%an%x1f%ae%x1f%cn%x1f%ce%x1f%B%x1e", range],
    { cwd, encoding: "utf8", maxBuffer: 50 * 1024 * 1024 },
  );
  const commits = [];
  for (const rec of raw.split("\x1e")) {
    const trimmed = rec.replace(/^\n+/, "");
    if (!trimmed) continue;
    const [sha = "", an = "", ae = "", cn = "", ce = "", message = ""] = trimmed.split("\x1f");
    if (sha) commits.push({ sha, message, author: { name: an, email: ae }, committer: { name: cn, email: ce } });
  }
  return commits;
}

export function runPrGate(env: NodeJS.ProcessEnv = process.env, cwd?: string): void {
  const event = env.GITHUB_EVENT_NAME;
  if (event !== "pull_request" && event !== "merge_group") return;
  const eventPath = env.GITHUB_EVENT_PATH;
  if (!eventPath) throw new Error("GITHUB_EVENT_PATH is required.");
  const payload = JSON.parse(readFileSync(eventPath, "utf8")) as {
    pull_request?: { title?: string; body?: string | null; base?: { sha?: string }; head?: { sha?: string } };
    merge_group?: { base_sha?: string; head_sha?: string };
  };
  let commits: ReturnType<typeof readGitCommits>;
  const errors: string[] = [];
  if (event === "merge_group") {
    const mg = payload.merge_group;
    if (!mg?.base_sha || !mg.head_sha) throw new Error("Missing merge_group base_sha/head_sha.");
    commits = readGitCommits(`${mg.base_sha}..${mg.head_sha}`, cwd, ["--no-merges"]);
    if (commits.length === 0) errors.push("Merge group has no commits in range.");
  } else {
    const pr = payload.pull_request;
    if (!pr?.base?.sha || !pr.head?.sha) throw new Error("Missing pull_request base/head SHA.");
    commits = readGitCommits(`${pr.base.sha}..${pr.head.sha}`, cwd);
    errors.push(...checkText(pr.title ?? "", "title"), ...checkText(pr.body ?? "", "body"));
    if (commits.length === 0) errors.push("PR has no commits in range.");
  }
  for (const c of commits) {
    for (const e of [
      ...checkText(c.message, "commit"),
      ...checkIdentity(c.author, "author"),
      ...checkIdentity(c.committer, "committer"),
    ]) errors.push(`${c.sha.slice(0, 9)}: ${e}`);
  }
  if (errors.length > 0) throw new Error(`PR policy failed:\n${errors.map(e => `  - ${e}`).join("\n")}`);
  console.log(event === "merge_group"
    ? `Merge group commit policy passed (${commits.length} commit(s)).`
    : `PR policy passed (${commits.length} commit(s), title, body).`);
}

function runCommitMsg(file: string, env: NodeJS.ProcessEnv = process.env): void {
  const authorDef = gitIdent("GIT_AUTHOR_IDENT");
  const committerDef = gitIdent("GIT_COMMITTER_IDENT");
  const errors = [
    ...checkText(stripGitComments(readFileSync(file, "utf8")), "commit"),
    ...checkIdentity({ name: env.GIT_AUTHOR_NAME || authorDef.name, email: env.GIT_AUTHOR_EMAIL || authorDef.email }, "author"),
    ...checkIdentity({ name: env.GIT_COMMITTER_NAME || committerDef.name, email: env.GIT_COMMITTER_EMAIL || committerDef.email }, "committer"),
  ];
  if (errors.length > 0) {
    console.error(`Commit rejected:\n${errors.map(e => `  - ${e}`).join("\n")}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [flag, arg] = process.argv.slice(2);
  if (flag === "--commit-msg" && arg) runCommitMsg(arg);
  else if (flag === "--pr-gate") runPrGate();
  else { console.error("Usage: commit-policy.ts --commit-msg <file> | --pr-gate"); process.exitCode = 2; }
}
