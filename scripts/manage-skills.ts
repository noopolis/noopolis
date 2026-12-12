// Installs and removes the noopolis-simulation skill for a coding agent host, pinned to this checkout. Node built-ins
// only: `node install.mjs --provider codex` and `node uninstall.mjs --provider codex` call run(). A link (default) or a
// copy goes in the host's skills folder, with a receipt beside it naming the checkout, its commit, the CLI version and
// the hash of every installed file. Uninstall removes only what its receipt proves this checkout installed.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { constants, copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, realpathSync, rmSync, statSync, symlinkSync,
  unlinkSync, writeFileSync, type Stats } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const SKILL = "noopolis-simulation";
export const RECEIPT = `.${SKILL}.install.json`;
export const ROOT = fileURLToPath(new URL("../", import.meta.url));
const FORMAT = "noopolis.skill-install.v1";

export interface Receipt { format: string; skill: string; checkout: string; mode: "link" | "copy"; commit: string; cli: string; files: Record<string, string> }

/** Each host's skills folder, as the design's provider table gives it. */
export function destinations(home = homedir(), env: NodeJS.ProcessEnv = process.env): Record<string, string> {
  return {
    claude: join(env["CLAUDE_CONFIG_DIR"] || join(home, ".claude"), "skills"),
    codex: join(env["CODEX_HOME"] || join(home, ".codex"), "skills"),
    cursor: join(home, ".cursor", "skills"),
    gemini: join(home, ".gemini", "skills"),
    antigravity: join(home, ".gemini", "config", "skills"),
    agy: join(home, ".gemini", "antigravity-cli", "skills"),
  };
}

const stat = (path: string): Stats | null => {
  try { return lstatSync(path); } catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
};
const inside = (parent: string, child: string): boolean => {
  const rel = relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
};

function filesIn(directory: string, prefix = ""): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(join(directory, prefix), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    const name = prefix ? `${prefix}/${entry.name}` : entry.name;
    // A linked file (CLAUDE.md beside AGENTS.md) installs as the file it names.
    const kind = entry.isSymbolicLink() ? statSync(join(directory, name)) : entry;
    if (kind.isDirectory()) files.push(...filesIn(directory, name));
    else if (kind.isFile()) files.push(name);
    else throw new Error(`Unsupported entry in skill folder: ${join(directory, name)}`);
  }
  return files;
}
/** The SHA-256 of every file in a skill folder, by relative path. */
export const snapshot = (directory: string): Record<string, string> =>
  Object.fromEntries(filesIn(directory).map((name) => [name, createHash("sha256").update(readFileSync(join(directory, name))).digest("hex")]));
const same = (a: Record<string, string>, b: Record<string, string>): boolean =>
  Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, v]) => b[k] === v);

/** The checkout's identity: its full commit, refusing a checkout whose tool sources have changes. */
export function pin(root = ROOT): { commit: string; cli: string } {
  const git = (...args: string[]): string => execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim();
  const dirty = git("status", "--porcelain", "--", "packages", "scripts", "skills", "schemas", "install.mjs", "uninstall.mjs");
  if (dirty) throw new Error(`The checkout has uncommitted tool changes; commit or discard them first:\n${dirty}`);
  const cli = (JSON.parse(readFileSync(join(root, "packages/noopolis/package.json"), "utf8")) as { version: string }).version;
  return { commit: git("rev-parse", "HEAD"), cli };
}

function readReceipt(file: string): Receipt {
  try {
    const receipt = JSON.parse(readFileSync(file, "utf8")) as Receipt;
    if (receipt.format === FORMAT && receipt.skill === SKILL) return receipt;
  } catch { /* refused below */ }
  throw new Error(`Refusing an unrecognised receipt: ${file}`);
}

export interface ManageOptions { destination: string; copy?: boolean; root?: string; identity?: { commit: string; cli: string } }

