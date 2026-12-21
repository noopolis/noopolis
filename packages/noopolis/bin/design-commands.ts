// The design commands: validate, compile and open a project folder. Parsing only; the work is in server/.
import type { Server } from "node:http";
import path from "node:path";
import { compileFolder, exportFiles } from "../server/compile.ts";
import { openFolder } from "../server/open.ts";
import { resolveFolder } from "../server/server.ts";
import { issueLine, validateFolder } from "../server/validate.ts";

export interface DesignArgs { folder: string; json: boolean; out?: string; port?: number }
const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export function parseDesignArgs(command: string, argv: string[]): DesignArgs {
  const positional: string[] = [];
  let json = false, out: string | undefined, port: number | undefined;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] ?? "";
    const value = (name: string): string => {
      const v = a.startsWith(name + "=") ? a.slice(name.length + 1) : argv[++i];
      if (!v || v.startsWith("-")) throw new Error(`Missing value for ${name}`);
      return v;
    };
    if (a === "--json" && command === "validate") json = true;
    else if ((a === "--out" || a.startsWith("--out=")) && command === "compile") out = value("--out");
    else if ((a === "--port" || a.startsWith("--port=")) && command === "open") {
      const v = value("--port");
      if (!/^\d+$/.test(v) || Number(v) > 65535) throw new Error(`Invalid --port: ${v}`);
      port = Number(v);
    } else if (a.startsWith("-")) throw new Error(`Unknown option: ${a}`);
    else positional.push(a);
  }
  const [folder, ...extra] = positional;
  if (!folder || extra.length) throw new Error(`Expected: ${command} <folder>`);
  if (command === "compile" && !out) throw new Error("Expected: compile <folder> --out <empty-dir>");
  return { folder, json, ...(out ? { out } : {}), ...(port !== undefined ? { port } : {}) };
}

/** Runs one design command. Exit codes: 0 done or valid, 1 invalid or failed, 2 usage or I/O errors. */
export async function runDesignCommand(command: "validate" | "compile" | "open", argv: string[], usage: string,
  stayOpen: (server: Server) => null): Promise<number | null> {
  let args: DesignArgs;
  try {
    args = parseDesignArgs(command, argv);
  } catch (error) {
    process.stderr.write(`noopolis: ${message(error)}\n${usage}`);
    return 2;
  }
  if (command === "validate") {
    let result;
    try {
      result = await validateFolder(await resolveFolder(args.folder), async (society) => { await exportFiles(society); });
    } catch (error) {
      process.stderr.write(`noopolis: ${message(error)}\n`);
      return 2;
    }
    const { society: _society, ...report } = result;
    void _society;
    if (args.json) process.stdout.write(JSON.stringify(report, null, 2) + "\n");
    else {
      for (const issue of report.issues) process.stdout.write(issueLine(issue) + "\n");
      process.stdout.write(report.valid ? `Valid: ${report.file} (${report.defaults.length} defaults filled in)\n` : `Invalid: ${report.file}\n`);
    }
    return report.valid ? 0 : 1;
  }
  try {
    if (command === "compile") {
      const root = await resolveFolder(args.folder), out = path.resolve(args.out ?? "");
      const { files, revision } = await compileFolder(root, out);
      process.stdout.write(`Compiled ${root}${revision ? ` at revision ${revision.slice(0, 12)}` : ""}\nOutput: ${out}\nFiles: ${files.length}\n`);
      return 0;
    }
    const { server, root, url, link } = await openFolder(args.folder, args.port);
    process.stdout.write(`Noopolis folder: ${root}\nNoopolis URL: ${url}\nOpen: ${link}\nPress Ctrl+C to stop.\n`);
    return stayOpen(server);
  } catch (error) {
    process.stderr.write(`noopolis: ${message(error)}\n`);
    return 1;
  }
}
