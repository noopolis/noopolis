#!/usr/bin/env node
// Usage: noopolis [folder] [--port N]
// Opens the editor on a local folder via a 127.0.0.1-only server. Never opens
// a browser and never writes to the folder until you save.
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { startNoopolis } from "../server/server.js";

export function parseArgs(argv) {
  const out = { folder: undefined, port: 0 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") return { ...out, help: true };
    let value = null;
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

export async function main(argv = process.argv.slice(2)) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (err) {
    process.stderr.write(`noopolis: ${err.message}\nUsage: noopolis [folder] [--port N]\n`);
    return 2;
  }
  if (args.help) {
    process.stdout.write("Usage: noopolis [folder] [--port N]\n");
    return 0;
  }
  try {
    const { url, root, server } = await startNoopolis({ folder: args.folder, port: args.port });
    process.stdout.write(`Noopolis folder: ${root}\nNoopolis URL: ${url}\n`);
    const stop = () => server.close(() => process.exit(0));
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
    return null;
  } catch (err) {
    process.stderr.write(`noopolis: ${err.message}\n`);
    return 1;
  }
}

function invokedDirectly() {
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return false;
  }
}

if (invokedDirectly()) {
  const code = await main();
  if (code !== null) process.exitCode = code;
}
