#!/usr/bin/env node
// Usage: noopolis [folder] [--port N]
//        noopolis create <kind> <name> [dir] [--behavior <slug>]
//        noopolis validate <folder> [--json] | compile <folder> --out <dir> | open <folder> [--port N]
//        noopolis run <folder-or-slug> --test-model | --endpoint <url> --model <id>
//        noopolis extract <run-dir...> --out <dir> [--private-dir <dir>] [--val-ratio 0.1] [--test-ratio 0.1] [--redact-pattern <regex>]
// Opens the editor on a local folder via a 127.0.0.1-only server. Never opens
// a browser and never writes to the folder until you save.
import { realpathSync } from "node:fs";
import type { Server } from "node:http";
import { pathToFileURL } from "node:url";
import { parseArgs as parseOptions } from "node:util";
import type { DistillOptions } from "../server/headless-distill.ts";
import { coverageLine } from "../server/command-coverage.ts";
import { checkedTemperature } from "../server/action-temperature.ts";
import type { HeadlessOptions } from "../server/headless-run.ts";
import { killActiveProbeProcesses } from "../server/live-run-exec.ts";
import { startNoopolis } from "../server/server.ts";

export interface CliArgs { folder: string | undefined; port: number; help?: boolean }

// Set by the build (tsup.config.ts): the commit it was built from. Running from source it is absent.
declare const __NOOPOLIS_BUILD__: string | undefined;
export const buildIdentity = (): string => (typeof __NOOPOLIS_BUILD__ === "string" ? __NOOPOLIS_BUILD__ : "source");

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const usage = "Usage: noopolis [folder] [--port N]\n       noopolis create <society|organization|team|skin> <name> [dir] [--behavior <slug>]\n" +
  "       noopolis validate <folder> [--json]\n       noopolis compile <folder> --out <empty-dir>\n       noopolis open <folder> [--port N]\n" +
  "       noopolis run <folder-or-slug> [--days N | --ticks N] [--seed S] [--out <dir>]\n" +
  "                    (--test-model | --endpoint <url> --model <id> [--api-key <key>] [--caller <name>] [--provider-wait-sec N])\n" +
  "                    [--council-mode always|selective] [--history-wakes N] [--structured-actions [--action-temperature N]] [--start-minute N] [--llm-agents ids|all]\n" +
  "                    [--mind-preset lite|everyday|deep] [--psyche none|jungian|bdi|ifs|big5] [--deliberation s1|adaptive|s2] [--personal-choice plain|words]\n" +
  "                    [--beat-ticks N] [--sim-seconds-per-tick N] [--include-private]\n" +
  "       noopolis grade <run-dir> [--judge-model <id> --endpoint <url> [--api-key <key>]] [--out <file>] [--json]\n" +
  "       noopolis eval <run-dir> [--pack <file.eval.yaml>] [--scene <project.json>] [--judge-model <id> --endpoint <url> [--api-key <key>]] [--screenplay] [--floorplan <file.svg>] [--out <file>] [--json]\n" +
  "       noopolis extract <run-dir...> --out <empty-dir> [--private-dir <dir>]\n" +
  "                        [--val-ratio 0.1] [--test-ratio 0.1] [--redact-pattern <regex>]\n";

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

