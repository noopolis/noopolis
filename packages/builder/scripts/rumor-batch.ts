// The lockdown rumor batch: for each condition (k by chat) and seed, a Simfile run of the Palacio Raggio building in
// Node, then a receipt that checks the run against a direct run of the same model (same seed, same event hash). Each
// condition folder holds its Simfile and the provider source; each seed folder holds Simfile's run (`sim/`), the
// events as JSONL, the per-tick curves as CSV and the receipt; the batch ends with the chart (rumor-chart.ts). Modeled
// behavior, not validated human behavior. Simfile is the sibling checkout's build (simfile/dist/cli/index.js beside
// this repo, `npm ci && npm run build` there), or SIMFILE_CLI / --simfile. See docs/lockdown-rumor.md.
//   pnpm --filter @noopolis/builder rumor:batch [--out=<dir>] [--k=1,2] [--chat=off,group,forwards] [--seeds=10]
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  RUMOR_WARNING, type RumorRecording, parseRumorConfig, rumorClock, rumorCurves, rumorEventHash, runRumor, RUMOR_CHAT_MODES, RUMOR_START_DATE,
  RUMOR_TICK_MINUTES, rumorAddressId, sectionPositions, SECTION_BOUNDS, type RumorReplay, type RumorChatMode, type RumorConfig, type RumorEventKind, type TickedRumorEvent,
} from "@noopolis/model";
import { writeChart } from "./rumor-chart.ts";

const run = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (name: string, fallback: string): string =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;

export const RUMOR_PREDICTIONS = [
  "Forwards (one or two private messages to chat members on the other stair, sparse long ties) speed up k = 1 and do not help k = 2 (Centola and Macy 2007).",
  "The group chat may help both k = 1 and k = 2, because one post reaches every member at once.",
  "Either outcome is a result. Behavior is modeled, not validated against people.",
];

const KINDS: ReadonlySet<string> = new Set<RumorEventKind>(["rumor.plant", "rumor.exposure", "rumor.adopt", "rumor.stop",
  "rumor.chat-post", "rumor.move", "rumor.shop", "rumor.shelves-empty"]);
const isKind = (kind: string): kind is RumorEventKind => KINDS.has(kind);
const sha = (text: string): string => createHash("sha256").update(text).digest("hex");
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : {};

// The rumor folder and the hash it draws with, copied as TypeScript beside the Simfile: they import nothing else, so
// Simfile prepares and typechecks them itself and its receipt names the exact source.
const MODEL_SRC = path.join(here, "../../model/src");
async function copyProvider(dir: string): Promise<void> {
  await mkdir(path.join(dir, "provider/rumor"), { recursive: true });
  await mkdir(path.join(dir, "provider/population"), { recursive: true });
  const files = (await readdir(path.join(MODEL_SRC, "rumor"))).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
  for (const f of [...files.map((name) => `rumor/${name}`), "population/sha256.ts"]) {
    await copyFile(path.join(MODEL_SRC, f), path.join(dir, "provider", f));
  }
  const name = path.basename(dir), pkg = { name, version: "1.0.0", private: true, type: "module" };
  await writeFile(path.join(dir, "package.json"), JSON.stringify(pkg, null, 2) + "\n");
  await writeFile(path.join(dir, "package-lock.json"), JSON.stringify({ name, version: "1.0.0", lockfileVersion: 3, requires: true,
    packages: { "": { name, version: "1.0.0" } } }, null, 2) + "\n");
}

const simfileText = (name: string, config: RumorConfig): string => [
  'simfile_version: "0.1"', `name: ${name}`, "", "clock:", "  seed: lockdown-rumor", "  tick: 1s",
  `  sim_per_tick: ${RUMOR_TICK_MINUTES * 60}s`, "", "dynamics:", `  module: ./provider/rumor/${config.k === "recorded" ? "recorded" : "provider"}.ts`, `  config: ${JSON.stringify(config)}`,
  "", "world:", "  id: palacio-raggio", "  grants: {}", "",
].join("\n");

/** The provider's events from a Simfile run's causal ledger, in ledger order. */
export async function ledgerEvents(simDir: string): Promise<TickedRumorEvent[]> {
  const lines = (await readFile(path.join(simDir, "raw/world/causal.jsonl"), "utf8")).split("\n").filter(Boolean);
  const events: TickedRumorEvent[] = [];
  for (const line of lines) {
    const p = record(record(JSON.parse(line))["payload"]), kind = p["kind"];
    if (typeof kind !== "string" || !isKind(kind) || typeof p["tick"] !== "number") continue;
    const payload: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(record(p["payload"]))) if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") payload[k] = v;
    events.push({ kind, tick: p["tick"], source: rumorAddressId(String(p["source"])), target: rumorAddressId(String(p["target"])), payload });
  }
  return events;
}

const round = (v: number): number => Math.round(v * 100) / 100;

