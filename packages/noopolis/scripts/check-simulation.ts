// Usage: node packages/noopolis/scripts/check-simulation.ts <folder> --out <proof-dir>
//          [--act applaud] [--people mara,julian,ines] [--at 21:02] [--timeout 240000]
// Proves a project folder plays the event it asks for. With the pinned CLI it validates the folder, compiles it into
// a fresh folder and runs that folder's own checks and preview runner, then starts `noopolis open` as a child, plays
// the printed link in headless Chrome and judges what was drawn (simulation-verdict.ts). The event defaults to the
// focused home's first moment. Writes before.png, world.png, page.png and check.json to the proof folder, closes the
// browser and the launcher even on failure, and prints the command that reopens the scene. Exit 0 only when all pass.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launchChrome } from "@noopolis/builder/drivers/chrome";
import { readDesign, readSociety, type Society } from "@noopolis/model";
import { runInBrowser, type Plan } from "./simulation-browser.ts";
import { judge, type Check } from "./simulation-verdict.ts";

export const CLI = fileURLToPath(new URL("../dist/noopolis.js", import.meta.url));
const started = Date.now();

interface Options { folder: string; out: string; act?: string; people?: string[]; at?: string; timeoutMs: number }
function options(argv: readonly string[]): Options {
  const named = (flag: string): string | undefined => { const i = argv.indexOf(flag); return i >= 0 ? argv[i + 1] : undefined; };
  const folder = argv.find((a, i) => !a.startsWith("--") && !argv[i - 1]?.startsWith("--")), out = named("--out");
  if (!folder || !out) throw Error("Usage: check-simulation.ts <folder> --out <proof-dir> [--act A] [--people a,b] [--at HH:MM]");
  const people = named("--people")?.split(",").filter(Boolean), act = named("--act"), at = named("--at");
  return { folder: path.resolve(folder), out: path.resolve(out), timeoutMs: Number(named("--timeout")) || 240_000,
    ...(act ? { act } : {}), ...(people ? { people } : {}), ...(at ? { at } : {}) };
}