export function parseRunArgs(argv: string[]): HeadlessOptions {
  const string = { type: "string" } as const;
  const { positionals, values } = parseOptions({
    args: argv, allowPositionals: true,
    options: {
      days: string, ticks: string, seed: string, out: string, endpoint: string, model: string, "api-key": string,
      caller: string, "provider-wait-sec": string, "council-mode": string, "history-wakes": string, "start-minute": string, "llm-agents": string,
      "mind-preset": string, psyche: string, deliberation: string, "personal-choice": string, "structured-actions": { type: "boolean" }, "action-temperature": string,
      "test-model": { type: "boolean" }, "beat-ticks": string, "sim-seconds-per-tick": string, "sim-latency-ms": string, "include-private": { type: "boolean" },
    },
  });
  const [target, ...extra] = positionals;
  if (!target?.trim() || extra.length) throw Error("Expected: run <folder-or-slug>");
  for (const [name, value] of Object.entries(values)) {
    if (typeof value === "string" && !value.trim()) throw Error("Missing value for --" + name);
  }
  if (values.days && values.ticks) throw Error("Choose either --days or --ticks.");
  let model: HeadlessOptions["model"];
  if (values["test-model"]) {
    if (values.endpoint || values.model || values["api-key"] || values["provider-wait-sec"] || values["structured-actions"] || values["action-temperature"]) throw Error("--test-model cannot be combined with endpoint options.");
    model = { kind: "test" };
  } else {
    if (!values.endpoint || !values.model) throw Error("Choose --test-model or supply both --endpoint and --model.");
    if (!URL.canParse(values.endpoint) || !["http:", "https:"].includes(new URL(values.endpoint).protocol))
      throw Error("Expected an HTTP or HTTPS URL for --endpoint.");
    model = { kind: "endpoint", baseUrl: values.endpoint, model: values.model, ...(values["structured-actions"] && { structuredActions: true }),
      ...(values["action-temperature"] && { actionTemperature: checkedTemperature(values["action-temperature"], values["structured-actions"]) }),
      ...(values["api-key"] && { apiKey: values["api-key"] }) };
  }
  const options: HeadlessOptions = { target, model };
  if (values["provider-wait-sec"] !== undefined) {
    const n = Number(values["provider-wait-sec"]);
    if (!/^\d+$/u.test(values["provider-wait-sec"]) || n < 1 || n > 86400) throw Error("Expected 1..86400 for --provider-wait-sec.");
    options.providerWaitSec = n;
  }
  if (values.seed) options.seed = values.seed;
  if (values.out) options.outDir = values.out;
  if (values.caller) options.caller = values.caller;
  if (values["council-mode"]) {
    if (values["council-mode"] !== "always" && values["council-mode"] !== "selective")
      throw Error("Expected always or selective for --council-mode.");
    options.councilMode = values["council-mode"];
  }
  if (values["start-minute"] !== undefined) {
    const start = Number(values["start-minute"]);
    if (!/^\d+$/u.test(values["start-minute"]) || !Number.isSafeInteger(start) || start < 0 || start >= 1440)
      throw Error("Expected an integer in 0..1439 for --start-minute");
    options.startMinute = start;
  }
  if (values["llm-agents"]) {
    const ids = values["llm-agents"].split(",").map((id) => id.trim()).filter(Boolean);
    if (!ids.length) throw Error("Missing value for --llm-agents");
    options.llmAgents = ids;
  }
  if (values["mind-preset"] || values.psyche || values.deliberation || values["personal-choice"]) {
    const preset = values["mind-preset"], psyche = values.psyche, deliberation = values.deliberation, personal = values["personal-choice"];
    if (personal && personal !== "plain" && !(personal === "words" && values["structured-actions"])) throw Error("Expected plain, or words with --structured-actions, for --personal-choice.");
    if (preset && preset !== "lite" && preset !== "everyday" && preset !== "deep") throw Error("Expected lite, everyday, or deep for --mind-preset.");
    if (psyche && !["none", "jungian", "bdi", "ifs", "big5"].includes(psyche)) throw Error("Expected none, jungian, bdi, ifs, or big5 for --psyche.");
    if (deliberation && deliberation !== "s1" && deliberation !== "adaptive" && deliberation !== "s2") throw Error("Expected s1, adaptive, or s2 for --deliberation.");
    options.mindConfig = {
      ...(preset && { preset: preset as "lite" | "everyday" | "deep" }),
      ...(psyche && { psyche: psyche as "none" | "jungian" | "bdi" | "ifs" | "big5" }),
      ...(deliberation && { deliberation: deliberation as "s1" | "adaptive" | "s2" }), ...(personal && { personal: { mode: personal as "plain" | "words" } }),
    };
  }
  if (values["include-private"]) options.includePrivate = true;
  if (values["sim-latency-ms"] !== undefined) {
    const ms = Number(values["sim-latency-ms"]);
    if (!/^\d+$/u.test(values["sim-latency-ms"]) || !Number.isSafeInteger(ms) || ms < 0)
      throw Error("Expected a non-negative integer for --sim-latency-ms");
    options.simLatencyMs = ms;
  }
  const numbers = [["days", "days"], ["ticks", "ticks"], ["beat-ticks", "beatTicks"], ["sim-seconds-per-tick", "simSecondsPerTick"], ["history-wakes", "historyWakes"]] as const;
  for (const [flag, key] of numbers) {
    const value = values[flag];
    if (value === undefined) continue;
    if (!/^\d+$/u.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < 1)
      throw Error("Expected a positive integer for --" + flag);
    options[key] = Number(value);
  }
  return options;
}