/** The browser replay of a run: Simfile's motion track and the events, checked tick by tick against the model. */
async function writeReplay(simDir: string, file: string, events: readonly TickedRumorEvent[], direct: ReturnType<typeof runRumor>,
  config: RumorConfig, seed: string): Promise<boolean> {
  const lines = (await readFile(path.join(simDir, "raw/frames.jsonl"), "utf8")).split("\n").filter(Boolean).slice(1);
  const { building, schedule } = direct.world;
  let matches = lines.length === schedule.ticks + 1;
  const frames = lines.slice(0, schedule.ticks).map((line, t) => {
    const objects = record(JSON.parse(line))["objects"], flat: number[] = [];
    const expected = sectionPositions(building, schedule, t);
    if (!Array.isArray(objects) || objects.length !== building.residents.length) matches = false;
    (Array.isArray(objects) ? objects : []).forEach((o, i) => {
      const position = record(o)["position"], [x = NaN, y = NaN] = Array.isArray(position) ? position.map(Number) : [];
      const [ex = NaN, ey = NaN] = expected[i] ?? [];
      if (record(o)["id"] !== building.residents[i]?.id || round(x) !== round(ex) || round(y) !== round(ey)) matches = false;
      flat.push(round(x), round(y));
    });
    return flat;
  });
  const replay: RumorReplay = {
    format: "noopolis.lockdown-rumor-replay.v1", condition: { k: config.k, chat: config.chat }, seed,
    ...(config.k === "recorded" && { warning: RUMOR_WARNING }),
    eventSha256: rumorEventHash(events), ticks: schedule.ticks, stock: config.stock,
    residents: building.residents.map((r) => ({ id: r.id, name: r.name, flat: r.flat, chat: r.chat })),
    bounds: SECTION_BOUNDS, frames, events: events.filter((e) => e.kind !== "rumor.move"),
  };
  await writeFile(file, JSON.stringify(replay));
  return matches;
}

function curvesCsv(events: readonly TickedRumorEvent[], people: number, ticks: number, repeatTicks: number): string {
  const c = rumorCurves(events, people, ticks, repeatTicks), rows = ["tick,clock,heard,repeating,heard_fraction,repeating_fraction"];
  for (let t = 0; t < ticks; t++) {
    const h = c.heard[t] ?? 0, r = c.repeating[t] ?? 0;
    rows.push(`${t},${rumorClock(t)},${h},${r},${(h / people).toFixed(4)},${(r / people).toFixed(4)}`);
  }
  return rows.join("\n") + "\n";
}

async function gitCommit(cwd: string): Promise<string> {
  try { return (await run("git", ["rev-parse", "HEAD"], { cwd })).stdout.trim(); } catch { return "unknown"; }
}

/** The Simfile CLI: --simfile, SIMFILE_CLI, or the build of the simfile checkout beside this repo (the first
 * `simfile/dist/cli/index.js` up from here). */
export function simfileCli(given = arg("simfile", "") || process.env["SIMFILE_CLI"] || ""): string {
  if (given) return path.resolve(given);
  for (let dir = here; ; dir = path.dirname(dir)) {
    const cli = path.join(dir, "simfile/dist/cli/index.js");
    if (existsSync(cli)) return cli;
    if (path.dirname(dir) === dir) throw new Error("No Simfile build found: run `npm ci && npm run build` in the simfile checkout, or pass --simfile.");
  }
}

/** One run: Simfile, then the receipt. Returns the receipt. */
async function runOne(simfile: string, dir: string, config: RumorConfig, seed: string, commits: Commits, tape?: RumorRecording): Promise<Record<string, unknown>> {
  const seedDir = path.join(dir, seed), simDir = path.join(seedDir, "sim");
  await mkdir(seedDir, { recursive: true });
  const ticks = config.days * (1440 / RUMOR_TICK_MINUTES), started = performance.now();
  await run(process.execPath, [simfile, "run", "./Simfile", "--local", "--ticks", String(ticks), "--seed", seed, "--out", simDir], { cwd: dir, maxBuffer: 1 << 26 });
  const seconds = (performance.now() - started) / 1000;
  const events = await ledgerEvents(simDir), direct = runRumor(config, seed, tape);
  const repeatTicks = Math.round((config.repeatHours * 60) / RUMOR_TICK_MINUTES), people = direct.world.schedule.people;
  const curves = rumorCurves(events, people, ticks, repeatTicks), half = curves.heard.findIndex((h) => h >= people / 2);
  await writeFile(path.join(seedDir, "events.jsonl"), events.map((e) => JSON.stringify(e)).join("\n") + "\n");
  await writeFile(path.join(seedDir, "curves.csv"), curvesCsv(events, people, ticks, repeatTicks));
  const replayMatches = await writeReplay(simDir, path.join(seedDir, "replay.json"), events, direct, config, seed);
  const provenance = record(JSON.parse(await readFile(path.join(simDir, "provenance.json"), "utf8")));
  const receipt = {
    format: "noopolis.lockdown-rumor-run.v1",
    building: direct.world.building.name + ", " + direct.world.building.address, start: `${RUMOR_START_DATE} 07:00`,
    condition: { k: config.k, chat: config.chat }, seed, config, config_sha256: sha(JSON.stringify(config)),
    git_commit: commits.noopolis, simfile_commit: commits.simfile, simfile_dynamics: provenance["dynamics"] ?? null,
    ticks, events: events.length, event_sha256: rumorEventHash(events), direct_event_sha256: rumorEventHash(direct.events),
    matches_direct_run: rumorEventHash(events) === rumorEventHash(direct.events),
    replay_frames_match_model: replayMatches,
    result: {
      people, heard_final: curves.heard[ticks - 1] ?? 0, heard_half_tick: half, heard_half_clock: half >= 0 ? rumorClock(half) : null,
      repeating_peak: Math.max(...curves.repeating), first_heard_by_channel: curves.byChannel,
      shelves_empty_tick: curves.shelvesEmpty, shelves_empty_clock: curves.shelvesEmpty >= 0 ? rumorClock(curves.shelvesEmpty) : null,
    },
    simfile_seconds: Number(seconds.toFixed(2)), model_calls: 0,
    ...(tape ? { warning: RUMOR_WARNING, recording_sha256: sha(JSON.stringify(tape)), recorded_choices: tape.decisions.length }
      : { predictions: RUMOR_PREDICTIONS }),
  };
  await writeFile(path.join(seedDir, "receipt.json"), JSON.stringify(receipt, null, 2) + "\n");
  return receipt;
}

