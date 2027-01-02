// Drive the preview world and its minds with one virtual clock. A turn must finish before the next frame.
import { initialGoals } from "./personal-goals.ts";
import { checkedTemperature } from "./action-temperature.ts";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { liveChecks } from "@noopolis/builder/export";
import { isBodyAct, type BodyAct, type LiveSession, type SessionInput } from "@noopolis/builder/live";
import { morningFile } from "./morning-file.ts";
export { indoorRecorder } from "@noopolis/builder/society";
import { compileSocietyClock, indoorRecorder, liveMorning,
  headlessSocietyInput, loadMindModule, pageMarks, resetMemoryBanks, societyModule, startSociety,
  type CouncilMode, type MindConfigInput, type RunModel, type SocietyModule,
} from "@noopolis/builder/society";
import { createLedgerMeasureReducer, type MeasureFrameInput, type Society } from "@noopolis/model";
import { readProject } from "./headless-design.ts";
import { RUNS_RELATIVE_DIR } from "./composed-replay.ts";
import { formatWorldFrameLine } from "./composed-staging.ts";
import { comparisonInputs } from "./interaction-setting.ts";
import { commandCoverage } from "./command-coverage.ts";
import { bodyResponses } from "./body-responses.ts";
import { runLedgers } from "./headless-ledger.ts";
import { recordRun } from "./headless-artifacts.ts";
export const MEASURE_RECORD = "organization/raw/noopolis/measure.json";
export const USAGE_RECORD = "organization/private/noopolis/usage-summary.json";
export interface HeadlessUsageSummary {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  cacheHitRate: number;
  totalMs: number;
  byPurpose: Record<string, number>;
  bodyResponses: ReturnType<typeof bodyResponses>["counts"];
  commandCoverage?: ReturnType<typeof commandCoverage>["counts"];
  /** The simulated latency per call and the ticks it held minds back, when a run asks for it. */
  latencyMs?: number;
  latencyTicks?: number;
  providerWaitMs?: number;
}
// The observer controls transport. Advertise support so it can reject an
// older checkout before starting a trial with indistinguishable settings.
export const observationPolicy = "serial-seeded-v1";
export interface HeadlessOptions {
  requestPolicy?: typeof observationPolicy;
  target: string;
  ticks?: number;
  days?: number;
  simSecondsPerTick?: number;
  startMinute?: number;
  llmAgents?: readonly string[];
  seed?: string;
  beatTicks?: number;
  outDir?: string;
  councilMode?: CouncilMode;
  mindConfig?: MindConfigInput;
  recordedRules?: import("@noopolis/builder/society").RecordedRules;
  personalLives?: readonly unknown[]; // Saved records of private lives, from an earlier run or a reader.
  /** Voice sheets of a recorded run. Without them a new run reads voices.json beside the scene, and a replay has none. */
  personalVoices?: readonly unknown[];
  personalMorning?: unknown;
  personalReplay?: boolean;
  personalGoalTape?: readonly unknown[];
  caller?: string;
  historyWakes?: number;
  /** Total extra wall-clock holds for 429/503 Retry-After responses. Off by default. */
  providerWaitSec?: number;
  onProviderWait?: (seconds: number) => void;
  model: { kind: "test" } | { kind: "endpoint"; baseUrl: string; model: string; apiKey?: string; structuredActions?: boolean; actionTemperature?: number };
  includePrivate?: boolean;
  /** Simulated time each model call takes, in milliseconds: the world moves on and the answer lands late, as in the
   * browser. 0 (the default) holds the clock. `NOOPOLIS_SIM_LATENCY_MS` sets it too. */
  simLatencyMs?: number;
}