const hhmm = (minute: number): string => `${String(Math.floor(minute / 60) % 24).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
const minuteOf = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const sha = (file: string): string => createHash("sha256").update(readFileSync(file)).digest("hex");

/** The folder's effective design: its saved revision when it has one, else noopolis.json. */
export function effectiveSociety(folder: string): Society {
  const marker = path.join(folder, ".noopolis/current.json");
  if (!existsSync(marker)) return readDesign(readFileSync(path.join(folder, "noopolis.json"), "utf8"));
  const { revision } = JSON.parse(readFileSync(marker, "utf8")) as { revision: string };
  return readSociety(JSON.parse(readFileSync(path.join(folder, ".noopolis/revisions", revision, "society.json"), "utf8")));
}

/** The event to prove and the ticks to show it at: one minute before it starts, two minutes in, one after it ends. */
export function planEvent(society: Society, o: Pick<Options, "act" | "people" | "at">) {
  const place = society.worldFocus?.place ?? society.teams.find((t) => t.groupType === "Household")?.id;
  const home = society.teams.find((t) => t.id === place), moment = home?.homeDay?.moments?.[0];
  const session = society.liveSession ?? {}, start = session.startMinute ?? 0, perTick = (session.simSecondsPerTick ?? 60) / 60;
  const begins = moment ? minuteOf(moment.at) : o.at ? minuteOf(o.at) - 2 : start, length = moment?.minutes ?? 5;
  const during = o.at ? minuteOf(o.at) : begins + Math.min(2, length - 1);
  const minutes: [number, number, number] = [begins - 1, during, begins + length + 1];
  const tick = (m: number): number => Math.round((((m - start) % 1440) + 1440) % 1440 / perTick);
  return {
    event: { act: o.act ?? moment?.act ?? "applaud", at: hhmm(during),
      people: o.people ?? society.people.filter((p) => place && p.teamIds.includes(place)).map((p) => p.id) },
    ticks: minutes.map(tick) as [number, number, number],
    clocks: minutes.map((m) => hhmm(((m % 1440) + 1440) % 1440)) as [string, string, string],
  };
}

function cli(args: string[]): { status: number; stdout: string; stderr: string } {
  const run = spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", timeout: 300_000 });
  return { status: run.status ?? 1, stdout: run.stdout, stderr: run.stderr };
}

// The compiled folder's own checks and its two-run preview, compared with what the browser is asked to show.
function crossCheck(dir: string, ticks: number, people: string[], place: string | undefined): Check[] {
  const run = (args: string[]) => spawnSync(process.execPath, args, { cwd: dir, encoding: "utf8", timeout: 300_000 });
  const tests = run(["--test", "checks/project.test.mjs"]), play = run(["preview/play.mjs", "--verify", "--record", "--acts"]);
  let report: { ticks?: number; digest?: string; verified?: boolean } = {};
  try { report = JSON.parse(play.stdout) as typeof report; } catch { /* reported below */ }
  const lines = existsSync(path.join(dir, "session.jsonl")) ? readFileSync(path.join(dir, "session.jsonl"), "utf8").trim().split("\n") : [];
  const home = (line: string | undefined): string[] => {
    try { return (JSON.parse(line ?? "{}") as { sample?: { occupancy?: Record<string, string[]> } }).sample?.occupancy?.[place ?? ""] ?? []; } catch { return []; }
  };
  return [
    { name: "exported checks", pass: tests.status === 0, detail: tests.status === 0 ? "node --test checks/project.test.mjs passed" : tests.stdout.slice(-600) },
    { name: "preview runner", pass: play.status === 0 && report.verified === true && report.ticks === ticks && lines.length === ticks
        && existsSync(path.join(dir, "session-acts.json")),
      detail: `verified ${String(report.verified)}, ${String(report.ticks)} ticks, ${lines.length} observations, digest ${report.digest ?? "none"}` },
    { name: "residents home in the runner", pass: people.every((p) => lines.every((line) => home(line).includes(p))),
      detail: `${place ?? "no place"} held ${home(lines.at(-1)).join(", ") || "nobody"} at the last tick` },
  ];
}

/** The command that reopens a folder in the editor, as check.json and the skill's answer print it. */
export const reopenCommand = (folder: string): string => `node ${JSON.stringify(CLI)} open ${JSON.stringify(folder)}`;

export interface Launcher { link: string; stop: () => Promise<void> }
/** Runs a reopen command in its own process group and resolves with the link it prints; stop() ends the whole group. */
export function startLauncher(command: string, timeoutMs: number): Promise<Launcher> {
  const child = spawn(command, { shell: true, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));
  const stop = async (): Promise<void> => {
    if (child.exitCode === null && child.signalCode === null && child.pid) { try { process.kill(-child.pid, "SIGTERM"); } catch { /* gone */ } }
    await exited;
  };
  return new Promise((resolve, reject) => {
    let text = "";
    const fail = (message: string): void => { void stop(); reject(Error(message + text)); };
    const timer = setTimeout(() => fail("The launcher printed no link:\n"), timeoutMs);
    const read = (chunk: Buffer): void => {
      text += chunk.toString();
      const link = /^Open: (\S+)$/mu.exec(text)?.[1];
      if (link) { clearTimeout(timer); resolve({ link, stop }); }
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.once("exit", (code) => { clearTimeout(timer); reject(Error(`The launcher exited (${String(code)}):\n${text}`)); });
  });
}

async function main(): Promise<number> {
  const o = options(process.argv.slice(2));
  mkdirSync(o.out, { recursive: true });
  if (!existsSync(CLI)) throw Error(`Build the CLI first: ${CLI} is missing (pnpm --filter noopolis build).`);
  const checks: Check[] = [], record: Record<string, unknown> = { folder: o.folder, cli: CLI, node: process.version, platform: `${os.platform()} ${os.arch()}` };
  const validation = cli(["validate", o.folder, "--json"]);
  record["validation"] = (() => { try { return JSON.parse(validation.stdout) as unknown; } catch { return validation.stderr; } })();
  checks.push({ name: "design valid", pass: validation.status === 0, detail: validation.status === 0 ? "noopolis validate passed" : validation.stdout + validation.stderr });
  const society = effectiveSociety(o.folder), plan = planEvent(society, o), compiled = path.join(o.out, "compiled");
  record["revision"] = (record["validation"] as { revision?: string } | undefined)?.revision;
  record["plan"] = plan;
  if (existsSync(compiled) && readdirSync(compiled).length) throw Error(`Remove the old compiled output first: ${compiled}`);
  const compile = cli(["compile", o.folder, "--out", compiled]);
  checks.push({ name: "compiled", pass: compile.status === 0, detail: (compile.stdout + compile.stderr).trim() });
  if (compile.status === 0) checks.push(...crossCheck(compiled, society.liveSession?.ticks ?? 0, plan.event.people, society.worldFocus?.place));
  const reopen = reopenCommand(o.folder);
  let launcher: Launcher | undefined, browser: Awaited<ReturnType<typeof launchChrome>> | undefined;
  try {
    launcher = await startLauncher(reopen, 60_000);
    record["link"] = launcher.link;
    browser = await launchChrome();
    record["browser"] = browser.version();
    const browserPlan: Plan = { link: launcher.link, projectId: society.id, residents: society.people.length, out: o.out, timeoutMs: o.timeoutMs, ...plan };
    const run = await runInBrowser(browser, browserPlan);
    checks.push(...judge(run.evidence));
    record["evidence"] = run.evidence;
    record["requests"] = run.requests;
    record["images"] = Object.fromEntries(run.files.map((f) => [path.basename(f), sha(f)]));
  } catch (error) {
    checks.push({ name: "browser run", pass: false, detail: error instanceof Error ? error.stack ?? error.message : String(error) });
  } finally {
    await browser?.close().catch(() => undefined);
    await launcher?.stop();
  }
  const passed = checks.every((c) => c.pass);
  writeFileSync(path.join(o.out, "check.json"), JSON.stringify({ passed, checks, reopen, seed: society.id, ticks: society.liveSession?.ticks,
    elapsedMs: Date.now() - started, simulationCalls: (record["requests"] as { modelCalls?: number } | undefined)?.modelCalls ?? 0, cost: 0,
    tools: { noopolis: JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version as string }, ...record }, null, 2) + "\n");
  for (const c of checks) process.stdout.write(`${c.pass ? "PASS" : "FAIL"} ${c.name}: ${c.detail.split("\n")[0]}\n`);
  process.stdout.write(`Proof: ${o.out}\nReopen: ${reopen}\n`);
  return passed ? 0 : 1;
}

if (import.meta.url === `file://${process.argv[1]}`) process.exitCode = await main().catch((error: unknown) => {
  process.stderr.write(`check-simulation: ${error instanceof Error ? error.message : String(error)}\n`);
  return 2;
});
