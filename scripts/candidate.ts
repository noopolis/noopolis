// One committed Builder snapshot per revision. Tests always read fresh source from the same commit.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { repo } from "./changed-files.ts";

/** Older browser suites resolve ../dist from the extracted source instead of
 * using NOOPOLIS_DIST. Both paths must open the exact same fingerprinted build. */
export function linkCandidateDist(src: string, dist: string) {
  symlinkSync(path.resolve(dist), path.join(src, "packages", "builder", "dist"), process.platform === "win32" ? "junction" : "dir");
}

export function browserFiles(files: string[]): string[] {
  if (!files.length || files.some(file => !/^packages\/builder\/(?:[\w-]+\/)*[\w.-]+-browser\.test\.ts$/.test(file))) {
    throw Error("Supply explicit packages/builder/...-browser.test.ts paths after the revision.");
  }
  return [...new Set(files)];
}

type Suite = { name: string; status: string; assertionResults: { status: string }[] };
export function passedCases(root: string, files: string[], suites: Suite[]): number {
  const expected = new Set(files);
  let count = 0;
  for (const suite of suites) {
    if (!expected.delete(path.relative(root, suite.name)) || suite.status !== "passed" ||
        !suite.assertionResults.length || suite.assertionResults.some(row => row.status !== "passed")) {
      throw Error("Unexpected, skipped, empty or failed browser suite: " + suite.name);
    }
    count += suite.assertionResults.length;
  }
  if (expected.size) throw Error("Missing browser checks: " + [...expected].join(", "));
  return count;
}

export function fingerprint(dir: string): string {
  const hash = createHash("sha256");
  for (const item of readdirSync(dir, { recursive: true, encoding: "utf8", withFileTypes: true })
    .sort((a, b) => path.join(a.parentPath, a.name).localeCompare(path.join(b.parentPath, b.name), "en"))) {
    if (item.isDirectory()) continue;
    if (!item.isFile()) throw Error("Unexpected build entry: " + item.name);
    const file = path.join(item.parentPath, item.name);
    hash.update(path.relative(dir, file)).update("\0").update(createHash("sha256").update(readFileSync(file)).digest());
  }
  return hash.digest("hex");
}

function main() {
  const [ref, ...names] = process.argv.slice(2);
  if (!ref) throw Error("Expected revision and explicit browser test files.");
  const files = browserFiles(names);
  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
  const sha = git("rev-parse", "--verify", "--end-of-options", ref + "^{commit}");
  const cache = path.join(git("rev-parse", "--path-format=absolute", "--git-common-dir"), "builder-candidates");
  const key = sha + "-" + process.version + "-" + process.platform + "-" + process.arch;
  const target = path.join(cache, key);
  const dist = path.join(target, "dist");
  const lock = path.join(cache, "active");
  const start = Date.now();
  mkdirSync(cache, { recursive: true });
  try { mkdirSync(lock); } catch (error) {
    throw Error("Cannot reserve Builder checks. Check the owner before retrying: " + lock, { cause: error });
  }
  try {
    writeFileSync(path.join(lock, "owner"), JSON.stringify({ sha, pid: process.pid, files }));
    const src = path.join(lock, "src");
    mkdirSync(src);
    const archive = path.join(lock, "source.tar");
    git("archive", "--output=" + archive, sha);
    execFileSync("tar", ["-xf", archive, "-C", src]);
    for (const file of files) if (!existsSync(path.join(src, file))) throw Error("Missing at " + sha + ": " + file);
    const env = { ...process.env };
    delete env.NOOPOLIS_DIST;
    delete env.NOOPOLIS_UPDATE_SNAPSHOTS;
    const run = (...args: string[]) => execFileSync("pnpm", args, { cwd: src, stdio: "inherit", env });
    console.log("Testing committed files only", sha);
    run("install", "--offline", "--frozen-lockfile");
    run("--filter", "@noopolis/model", "build");
    const prepared = Date.now();
    const reused = existsSync(target);
    if (!reused) {
      const stage = path.join(lock, "stage");
      const output = path.join(stage, "dist");
      mkdirSync(stage);
      run("--filter", "@noopolis/builder", "build", "--outDir", output);
      if (!existsSync(path.join(output, "index.html"))) throw Error("Missing Builder page");
      writeFileSync(path.join(stage, "sha256"), fingerprint(output));
      renameSync(stage, target);
    }
    const digest = readFileSync(path.join(target, "sha256"), "utf8");
    const check = () => {
      if (fingerprint(dist) !== digest) throw Error("Build changed. Discard this cache entry: " + target);
    };
    check();
    const ready = Date.now();
    const report = path.join(lock, "tests.json");
    env.NOOPOLIS_DIST = dist;
    linkCandidateDist(src, dist);
    run("test:browser", "--maxWorkers=1", "--reporter=default", "--reporter=json", "--outputFile.json=" + report, ...files);
    const results: { testResults: Suite[] } = JSON.parse(readFileSync(report, "utf8"));
    const passed = passedCases(src, files, results.testResults);
    check();
    const receipt = { sha, digest, dist, files, passed, reused, prepareMs: prepared - start,
      buildAndCheckMs: ready - prepared, testsAndCheckMs: Date.now() - ready, scope: "local browser checks only" };
    writeFileSync(path.join(target, start + ".json"), JSON.stringify(receipt, null, 2));
    console.log(receipt);
  } finally { rmSync(lock, { recursive: true, force: true }); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
