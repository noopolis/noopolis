// Drive the preview world and its minds with one virtual clock. A turn must finish before the next frame.
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { liveChecks, openDesign } from "@noopolis/builder/export";
import {
  boardingLines, createEncounterTracker, isBodyAct, liveSessionFiles, MAX_WORLD_TICKS, placeBuildings, sessionInput,
  type LiveSession, type LiveStep, type SessionInput,
} from "@noopolis/builder/live";
import { registryDocument } from "@noopolis/builder/presets";
import {
  headlessSocietyInput, loadMindModule, pageMarks, resetMemoryBanks, societyModule, startSociety,
  type CouncilMode, type MindConfigInput, type RunModel, type SocietyModule, type WorldObservation,
} from "@noopolis/builder/society";
import { householdActivity, householdSleep } from "@noopolis/builder/worlds";
import {
  agentBody, civicMoment, civicRoles, civicView, clockTime, compileProject, createLedgerMeasureReducer, groupMeetings, isStationary,
  ruleSentence, validateSociety, type MeasureFrameInput, type Society,
} from "@noopolis/model";
import { hydrateWorldSidecars, readContained } from "@noopolis/model/folder";
import { RUNS_RELATIVE_DIR } from "./composed-replay.ts";
import { formatWorldFrameLine } from "./composed-staging.ts";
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
}

export interface HeadlessOptions {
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
  caller?: string;
  historyWakes?: number;
  model: { kind: "test" } | { kind: "endpoint"; baseUrl: string; model: string; apiKey?: string };
  includePrivate?: boolean;
}

const runModel = (choice: HeadlessOptions["model"], options: Pick<HeadlessOptions, "caller" | "historyWakes">): RunModel => choice.kind === "test"
  ? { source: "test", ref: "faux/faux-1", provider: "faux", model: "faux-1" }
  : {
    source: "endpoint", ref: "endpoint/" + choice.model, provider: "endpoint", model: choice.model, baseUrl: choice.baseUrl,
    key: choice.apiKey ?? process.env["SUBSCRIPTIONS_PROXY_KEY"] ?? process.env["OPENAI_API_KEY"] ?? "",
    headers: { "X-Caller": options.caller ?? process.env["NOOPOLIS_CALLER"] ?? "noopolis" },
    historyWakes: options.historyWakes ?? 16,
  };

async function design(target: string): Promise<{ project: Society; root: string }> {
  const root = path.resolve(target);
  const local = await stat(root).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (!local && /^[a-z-]+\/[\w.-]+$/u.test(target)) return { project: validateSociety(registryDocument(target)), root: process.cwd() };
  const bytes = await readContained(root, "noopolis.json", 20 * 1024 * 1024);
  if (!bytes) throw Error("Missing noopolis.json in " + root);
  const project = await openDesign(new File([bytes.toString("utf8")], "noopolis.json"));
  if (project.worldFiles) await hydrateWorldSidecars(root, "noopolis.json", project.worldFiles, { required: true });
  return { project, root };
}

function compile(project: Society, options: HeadlessOptions, seed: string) {
  const agents = project.people.filter((person) => person.mind && !isStationary(person)
    && (agentBody(project, person) !== "mechanical" || (person.mind.rules ?? "deterministic") === "stochastic"))
    .map((person) => person.id).sort();
  const liveSession = { ...project.liveSession, ...(agents.length && { agents }) };
  const seconds = options.simSecondsPerTick ?? (options.days !== undefined ? 60 : undefined);
  if (seconds !== undefined) liveSession.simSecondsPerTick = seconds;
  if (options.startMinute !== undefined) liveSession.startMinute = options.startMinute;
  if (options.ticks !== undefined) liveSession.ticks = options.ticks;
  const compiled = compileProject({ ...project, liveSession }, liveSessionFiles);
  const settings = compiled["live-session.json"];
  if (typeof settings !== "string") throw Error("This design has no live session.");
  const input = sessionInput(compiled);
  const simSecondsPerTick = (input.minutesPerTick ?? 1 / 60) * 60;
  const totalTicks = options.ticks ?? Math.ceil((options.days ?? 1) * 86400 / simSecondsPerTick);
  if (!Number.isSafeInteger(totalTicks) || totalTicks < 1 || totalTicks > MAX_WORLD_TICKS)
    throw Error("Use a session length of 1 to " + MAX_WORLD_TICKS + " ticks.");
  input.seed = seed;
  input.settings.ticks = totalTicks;
  delete input.settings.passTicks;
  return { settings, input, simSecondsPerTick, totalTicks };
}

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