interface Commits { noopolis: string; simfile: string }

/** Offline only. Bind the input data into the prepared module, outside the mutable snapshot. */
export async function replayRecording(file: string, dir: string, simfile = simfileCli()): Promise<void> {
  const value = record(JSON.parse(await readFile(file, "utf8")));
  const config = parseRumorConfig(value["config"]), tape = value["tape"] as RumorRecording;
  if (value["format"] !== "noopolis.rumor-recording.v1" || config.k !== "recorded" || !tape
    || typeof tape.seed !== "string" || !/^[a-zA-Z0-9_-]+$/u.test(tape.seed) || !Array.isArray(tape.decisions)) {
    throw new Error("Invalid recording.");
  }
  const hash = rumorEventHash(runRumor(config, tape.seed, tape).events);
  if (value["eventHash"] !== hash) throw new Error("Recording event hash mismatch.");
  if (existsSync(path.join(dir, tape.seed))) throw new Error("Use a fresh replay directory.");
  await copyProvider(dir);
  const source = 'import { buildRumorProvider } from "./provider.ts";\n' +
    `export function createDynamicsProvider() { return buildRumorProvider(${JSON.stringify(tape)}); }\n`;
  await writeFile(path.join(dir, "provider/rumor/recorded.ts"), source);
  await writeFile(path.join(dir, "Simfile"), simfileText("lockdown-rumor-recorded", config));
  const commits = { noopolis: await gitCommit(here), simfile: await gitCommit(path.dirname(simfile)) };
  const receipt = await runOne(simfile, dir, config, tape.seed, commits, tape);
  if (receipt["event_sha256"] !== hash || !receipt["replay_frames_match_model"]) throw new Error("Simfile replay diverged.");
  console.log(RUMOR_WARNING, hash, receipt["result"]);
}

async function main(): Promise<void> {
  const simfile = simfileCli(), out = path.resolve(arg("out", path.join(here, "../../../.sim/lockdown-rumor")));
  const ks = arg("k", "1,2").split(",").map(Number);
  const chats = arg("chat", RUMOR_CHAT_MODES.join(",")).split(",").filter((c): c is RumorChatMode => RUMOR_CHAT_MODES.some((m) => m === c));
  const seeds = Array.from({ length: Number(arg("seeds", "10")) }, (_, i) => `seed-${i + 1}`);
  const commits: Commits = { noopolis: await gitCommit(here), simfile: await gitCommit(path.dirname(simfile)) }, index: Record<string, unknown>[] = [];
  console.log(`simfile ${simfile} (${commits.simfile}), out ${out}, ${ks.length * chats.length} conditions x ${seeds.length} seeds`);
  for (const k of ks) for (const chat of chats) {
    const config = parseRumorConfig({ k, chat }), name = `k${k}-${chat}`, dir = path.join(out, name);
    await mkdir(dir, { recursive: true });
    await copyProvider(dir);
    await writeFile(path.join(dir, "Simfile"), simfileText(`lockdown-rumor-${name}`, config));
    for (const seed of seeds) {
      const r = await runOne(simfile, dir, config, seed, commits);
      index.push({ condition: name, seed, event_sha256: r["event_sha256"], matches_direct_run: r["matches_direct_run"],
        replay_frames_match_model: r["replay_frames_match_model"], result: r["result"] });
      console.log(`${name} ${seed}: ${String(r["events"])} events, matches direct run: ${String(r["matches_direct_run"])}, replay matches: ${String(r["replay_frames_match_model"])}, ${String(r["simfile_seconds"])} s`);
    }
  }
  await writeFile(path.join(out, "batch.json"), JSON.stringify({ format: "noopolis.lockdown-rumor-batch.v1", git_commit: commits.noopolis,
    simfile_commit: commits.simfile, predictions: RUMOR_PREDICTIONS, runs: index }, null, 2) + "\n");
  console.log(`wrote ${await writeChart(out)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