export function manage(action: "install" | "uninstall", { destination, copy = false, root = ROOT, identity }: ManageOptions): string[] {
  const checkout = realpathSync(root), source = realpathSync(join(checkout, "skills", SKILL));
  if (!existsSync(join(source, "SKILL.md"))) throw new Error(`Incomplete source skill: ${source}`);
  const dest = existsSync(destination) ? realpathSync(destination) : resolve(destination);
  if (inside(source, dest)) throw new Error("The destination cannot be inside the source skill.");
  const target = join(dest, SKILL), receiptFile = join(dest, RECEIPT), existing = stat(target), receipt = stat(receiptFile) ? readReceipt(receiptFile) : null;
  // Preflight: everything is inspected before anything changes.
  let mode: "link" | "copy" | null = null;
  if (existing?.isSymbolicLink()) {
    if (resolve(dirname(target), readlinkSync(target)) !== source) throw new Error(`Refusing an unrelated link: ${target}`);
    mode = "link";
  } else if (existing) {
    if (!existing.isDirectory()) throw new Error(`Refusing an unrelated file: ${target}`);
    if (!receipt || receipt.mode !== "copy" || !same(snapshot(target), receipt.files)) throw new Error(`Refusing an unrelated or modified copy: ${target}`);
    mode = "copy";
  }
  if (action === "uninstall") {
    if (mode === "link" && receipt && receipt.mode !== "link") throw new Error(`The receipt does not match the link: ${receiptFile}`);
    if (mode === "link") unlinkSync(target);
    if (mode === "copy") rmSync(target, { recursive: true });
    if (receipt) rmSync(receiptFile);
    return [`${mode ? "Removed" : "Absent"} ${target}${receipt ? " and its receipt" : ""}`];
  }
  const id = identity ?? pin(checkout), wanted = copy ? "copy" : "link";
  if (mode) {
    if (mode !== wanted) throw new Error(`The skill is installed as a ${mode} at ${target}. Uninstall it first, then install again.`);
    if (!receipt || receipt.commit !== id.commit || receipt.checkout !== checkout)
      throw new Error(`The skill at ${target} is pinned to another checkout or commit. Run node uninstall.mjs with the same selector, then install again.`);
    return [`Already installed ${target} (${mode}) at ${id.commit.slice(0, 12)}`];
  }
  if (receipt) throw new Error(`A receipt remains without its skill: ${receiptFile}. Remove it, then install again.`);
  const created: string[] = [];
  try {
    mkdirSync(dest, { recursive: true });
    if (wanted === "link") symlinkSync(source, target, "dir");
    else {
      mkdirSync(target);
      for (const name of filesIn(source)) {
        mkdirSync(dirname(join(target, name)), { recursive: true });
        copyFileSync(join(source, name), join(target, name), constants.COPYFILE_EXCL);
      }
    }
    created.push(target);
    const record: Receipt = { format: FORMAT, skill: SKILL, checkout, mode: wanted, ...id, files: snapshot(target) };
    writeFileSync(receiptFile, JSON.stringify(record, null, 2) + "\n", { flag: "wx" });
  } catch (error) {
    // Roll back whatever this install made.
    for (const path of created) {
      if (stat(path)?.isSymbolicLink()) unlinkSync(path);
      else rmSync(path, { recursive: true, force: true });
    }
    throw error;
  }
  return [`Installed ${target} (${wanted}) at ${id.commit.slice(0, 12)}. Start a fresh agent session to load it.`];
}

export function run(action: "install" | "uninstall", argv = process.argv.slice(2)): void {
  try {
    const [major = 0, minor = 0] = process.versions.node.split(".").map(Number);
    if (major < 22 || (major === 22 && minor < 18)) throw new Error("Node.js 22.18 or newer is required.");
    const roots = destinations();
    if (argv.includes("--help") || argv.includes("-h")) {
      process.stdout.write(`Usage: node ${action}.mjs (--provider NAME | --dest DIRECTORY)${action === "install" ? " [--copy]" : ""}\n` +
        `Providers: ${Object.keys(roots).join(", ")}\n--dest picks a skills folder directly, such as .agents/skills.\n`);
      return;
    }
    let destination: string | undefined, copy = false;
    for (let i = 0; i < argv.length; i++) {
      const arg = argv[i];
      if (arg === "--copy" && action === "install") { copy = true; continue; }
      if (arg !== "--provider" && arg !== "--dest") throw new Error(`Unknown argument: ${String(arg)}`);
      if (destination !== undefined) throw new Error("Choose one --provider or one --dest.");
      const value = argv[++i];
      if (!value || value.startsWith("--")) throw new Error(`Missing value for ${arg}.`);
      destination = arg === "--dest" ? value : roots[value];
      if (destination === undefined) throw new Error(`Unknown provider: ${value}. Use --help for the providers.`);
    }
    if (!destination) throw new Error("Choose --provider NAME or --dest DIRECTORY. Use --help for the providers.");
    for (const line of manage(action, { destination, copy })) process.stdout.write(line + "\n");
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