async function run(argv: string[]): Promise<number> {
  if (argv.includes("--help") || argv.includes("-h")) {
    process.stdout.write(usage);
    return 0;
  }
  let options: HeadlessOptions;
  try {
    options = parseRunArgs(argv);
  } catch (error) {
    process.stderr.write(`noopolis: ${message(error)}\n${usage}`);
    return 2;
  }
  try {
    const { runHeadlessSociety } = await import("../server/headless-run.ts");
    const { outDir, privateDir, manifest, usage } = await runHeadlessSociety({ ...options,
      onProviderWait: seconds => process.stderr.write(`Provider requested a pause of ${seconds}s. Simulation clock held.\n`),
    });
    process.stdout.write(`Run: ${outDir}\nTicks: ${manifest.ticks}\nFrames: ${manifest.framesCount}\n`);
    if (usage.calls > 0) {
      const pct = (usage.cacheHitRate * 100).toFixed(1);
      process.stdout.write(`Calls: ${usage.calls} | Tokens: in=${usage.inputTokens} out=${usage.outputTokens} cacheRead=${usage.cacheReadTokens} (${pct}%)\n`);
    }
    const replies = usage.bodyResponses;
    if (replies.total) process.stdout.write(`Body responses: ${replies.total} | Tools ${replies.tools} (empty say ${replies.emptySay}) | Text only ${replies.textOnly} | Blank ${replies.blank} | Unknown ${replies.unknown}\n`);
    if (usage.commandCoverage) process.stdout.write(coverageLine(usage.commandCoverage) + "\n");
    if (usage.providerWaitMs) process.stdout.write(`Provider holds: ${usage.providerWaitMs}ms\n`);
    if (privateDir) process.stdout.write(`Private: ${privateDir}\n`);
    return 0;
  } catch (error) {
    process.stderr.write(`noopolis: ${message(error)}\n`);
    return 1;
  }
}

export function parseExtractArgs(argv: string[]): DistillOptions {
  const { positionals, values } = parseOptions({
    args: argv, allowPositionals: true,
    options: {
      out: { type: "string" }, "private-dir": { type: "string", multiple: true },
      "val-ratio": { type: "string" }, "test-ratio": { type: "string" },
      "redact-pattern": { type: "string", multiple: true },
    },
  });
  const runDirs = positionals.filter((dir) => dir.trim());
  if (!runDirs.length || runDirs.length !== positionals.length) throw Error("Expected: extract <run-dir...> --out <empty-dir>");
  if (!values.out?.trim()) throw Error("Missing required --out <empty-dir>.");
  const privateDirs = values["private-dir"];
  if (privateDirs?.some((dir) => !dir.trim())) throw Error("Missing value for --private-dir");
  if (privateDirs?.length && privateDirs.length !== runDirs.length) throw Error("Expected one --private-dir per run directory.");
  const parseRatio = (flag: string, raw: string | undefined, fallback: number): number => {
    if (raw === undefined) return fallback;
    const parsed = Number(raw);
    if (!raw.trim() || !Number.isFinite(parsed) || parsed < 0 || parsed >= 1) throw Error("Expected a ratio in [0, 1) for --" + flag);
    return parsed;
  };
  const valRatio = parseRatio("val-ratio", values["val-ratio"], 0.1);
  const testRatio = parseRatio("test-ratio", values["test-ratio"], 0.1);
  if (valRatio + testRatio >= 1) throw Error("Expected --val-ratio + --test-ratio < 1.");
  const redactPatterns = values["redact-pattern"];
  if (redactPatterns) for (const pattern of redactPatterns) { if (!pattern) throw Error("Missing value for --redact-pattern"); new RegExp(pattern); }
  return {
    runDirs, outDir: values.out, valRatio, testRatio,
    ...(privateDirs?.length ? { privateDirs } : {}),
    ...(redactPatterns?.length ? { redactPatterns } : {}),
  };
}

async function extract(argv: string[]): Promise<number> {
  if (argv.includes("--help") || argv.includes("-h")) { process.stdout.write(usage); return 0; }
  let options: DistillOptions;
  try { options = parseExtractArgs(argv); } catch (error) {
    process.stderr.write(`noopolis: ${message(error)}\n${usage}`);
    return 2;
  }
  try {
    const { extractDistillationDataset } = await import("../server/headless-distill.ts");
    const { outDir, manifest } = await extractDistillationDataset(options);
    process.stdout.write(`Dataset: ${outDir}\nSFT: ${manifest.counts.sft.total}\nDPO: ${manifest.counts.dpo.total}\n`);
    return 0;
  } catch (error) {
    process.stderr.write(`noopolis: ${message(error)}\n`);
    return 1;
  }
}

