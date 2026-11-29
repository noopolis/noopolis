// Usage: node scripts/test.js [--browser] [extra node --test flags]
// Runs every package's tests in one node --test process. --browser enables the headless Chrome tests.
import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
const folders = ["scripts", "packages/builder/src", "packages/builder/scripts",
  "packages/noopolis/bin", "packages/noopolis/server", "packages/noopolis/scripts", "packages/noopolis/e2e"];

export const testFiles = () => folders.flatMap((folder) =>
  readdirSync(path.join(repo, folder), { recursive: true }).filter((name) => name.endsWith(".test.js")).map((name) => path.join(folder, name)));

const args = process.argv.slice(2);
const env = { ...process.env };
if (args.includes("--browser")) env.NOOPOLIS_PLAYWRIGHT ||= "playwright-core";
const child = spawn(process.execPath, ["--test", ...args.filter((a) => a !== "--browser"), ...testFiles()],
  { cwd: repo, env, stdio: "inherit" });
child.on("exit", (code, signal) => { process.exitCode = code ?? (signal ? 1 : 0); });
