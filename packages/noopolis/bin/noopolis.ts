#!/usr/bin/env node
// Usage: noopolis [folder] [--port N]
//        noopolis create <kind> <name> [dir] [--behavior <slug>]
//        noopolis validate <folder> [--json] | compile <folder> --out <dir> | open <folder> [--port N]
// Opens the editor on a local folder via a 127.0.0.1-only server. Never opens
// a browser and never writes to the folder until you save.
import { realpathSync } from "node:fs";
import type { Server } from "node:http";
import { pathToFileURL } from "node:url";
import { killActiveProbeProcesses } from "../server/live-run-exec.ts";
import { startNoopolis } from "../server/server.ts";

export interface CliArgs { folder: string | undefined; port: number; help?: boolean }

// Set by the build (tsup.config.ts): the commit it was built from. Running from source it is absent.
declare const __NOOPOLIS_BUILD__: string | undefined;
export const buildIdentity = (): string => (typeof __NOOPOLIS_BUILD__ === "string" ? __NOOPOLIS_BUILD__ : "source");

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const usage = "Usage: noopolis [folder] [--port N]\n       noopolis create <society|organization|team|skin> <name> [dir] [--behavior <slug>]\n" +
  "       noopolis validate <folder> [--json]\n       noopolis compile <folder> --out <empty-dir>\n       noopolis open <folder> [--port N]\n";

export function parseArgs(argv: string[]): CliArgs {
  const out: CliArgs = { folder: undefined, port: 0 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] ?? "";
    if (a === "--help" || a === "-h") return { ...out, help: true };
    let value: string | null | undefined = null;
    if (a === "--port") value = argv[++i];
    else if (a.startsWith("--port=")) value = a.slice(7);
    else if (a.startsWith("-")) throw new Error(`Unknown option: ${a}`);
    else if (out.folder === undefined) {
      out.folder = a;
      continue;
    } else throw new Error(`Unexpected argument: ${a}`);
    if (value == null || !/^\d+$/.test(value) || Number(value) > 65535) throw new Error(`Invalid --port: ${value}`);
    out.port = Number(value);
  }
  return out;
}

export interface CreateArgs { kind: string; name: string; dir: string | undefined; behavior?: string }

export function parseCreate(argv: string[]): CreateArgs {
  const positional: string[] = [];
  let behavior: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] ?? "";
    if (a === "--behavior") behavior = argv[++i] ?? "";
    else if (a.startsWith("--behavior=")) behavior = a.slice(11);
    else if (a.startsWith("-")) throw new Error(`Unknown option: ${a}`);
    else positional.push(a);
  }
  const [kind, name, dir, ...extra] = positional;
  if (!kind || !name || extra.length || behavior === "" || behavior?.startsWith("-"))
    throw new Error("Expected: create <kind> <name> [dir] [--behavior <slug>]");
  return { kind, name, dir, ...(behavior ? { behavior } : {}) };
}

async function create(argv: string[]): Promise<number> {
  const { createProject } = await import("../server/create.ts");
  const { dir, entry, files } = await createProject(parseCreate(argv));
  process.stdout.write(`Created ${entry.kind} ${entry.name} from @noopolis/registry ${entry.kind}/${entry.slug}\nFolder: ${dir}\nFiles: ${files.length}\n`);
  return 0;
}

export async function main(argv = process.argv.slice(2)): Promise<number | null> {
  const command = argv[0];
  if (command === "--version") {
    const { createRequire } = await import("node:module");
    const { version } = createRequire(import.meta.url)("../package.json") as { version: string };
    process.stdout.write(`noopolis ${version} ${buildIdentity()}\n`);
    return 0;
  }
  if (command === "validate" || command === "compile" || command === "open") {
    const { runDesignCommand } = await import("./design-commands.ts");
    return runDesignCommand(command, argv.slice(1), usage, stayOpen);
  }
  if (argv[0] === "create") {
    try {
      return await create(argv.slice(1));
    } catch (err) {
      process.stderr.write(`noopolis: ${message(err)}\n${usage}`);
      return 1;
    }
  }
  let args: CliArgs;
  try {
    args = parseArgs(argv);
  } catch (err) {
    process.stderr.write(`noopolis: ${message(err)}\n${usage}`);
    return 2;
  }
  if (args.help) {
    process.stdout.write(usage);
    return 0;
  }
  try {
    const { url, root, server } = await startNoopolis({ folder: args.folder, port: args.port });
    process.stdout.write(`Noopolis folder: ${root}\nNoopolis URL: ${url}\n`);
    return stayOpen(server);
  } catch (err) {
    process.stderr.write(`noopolis: ${message(err)}\n`);
    return 1;
  }
}

/** Keeps the launcher in the foreground until Ctrl+C or SIGTERM. */
function stayOpen(server: Server): null {
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    shutdownServer(server, () => process.exit(0));
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  return null;
}

export function shutdownServer(server: Server, onClosed: () => void): void {
  let pending = 2;
  const done = () => { if (--pending === 0) onClosed(); };
  void killActiveProbeProcesses().then(done);
  server.close(done);
  server.closeIdleConnections();
  server.closeAllConnections();
}

function invokedDirectly(): boolean {
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1] ?? "")).href;
  } catch {
    return false;
  }
}

if (invokedDirectly()) {
  const code = await main();
  if (code !== null) process.exitCode = code;
}