/** Same clock, rooms, transit and rules the workbench sends to the mind worker. */
function observations(project: Society, input: SessionInput): (step: LiveStep) => WorldObservation {
  const asleep = householdSleep(project), activityOf = householdActivity(project);
  const transit = boardingLines(input);
  const tracker = createEncounterTracker(project, 1, input.places);
  const buildings = placeBuildings(project, input.places);
  const hasCivic = project.civics || groupMeetings(project).length > 0;
  const roles = civicRoles(project);
  return ({ frame, sample }) => {
    const moment = civicMoment(input.settings.startMinute + frame.tick * (input.minutesPerTick ?? 1 / 60));
    const local = frame.daylight?.minute ?? sample.variables.local_minute ?? input.settings.startMinute + sample.sim_time / 60;
    const minute = Math.floor(local % 1440);
    const stops = new Map(frame.vehicles?.map((vehicle) => [vehicle.id, vehicle.stop]));
    const sleepingIds = new Set(frame.agents.filter(a => (a.place || !a.to) && asleep(a.id, a.place, local)).map(a => a.id));
    const encounters = tracker.detect(frame.agents, sleepingIds, frame.tick);
    const agents = frame.agents.map(({ id, place, from, to, progress, at, awaitingEntry, service, vehicleId, board, stage }) => {
      const moving = place === undefined && to !== undefined;
      const sleeping = sleepingIds.has(id), near = encounters.get(id);
      const activity = !moving && !sleeping ? activityOf(id, place, local) : undefined;
      return {
        id, moving, nearby: near ?? [], ...(sleeping && { sleeping: true }),
        ...(at?.[1] !== undefined && { y: Math.round(at[1] * 100) / 100 }),
        ...(activity && !["day", "living", "kitchen", "bedroom"].includes(activity) && { activity }),
        ...(place !== undefined && { place }), ...(from !== undefined && { from }), ...(to !== undefined && { to }),
        ...(progress !== undefined && { progress }), ...(awaitingEntry && { waiting: true }),
        ...(service && { riding: { line: service, board, stage, ...(vehicleId && { vehicle: vehicleId, stop: stops.get(vehicleId) }) } }),
      };
    });
    const sky = frame.weather;
    const weather = sky && { rain: sky.rain, wind: sky.wind, ...(sky.temperature !== undefined && { temperature: sky.temperature }) };
    const civic = hasCivic && civicView(project, moment, (rule) => ruleSentence(rule, roles));
    const simSec = Math.round((input.minutesPerTick ?? 1 / 60) * 60);
    const simTimeSec = Number.isFinite(sample.sim_time) ? input.settings.startMinute * 60 + sample.sim_time : (moment.day * 1440 + moment.minute) * 60;
    return { tick: frame.tick, time: clockTime(minute), day: moment.day, minute, simSecondsPerTick: simSec, simTimeSec, agents, transit, ...(Object.keys(buildings).length && { buildings }), ...(weather && { weather }), ...(civic && { civic }) };
  };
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
  const { project: rawProject, root } = await design(options.target);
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
  const { settings, input, simSecondsPerTick, totalTicks } = compile(project, options, seed);
  const model = runModel(options.model, options);
  const councilMode: CouncilMode = options.councilMode ?? (options.model.kind === "endpoint" ? "selective" : "always");
  const info = { projectId: project.id, seed, createdAt: new Date().toISOString(), simSecondsPerTick, model: { source: model.source, model: model.model } };
  const byPurpose: Record<string, number> = {};
  let callCount = 0, inputTokens = 0, outputTokens = 0, cacheReadTokens = 0, cacheWriteTokens = 0, totalMs = 0;
  const recorded = await recordRun(outDir, options.includePrivate ?? false, info, async (append) => {
    const session = await openSession(settings, input);
    const observe = observations(project, input);
    resetMemoryBanks();
    const base = societyModule({ ...await loadMindModule() });
    const mind: SocietyModule = { ...base, openBrowserMemory: (opts) => base.openBrowserMemory({ ...opts, ledger: "memory" }) };
    const spec = headlessSocietyInput(project);
    const models = Object.fromEntries(spec.agents.filter((agent) => agent.body === "llm" || agent.parts?.length).map((agent) => [agent.id, model]));
    const society = await startSociety(mind, {
      ...spec, models, narrator: model, local: null, marks: pageMarks(), seed, beatMs: 0, councilMode,
      ...(options.mindConfig && { mindConfig: options.mindConfig }),
      post(event) {
        if (event.kind !== "act" || !event.go || !event.agent) return;
        const act = { actor: event.agent, ...event.go };
        if (isBodyAct(act)) session.act?.([act]);
      },
    });
    let checkedCalls = 0;
    const measure = createLedgerMeasureReducer();
    try {
      for (let index = 0; index < totalTicks; index++) {
        const result = session.step();
        measure.ingestFrame(result.frame as unknown as MeasureFrameInput);
        await append(formatWorldFrameLine(result.frame.tick, result.frame));
        society.observe(observe(result));
        if (index > 0 && index % beatTicks === 0) society.step();
        await society.idle();
        // A provider failure can finish a turn without rejecting idle(). Never seal that as a successful run.
        for (;;) {
          const { entry: call } = society.record(checkedCalls, "calls");
          if (!call) break;
          checkedCalls++;
          callCount++;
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
            const status = typeof call.error === "string" && /^The endpoint answered (\d{3})/u.exec(call.error)?.[1];
            throw Error("Model call failed at tick " + result.frame.tick + (status ? " (HTTP " + status + ")" : ""));
          }
        }
        if (result.done) break;
      }
    } finally {
      society.stop();
    }
    const files = await society.files();
    const worldRecord = files.find((file) => file.path === "organization/raw/noopolis/world.jsonl");
    if (worldRecord) measure.ingestWorldEvents(worldRecord.text);
    files.push({ path: MEASURE_RECORD, text: JSON.stringify(measure.snapshot(), null, 2) + "\n" });
    if (options.includePrivate) {
      const privateFiles = society.privateCaptureFiles();
      const councilsFile = privateFiles.find((file) => file.path === "organization/private/noopolis/councils.jsonl");
      if (councilsFile) measure.ingestCouncils(councilsFile.text);
      const usageSummary: HeadlessUsageSummary = {
        calls: callCount, inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens,
        cacheHitRate: inputTokens > 0 ? Number((cacheReadTokens / inputTokens).toFixed(4)) : 0,
        totalMs: Math.round(totalMs), byPurpose,
      };
      files.push(
        ...privateFiles,
        { path: "organization/private/noopolis/measure-private.json", text: JSON.stringify(measure.snapshot(), null, 2) + "\n" },
        { path: USAGE_RECORD, text: JSON.stringify(usageSummary, null, 2) + "\n" },
      );
    }
    return files;
  });
  const usage: HeadlessUsageSummary = {
    calls: callCount, inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens,
    cacheHitRate: inputTokens > 0 ? Number((cacheReadTokens / inputTokens).toFixed(4)) : 0,
    totalMs: Math.round(totalMs), byPurpose,
  };
  return { ...recorded, usage };
}

// Mneme banks are module-scoped. Keep overlapping callers from resetting a running society's memory.
let pending = Promise.resolve();
export function runHeadlessSociety(options: HeadlessOptions) {
  const result = pending.then(() => execute(options));
  pending = result.then(() => undefined, () => undefined);
  return result;
}
