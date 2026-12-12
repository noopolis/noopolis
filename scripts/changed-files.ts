import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const repo = fileURLToPath(new URL("../", import.meta.url));
export const bin = (name: string): string => path.join(repo, "node_modules/.bin", name);

// Compare with the nearest integration branch. A worktree forked from ui/finetune can
// already contain hundreds of changed tests relative to main. An explicit base wins.
export function changedFiles(base?: string, cwd = repo): string[] {
  const git = (...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const targets = base ? [git("rev-parse", "--verify", "--end-of-options", base + "^{commit}").trim()] :
    git("for-each-ref", "--format=%(refname)", "refs/heads/ui/finetune", "refs/heads/main", "refs/remotes/origin/main")
      .trim().split("\n").filter(Boolean);
  const from = targets.length ? git("merge-base", "HEAD", ...targets).trim() : "HEAD";
  // Include both sides of renames, deleted sources, staged and unstaged changes, and new files.
  const paths = git("diff", "--no-renames", "--name-only", "-z", from, "--") +
    git("ls-files", "-z", "--others", "--exclude-standard");
  return [...new Set(paths.split("\0").filter(Boolean))].sort();
}
