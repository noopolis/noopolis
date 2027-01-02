// Run as a dedicated process. Never route a replay to a provider or keep a
// synthetic capture in the study directory. Print counts only after checking.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseRunArgs } from "../bin/noopolis.ts";
import { checkRule, recordedRules, objectRow, offlineEndpoint, recordedEndpoint, silentEndpoint } from "./recorded-endpoint.ts";
import { checkReplay, replaySource } from "./replay-check.ts";

// Only the person running the command can select an installed checkout.
// Never resolve executable code from the manifest or project.
export async function runner(root: string | undefined, requestPolicy?: string) {
  if (root === undefined) return (await import("../server/headless-run.ts")).runHeadlessSociety;
  if (!root.trim()) throw Error("Expected the root of a trusted, installed checkout.");
  const entry = resolve(root, "packages/noopolis/server/headless-run.ts");
  const api: unknown = await import(pathToFileURL(entry).href);
  if (!objectRow(api) || typeof api.runHeadlessSociety !== "function") throw Error("Missing headless runner.");
  if (requestPolicy && api.observationPolicy !== requestPolicy) throw Error("This checkout cannot record the requested scheduling policy.");
  return api.runHeadlessSociety as typeof import("../server/headless-run.ts").runHeadlessSociety;
}

export const textFlag = { type: "string" } as const;
export const replayFlags = {
  "engine-root": textFlag, ticks: textFlag, "start-minute": textFlag, "beat-ticks": textFlag, "llm-agents": textFlag,
  "history-wakes": textFlag, "council-mode": textFlag, "mind-preset": textFlag, psyche: textFlag, deliberation: textFlag, "personal-choice": textFlag, "personal-expression": textFlag, "sim-latency-ms": textFlag,
};

// Keep request bodies in this process only. Wait for both independent byte
// checks and restoration of fetch before using any alternate responses.
export async function reconstruct(run: string, target: string, engine: string | undefined,
  settings: Record<string, string>, collect = false) {
  const requests = new Map<number, Record<string, unknown>>();
  const capture = collect ? (index: number, body: Record<string, unknown>) => { requests.set(index, body); } : undefined;
  const args = parseRunArgs([target, "--structured-actions", "--endpoint", offlineEndpoint, "--model", "replay",
    ...Object.entries(settings).flatMap(([k, v]) => ["--" + k, v])]);
  const source = await replaySource(run, args.ticks);
  const projects = source.worldEvents.filter(row=>row.kind==="personal-project");
  if (projects.length && args.mindConfig?.personal) {
    args.mindConfig.personal.goals = "local";
    args.personalGoalTape = projects;
  }
  const mornings = source.worldEvents.filter(row=>row.kind==="personal-morning");
  if (mornings.length>1) throw Error("Multiple morning records.");
  if (mornings.length) args.personalMorning=mornings[0]!.morning;
  const lives = source.worldEvents.filter(row=>row.kind==="personal-life");
  if (lives.length) args.personalLives = lives;
  // The voice sheets of the recording word the replay. No file beside the scene is read.
  const voices = source.worldEvents.filter(row=>row.kind==="personal-voice");
  if (voices.length) args.personalVoices = voices;
  // Another checkout brings its own rule.
  const rules=engine===undefined ? recordedRules(source.worldEvents) : undefined;
  checkRule(source.worldEvents,engine!==undefined ? null : rules ? "personal-v"+rules : undefined);
  if (rules) args.recordedRules=rules;
  const endpoint = source.offline ? silentEndpoint(source.worldEvents) : recordedEndpoint(source.worldEvents, source.seed, source.model, source.temperature ?? 0.55, 20_000, capture, source.openWords);
  const scratch = await mkdtemp(join(tmpdir(), "noopolis-replay-"));
  const original = globalThis.fetch;
  try {
    globalThis.fetch = endpoint.send;
    const runHeadlessSociety = await runner(engine, source.requestPolicy);
    const outDir = join(scratch, "reconstruction");
    await runHeadlessSociety({ ...args, ...(source.requestPolicy && { requestPolicy: source.requestPolicy }), seed: source.seed, simSecondsPerTick: source.step, simLatencyMs: args.simLatencyMs ?? 0,
      ticks: source.ticks, outDir, ...(args.mindConfig?.personal && { personalReplay: true }), model: source.offline ? { kind: "test" } : { kind: "endpoint", baseUrl: offlineEndpoint, apiKey: "", model: source.model,
        structuredActions: true, ...(source.temperature !== undefined && { actionTemperature: source.temperature }) } });
    const decisions = endpoint.verify();
    const evidence = await checkReplay(source, outDir);
    return { evidence: { ...evidence, ...decisions }, source, requests, choices: endpoint.choices(), candidates: endpoint.candidates() };
  } catch (err) {
    throw endpoint.error() ?? err;
  } finally {
    globalThis.fetch = original;
    endpoint.close();
    await rm(scratch, { force: true, recursive: true });
  }
}
