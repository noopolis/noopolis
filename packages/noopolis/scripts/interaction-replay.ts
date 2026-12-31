// Run as a dedicated process. Never route a replay to a provider or keep a
// synthetic capture in the study directory. Print counts only after checking.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { parseRunArgs } from "../bin/noopolis.ts";
import { objectRow, offlineEndpoint, recordedEndpoint } from "./recorded-endpoint.ts";
import { decisionOffers } from "./decision-offers.ts";
import { decisionSample } from "./decision-sample.ts";
import { checkReplay, replaySource } from "./replay-check.ts";

// Only the person running the command can select an installed checkout.
// Never resolve executable code from the manifest or project.
async function runner(root: string | undefined) {
  if (root === undefined) return (await import("../server/headless-run.ts")).runHeadlessSociety;
  if (!root.trim()) throw Error("Expected the root of a trusted, installed checkout.");
  const entry = resolve(root, "packages/noopolis/server/headless-run.ts");
  const api: unknown = await import(pathToFileURL(entry).href);
  if (!objectRow(api) || typeof api.runHeadlessSociety !== "function") throw Error("Missing headless runner.");
  return api.runHeadlessSociety as typeof import("../server/headless-run.ts").runHeadlessSociety;
}

async function replay() {
  const string = { type: "string" } as const;
  const { positionals: [run, target, ...extra], values } = parseArgs({ allowPositionals: true, options: {
    offers: { type: "boolean" }, destination: string, sample: { type: "boolean" }, "engine-root": string, ticks: string, "start-minute": string, "beat-ticks": string, "llm-agents": string, "history-wakes": string, "council-mode": string,
    "mind-preset": string, psyche: string, deliberation: string, "sim-latency-ms": string,
  } });
  if (!run || !target || extra.length) throw Error("Usage: pnpm eval:replay RUN PROJECT [--ticks N] [--sample] [--offers [--destination ROOM]] [--engine-root CHECKOUT] [original mind and clock options]");
  const { "engine-root": engine, offers, destination, sample, ...settings } = values;
  if (destination !== undefined && (!offers || !destination.trim())) throw Error("Use --destination ROOM with --offers.");
  const args = parseRunArgs([target, "--structured-actions", "--endpoint", offlineEndpoint, "--model", "replay",
    ...Object.entries(settings).flatMap(([k, v]) => ["--" + k, v])]);
  const source = await replaySource(run, args.ticks);
  const endpoint = recordedEndpoint(source.worldEvents, source.seed, source.model, source.temperature ?? 0.55);
  const scratch = await mkdtemp(join(tmpdir(), "noopolis-replay-"));
  const original = globalThis.fetch;
  try {
    globalThis.fetch = endpoint.send;
    const runHeadlessSociety = await runner(engine);
    const outDir = join(scratch, "reconstruction");
    await runHeadlessSociety({ ...args, seed: source.seed, simSecondsPerTick: source.step, simLatencyMs: args.simLatencyMs ?? 0,
      ticks: source.ticks, outDir, model: { kind: "endpoint", baseUrl: offlineEndpoint, apiKey: "", model: source.model,
        structuredActions: true, ...(source.temperature !== undefined && { actionTemperature: source.temperature }) } });
    const decisions = endpoint.verify();
    const evidence = await checkReplay(source, outDir);
    return { ...evidence, ...decisions,
      ...(offers && { offers: decisionOffers(source.worldEvents, source.step, source.ticks, endpoint.choices(), destination) }),
      ...(sample && { selection: decisionSample(source.worldEvents, source.step, source.ticks, endpoint.candidates()) }) };
  } catch (err) {
    throw endpoint.error() ?? err;
  } finally {
    globalThis.fetch = original;
    endpoint.close();
    await rm(scratch, { force: true, recursive: true });
  }
}

try {
  process.stdout.write(JSON.stringify(await replay()) + "\n");
} catch (err) {
  process.stderr.write((err instanceof Error ? err.message : "Cannot replay this capture.") + "\n");
  process.exitCode = 1;
}
