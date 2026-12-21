#!/usr/bin/env node
// Checks that this installed skill still matches the checkout it was pinned to, then prints the two commands the skill
// runs. Run it by the path the skill was installed at: the receipt beside that folder names the checkout and commit.
// Node built-ins only. On drift it stops and prints the uninstall and install commands.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const skillDir = path.resolve(path.dirname(process.argv[1] ?? "."), "..");
const parent = path.dirname(skillDir);
const receiptFile = path.join(parent, ".noopolis-simulation.install.json");

/** @param {string} message */
function stop(message) {
  process.stderr.write(`noopolis-simulation preflight: ${message}\n`);
  process.exit(1);
}

/** @param {string} dir @param {string} [prefix] @returns {string[]} */
function files(dir, prefix = "") {
  return readdirSync(path.join(dir, prefix)).sort().flatMap((name) => {
    const rel = prefix ? `${prefix}/${name}` : name;
    return statSync(path.join(dir, rel)).isDirectory() ? files(dir, rel) : [rel];
  });
}

if (!existsSync(receiptFile)) stop(`No install receipt at ${receiptFile}. Install the skill with node install.mjs from a Noopolis checkout.`);
/** @type {{ checkout: string, commit: string, mode: string, files: Record<string, string> }} */
const receipt = JSON.parse(readFileSync(receiptFile, "utf8"));
const again = `cd ${JSON.stringify(receipt.checkout)} && node uninstall.mjs --dest ${JSON.stringify(parent)} && node install.mjs --dest ${JSON.stringify(parent)}${receipt.mode === "copy" ? " --copy" : ""}`;
const drift = (/** @type {string} */ what) => stop(`${what}\nThe skill no longer matches its pinned checkout. Reinstall it:\n  ${again}`);

const installed = Object.fromEntries(files(skillDir).map((f) => [f, createHash("sha256").update(readFileSync(path.join(skillDir, f))).digest("hex")]));
if (JSON.stringify(installed) !== JSON.stringify(receipt.files)) drift("The installed skill files changed.");
const git = (/** @type {string[]} */ ...args) => execFileSync("git", ["-C", receipt.checkout, ...args], { encoding: "utf8" }).trim();
let head = "";
try { head = git("rev-parse", "HEAD"); } catch { drift(`The checkout ${receipt.checkout} is gone or not a git checkout.`); }
if (head !== receipt.commit) drift(`The checkout moved from ${receipt.commit.slice(0, 12)} to ${head.slice(0, 12)}.`);
if (git("status", "--porcelain", "--", "packages", "scripts", "skills", "schemas")) drift("The checkout's tool sources have uncommitted changes.");

const cli = path.join(receipt.checkout, "packages/noopolis/dist/noopolis.js");
const check = path.join(receipt.checkout, "packages/noopolis/scripts/check-simulation.ts");
const build = `cd ${JSON.stringify(receipt.checkout)} && pnpm --filter @noopolis/model build && pnpm --filter @noopolis/builder build && pnpm --filter noopolis build`;
if (!existsSync(cli)) stop(`The CLI is not built. Build it once:\n  ${build}`);
const stamp = execFileSync(process.execPath, [cli, "--version"], { encoding: "utf8" }).trim().split(" ").at(-1);
if (stamp !== receipt.commit) stop(`The CLI was built from ${stamp}, not the pinned ${receipt.commit.slice(0, 12)}. Build it again:\n  ${build}`);

process.stdout.write(`Pinned: ${receipt.checkout} at ${receipt.commit.slice(0, 12)}\n`);
process.stdout.write(`CHECKOUT: ${receipt.checkout}\n`);
process.stdout.write(`NOOPOLIS: node ${JSON.stringify(cli)}\n`);
process.stdout.write(`CHECK: node ${JSON.stringify(check)}\n`);