async function grade(argv: string[]): Promise<number> {
  if (argv.includes("--help") || argv.includes("-h")) { process.stdout.write(usage); return 0; }
  let code = 2;
  try {
    const string = { type: "string" } as const;
    const { positionals, values } = parseOptions({
      args: argv, allowPositionals: true,
      options: { "judge-model": string, endpoint: string, "api-key": string, out: string, json: { type: "boolean" } },
    });
    const [runDir, ...extra] = positionals;
    if (!runDir?.trim() || extra.length) throw Error("Expected: grade <run-dir>");
    for (const [name, value] of Object.entries(values)) {
      if (typeof value === "string" && !value.trim()) throw Error("Missing value for --" + name);
    }
    const { endpoint, "judge-model": model, "api-key": apiKey } = values;
    if ((endpoint || model || apiKey) && !(endpoint && model)) throw Error("Supply both --judge-model and --endpoint");
    code = 1;
    const { gradeHeadlessRun, formatDialogueGrade } = await import("../server/headless-grade.ts");
    const report = await gradeHeadlessRun({
      runDir, ...(values.out ? { outPath: values.out } : {}),
      ...(endpoint && model ? { judge: { endpoint, model, ...(apiKey ? { apiKey } : {}) } } : {}),
    });
    const lines = formatDialogueGrade(report);
    process.stdout.write((values.json ? JSON.stringify(report, null, 2) : lines.join("\n")) + "\n");
    return 0;
  } catch (error) {
    process.stderr.write("noopolis: " + message(error) + "\n" + (code === 2 ? usage : ""));
    return code;
  }
}

async function evaluate(argv: string[]): Promise<number> {
  if (argv.includes("--help") || argv.includes("-h")) { process.stdout.write(usage); return 0; }
  let code = 2;
  try {
    const string = { type: "string" } as const;
    const { positionals, values } = parseOptions({
      args: argv, allowPositionals: true,
      options: { pack: string, scene: string, "judge-model": string, endpoint: string, "api-key": string, out: string, floorplan: string, json: { type: "boolean" }, screenplay: { type: "boolean" } },
    });
    const [runDir, ...extra] = positionals;
    if (!runDir?.trim() || extra.length) throw Error("Expected: eval <run-dir>");
    const { endpoint, "judge-model": model, "api-key": apiKey } = values;
    if ((endpoint || model || apiKey) && !(endpoint && model)) throw Error("Supply both --judge-model and --endpoint");
    code = 1;
    const { formatEvaluation } = await import("../server/format-evaluation.ts");
    const { evalHeadlessRun } = await import("../server/headless-eval.ts");
    const report = await evalHeadlessRun({
      runDir, ...(values.scene ? { scenePath: values.scene } : {}), ...(values.pack ? { packPath: values.pack } : {}), ...(values.out ? { outPath: values.out } : {}),
      ...(values.screenplay ? { includeScreenplay: true } : {}),
      ...(endpoint && model ? { judge: { endpoint, model, ...(apiKey ? { apiKey } : {}) } } : {}),
    });
    let floorplanNote = "";
    if (values.floorplan) {
      const { writeRunFloorplan } = await import("../server/floorplan-render.ts");
      const pngPath = values.floorplan.endsWith(".svg") ? values.floorplan.slice(0, -4) + ".png" : values.floorplan + ".png";
      const fp = await writeRunFloorplan(runDir, values.floorplan, pngPath);
      floorplanNote = `Floorplan: ${fp.svgPath}${fp.pngPath ? " + " + fp.pngPath : ""}`;
    }
    const lines = formatEvaluation(report);
    if (floorplanNote) lines.push(floorplanNote);
    if (report.screenplay) lines.push("\n--- Screenplay ---\n" + report.screenplay);
    process.stdout.write((values.json ? JSON.stringify(report, null, 2) : lines.join("\n")) + "\n");
    return report.passed ? 0 : 1;
  } catch (error) {
    process.stderr.write("noopolis: " + message(error) + "\n" + (code === 2 ? usage : ""));
    return code;
  }
}

export async function main(argv = process.argv.slice(2)): Promise<number | null> {
  const command = argv[0];
  if (command === "grade") return grade(argv.slice(1));
  if (command === "eval") return evaluate(argv.slice(1));
  if (command === "run") return run(argv.slice(1));
  if (command === "extract") return extract(argv.slice(1));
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