const runModel = (choice: HeadlessOptions["model"], seed: string, options: Pick<HeadlessOptions, "caller" | "historyWakes" | "providerWaitSec" | "onProviderWait">): RunModel => choice.kind === "test"
  ? { source: "test", ref: "faux/faux-1", provider: "faux", model: "faux-1" }
  : {
    source: "endpoint", ref: "endpoint/" + choice.model, provider: "endpoint", model: choice.model, baseUrl: choice.baseUrl,
    key: choice.apiKey ?? process.env["NOOPOLIS_JUDGE_KEY"] ?? process.env["OPENAI_API_KEY"] ?? "",
    headers: { "X-Caller": options.caller ?? process.env["NOOPOLIS_CALLER"] ?? "noopolis" },
    historyWakes: options.historyWakes ?? 16,
    ...(choice.structuredActions && { structuredActions: { seed,
      ...(choice.actionTemperature !== undefined && { temperature: choice.actionTemperature }) } }),
    ...(options.providerWaitSec && { providerWait: { limitMs: options.providerWaitSec * 1000, reservedMs: 0, untilMs: 0,
      ...(options.onProviderWait && { onWait: options.onProviderWait }) } }),
  };
async function openSession(settings: string, input: SessionInput): Promise<LiveSession> {
  const source = liveChecks(settings)["preview/engine.mjs"];
  if (!source) throw Error("Missing preview engine.");
  const temp = await mkdtemp(path.join(tmpdir(), "noopolis-engine-"));
  try {
    const file = path.join(temp, "engine.mjs");
    await writeFile(file, source);
    const engine = await import(pathToFileURL(file).href) as { createSession(input: SessionInput): LiveSession };
    return engine.createSession(input);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

async function execute(options: HeadlessOptions) {
  if (options.ticks !== undefined && options.days !== undefined) throw Error("Choose either ticks or days.");
  for (const key of ["ticks", "days", "beatTicks", "simSecondsPerTick", "historyWakes"] as const) {
    const value = options[key];
    if (value !== undefined && (!Number.isSafeInteger(value) || value < 1)) throw Error("Expected a positive integer for " + key);
  }
  if (options.startMinute !== undefined && (!Number.isSafeInteger(options.startMinute) || options.startMinute < 0 || options.startMinute >= 1440)) {
    throw Error("Expected an integer in 0..1439 for startMinute");
  }
  const simLatencyMs = options.simLatencyMs ?? Number(process.env["NOOPOLIS_SIM_LATENCY_MS"] ?? 0);
  if (!Number.isSafeInteger(simLatencyMs) || simLatencyMs < 0) throw Error("Expected a whole number of milliseconds for simLatencyMs");
  const { project: rawProject, root, voices: savedVoices } = await readProject(options.target);
  const llmSet = options.llmAgents?.length ? new Set(options.llmAgents) : undefined;
  const project: Society = llmSet
    ? {
      ...rawProject,
      people: rawProject.people.map((person) => (llmSet.has("all") || llmSet.has(person.id)) && person.mind
        ? { ...person, mind: { ...person.mind, body: "llm" as const } }
        : person),
    }
    : rawProject;
  const seed = options.seed ?? project.id, beatTicks = options.beatTicks ?? 1;
  const outDir = path.resolve(options.outDir ?? path.join(root, RUNS_RELATIVE_DIR, randomUUID()));
  const { settings, input, simSecondsPerTick, totalTicks } = compileSocietyClock(project, options, seed);
  if (options.providerWaitSec !== undefined && (options.model.kind !== "endpoint" || !Number.isSafeInteger(options.providerWaitSec)
    || options.providerWaitSec < 1 || options.providerWaitSec > 86400)) throw Error("Expected a provider wait budget of 1..86400 seconds for an endpoint.");
  if (options.model.kind === "endpoint" && options.model.actionTemperature !== undefined)
    checkedTemperature(options.model.actionTemperature, options.model.structuredActions);
  const model = runModel(options.model, seed, options);
  const format = model.source === "endpoint" && model.structuredActions ? {
    actionFormat: "schema-v1",
    ...(options.requestPolicy && { requestPolicy: options.requestPolicy }),
    ...(model.structuredActions.temperature !== undefined && { actionTemperature: model.structuredActions.temperature }),
  } : {};
  const waitStats = () => model.source === "endpoint" && model.providerWait?.reservedMs ? { providerWaitMs: model.providerWait.reservedMs } : {};
  const councilMode: CouncilMode = options.councilMode ?? (options.model.kind === "endpoint" ? "selective" : "always");
  const comparison = comparisonInputs(project, { ...format, startMinute: input.settings.startMinute, beatTicks, councilMode, simLatencyMs,
    ...(options.model.kind === "endpoint" && { historyWakes: options.historyWakes ?? 16 }), mindConfig: options.mindConfig ?? {} });
  const info = { comparison, projectId: project.id, seed, createdAt: new Date().toISOString(), simSecondsPerTick, model: { source: model.source, model: model.model, ...format } };
  const byPurpose: Record<string, number> = {}, replies = bodyResponses();
  const commands = "actionFormat" in format ? commandCoverage() : undefined;
  let callCount = 0, inputTokens = 0, outputTokens = 0, cacheReadTokens = 0, cacheWriteTokens = 0, totalMs = 0, latencyTicks = 0;
  const usage = (): HeadlessUsageSummary => ({
    ...waitStats(), calls: callCount, inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens,
    cacheHitRate: inputTokens > 0 ? Number((cacheReadTokens / inputTokens).toFixed(4)) : 0,
    ...(commands && { commandCoverage: commands.counts }),
    totalMs: Math.round(totalMs), byPurpose, bodyResponses: replies.counts, ...(simLatencyMs > 0 && { latencyMs: simLatencyMs, latencyTicks }),
  });
  const recorded = await recordRun(outDir, options.includePrivate ?? false, info, async (append, emit) => {
    const session = await openSession(settings, input);
    const indoors = indoorRecorder(project), observe = indoors.observations(input);
    // Bodies act on an answer only once it has arrived.
    let waiting: { due: number; act: BodyAct }[] = [], tick = 0, busyUntil = 0;
    resetMemoryBanks();
    const base = societyModule({ ...await loadMindModule() });
    const ledgerFor = runLedgers();
    const mind: SocietyModule = { ...base, openBrowserMemory: (opts) => base.openBrowserMemory({ ...opts, ledger: "memory", ledgerFor }) };
    const spec = headlessSocietyInput(project);
    const models = Object.fromEntries(spec.agents.filter((agent) => options.mindConfig?.personal || agent.body === "llm" || agent.parts?.length).map((agent) => [agent.id, model]));
    const society = await startSociety(mind, {
      ...(options.mindConfig?.personal?.goals === "local" && await initialGoals(spec.agents, options)),
      liveMorning, morning:{project,startMinute:input.settings.startMinute,open:openSession,saved:options.personalMorning,
        ...(!options.personalReplay && path.resolve(options.target)===root && morningFile(root))},
      ...spec, captureTraining: options.includePrivate ?? false, models, narrator: model, local: null, marks: pageMarks(), seed, beatMs: 0, councilMode,
      ...(options.mindConfig && { mindConfig: options.mindConfig }), personalReplay: !!options.personalReplay,
      ...(options.personalLives && {personalLives:options.personalLives}),
      ...(options.recordedRules && {recordedRules:options.recordedRules}),
      ...((options.personalVoices ?? (!options.personalReplay && savedVoices)) && { personalVoices: options.personalVoices ?? savedVoices! }),
      post(event) {
        if(event.kind==="state" && event.note.startsWith("No matching morning")) console.warn(event.note);
        indoors.note(event);
        if (event.kind !== "act" || !event.go || !event.agent) return;
        const act = { actor: event.agent, ...event.go };
        if (!isBodyAct(act)) return;
        if (simLatencyMs) waiting.push({ due: tick, act });
        else session.act?.([act]);
      },
    });
    let checkedCalls = 0, checkedWorld = 0;
    const measure = createLedgerMeasureReducer();
    try {
      const paced = options.mindConfig?.personal?.mode === "words" && !options.personalReplay;
      const epoch = performance.now();
      for (let index = 0; index < totalTicks; index++) {
        const delay = paced ? epoch + index * simSecondsPerTick * 1000 - performance.now() : 0;
        if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
        tick = index;
        const due = waiting.filter((entry) => entry.due <= index).map((entry) => entry.act);
        waiting = waiting.filter((entry) => entry.due > index);
        if (due.length) session.act?.(due);
        const result = session.step(), seen = observe(result), callsBefore = callCount;
        measure.ingestFrame(result.frame as unknown as MeasureFrameInput);
        indoors.at(seen.simTimeSec ?? 0);
        society.observe(seen);
        if (index > 0 && index % beatTicks === 0 && index >= busyUntil) society.step();
        await society.idle(result.done || index + 1 === totalTicks);
        // A provider failure can finish a turn without rejecting idle(). Never seal that as a successful run.
        for (;;) {
          const { entry: call } = society.record(checkedCalls, "calls");
          if (!call) break;
          checkedCalls++;
          callCount++;
          replies.observe(call);
          commands?.observe(call);
          const purpose = typeof call.purpose === "string" ? call.purpose : "unknown";
          byPurpose[purpose] = (byPurpose[purpose] ?? 0) + 1;
          if (typeof call.ms === "number" && Number.isFinite(call.ms)) totalMs += call.ms;
          const tok = call.tokens as { input?: unknown; output?: unknown; cacheRead?: unknown; cacheWrite?: unknown } | undefined;
          if (tok && typeof tok === "object") {
            if (typeof tok.input === "number") inputTokens += tok.input;
            if (typeof tok.output === "number") outputTokens += tok.output;
            if (typeof tok.cacheRead === "number") cacheReadTokens += tok.cacheRead;
            if (typeof tok.cacheWrite === "number") cacheWriteTokens += tok.cacheWrite;
          }
          if (call.stop === "error" || call.stop === "aborted" || call.error) {
            const match = typeof call.error === "string" ? /^The endpoint answered (\d{3})(?: \(retry after (\d+)s\))?/u.exec(call.error) : null;
            const status = match ? " (HTTP " + match[1] + (match[2] ? ", retry after " + match[2] + "s" : "") + ")" : "";
            throw Error("Model call failed at tick " + result.frame.tick + status);
          }
        }
        if (commands) {
          for (;;) {
            const { entry } = society.record(checkedWorld);
            if (!entry) break;
            commands.record(entry);
            checkedWorld++;
          }
          commands.finishTick();
        }
        // Recorded once the tick's minds have settled, so tick 0 already shows who is asleep and in which room.
        await append(formatWorldFrameLine(result.frame.tick, indoors.frame(result.frame, seen.minute)));
        if (simLatencyMs && callCount > callsBefore) {
          // Minds think side by side, so one round costs one call's latency.
          const late = Math.ceil(simLatencyMs / 1000 / simSecondsPerTick);
          busyUntil = index + late;
          latencyTicks += late;
          for (const entry of waiting) if (entry.due === index) entry.due = busyUntil;
        }
        if (result.done) break;
      }
    } finally {
      society.stop();
    }
    const files = await society.files(emit);
    const worldRecord = files.find((file) => file.path === "organization/raw/noopolis/world.jsonl");
    if (worldRecord) measure.ingestWorldEvents(worldRecord.text);
    files.push({ path: MEASURE_RECORD, text: JSON.stringify(measure.snapshot(), null, 2) + "\n" });
    if (options.includePrivate) {
      const privateFiles = society.privateCaptureFiles();
      const councilsFile = privateFiles.find((file) => file.path === "organization/private/noopolis/councils.jsonl");
      if (councilsFile) measure.ingestCouncils(councilsFile.text);
      files.push(
        ...privateFiles,
        { path: "organization/private/noopolis/measure-private.json", text: JSON.stringify(measure.snapshot(), null, 2) + "\n" },
        { path: USAGE_RECORD, text: JSON.stringify(usage(), null, 2) + "\n" },
      );
    }
    return files;
  });
  return { ...recorded, usage: usage() };
}

// Mneme banks are module-scoped. Keep overlapping callers from resetting a running society's memory.
let pending = Promise.resolve();
export function runHeadlessSociety(options: HeadlessOptions) {
  const result = pending.then(() => execute(options));
  pending = result.then(() => undefined, () => undefined);
  return result;
}
