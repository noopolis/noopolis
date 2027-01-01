// Drive the preview world and its minds with one virtual clock. A turn must finish before the next frame.
import { checkedTemperature } from "./action-temperature.ts";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { liveChecks, openDesign } from "@noopolis/builder/export";
import {
  boardingLines, createEncounterTracker, encounterMetersPerUnit, isBodyAct, liveSessionFiles, MAX_WORLD_TICKS, placeBuildings, sessionInput, travelReceipts,
  type BodyAct, type LiveSession, type LiveStep, type SessionInput,
} from "@noopolis/builder/live";
import { registryDocument } from "@noopolis/builder/presets";
import {
  headlessSocietyInput, loadMindModule, pageMarks, resetMemoryBanks, societyModule, startSociety,
  type CouncilMode, type MindConfigInput, type RunModel, type SocietyEvent, type SocietyModule, type WorldObservation,
} from "@noopolis/builder/society";
import { householdActivity, householdSleep } from "@noopolis/builder/worlds";
import {
  agentBody, homeRoomForArea, openPlanHome, placeSetup, civicMoment, civicRoles, civicView, clockTime, compileProject, createLedgerMeasureReducer, groupMeetings, isStationary,
  ruleSentence, validateSociety, type MeasureFrameInput, type Society,
} from "@noopolis/model";
import { hydrateWorldSidecars, readContained } from "@noopolis/model/folder";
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
  personalReplay?: boolean;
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
    key: choice.apiKey ?? process.env["SUBSCRIPTIONS_PROXY_KEY"] ?? process.env["OPENAI_API_KEY"] ?? "",
    headers: { "X-Caller": options.caller ?? process.env["NOOPOLIS_CALLER"] ?? "noopolis" },
    historyWakes: options.historyWakes ?? 16,
    ...(choice.structuredActions && { structuredActions: { seed,
      ...(choice.actionTemperature !== undefined && { temperature: choice.actionTemperature }) } }),
    ...(options.providerWaitSec && { providerWait: { limitMs: options.providerWaitSec * 1000, reservedMs: 0, untilMs: 0,
      ...(options.onProviderWait && { onWait: options.onProviderWait }) } }),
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
    && (options.mindConfig?.personal || agentBody(project, person) !== "mechanical" || (person.mind.rules ?? "deterministic") === "stochastic"))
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
function observations(project: Society, input: SessionInput, asleep: ReturnType<typeof householdSleep>): (step: LiveStep) => WorldObservation {
  const activityOf = householdActivity(project), autonomous = mindIds(project);
  const transit = boardingLines(input);
  const tracker = createEncounterTracker(project, undefined, input.places);
  const buildings = placeBuildings(project, input.places);
  const hasCivic = project.civics || groupMeetings(project).length > 0;
  const roles = civicRoles(project);
  return ({ frame, sample, actResults }) => {
    const travel = travelReceipts(actResults);
    const moment = civicMoment(input.settings.startMinute + frame.tick * (input.minutesPerTick ?? 1 / 60));
    const local = frame.daylight?.minute ?? sample.variables.local_minute ?? input.settings.startMinute + sample.sim_time / 60;
    const minute = Math.floor(local % 1440);
    const stops = new Map(frame.vehicles?.map((vehicle) => [vehicle.id, vehicle.stop]));
    const sleepingIds = new Set(frame.agents.filter(a => (a.place || !a.to) && asleep(a.id, a.place, local)).map(a => a.id));
    const encounters = tracker.detect(frame.agents, sleepingIds, frame.tick);
    const agents = frame.agents.map(({ id, place, from, to, progress, at, awaitingEntry, service, vehicleId, board, stage }) => {
      const moving = place === undefined && to !== undefined;
      const sleeping = sleepingIds.has(id), near = encounters.get(id);
      const activity = !moving && !sleeping && !autonomous.has(id) ? activityOf(id, place, local) : undefined;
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
    return { tick: frame.tick, ...(travel.length && { travel }), time: clockTime(minute), day: moment.day, minute, simSecondsPerTick: simSec, simTimeSec, agents, transit, ...(Object.keys(buildings).length && { buildings }), ...(weather && { weather }), ...(civic && { civic }) };
  };
}

const mindIds = (project: Society) => new Set(project.people.filter(p => agentBody(project, p) === "llm").map(p => p.id));
const ROOM_OF_ACTIVITY: Readonly<Record<string, string>> = {
  sleep: "bedroom", nap: "bedroom", bedroom: "bedroom", read: "bedroom", bath: "bathroom", kitchen: "kitchen", cook: "kitchen",
  work: "kitchen", eat: "kitchen", stove: "kitchen", fridge: "kitchen", sink: "kitchen", tinker: "kitchen",
};

/** What each body is doing indoors, for the recorded frames: a mind's own room, act and sleep first, its household's day otherwise. */
export function indoorRecorder(project: Society) {
  const metersPerWorldUnit = encounterMetersPerUnit(project);
  const dayActivity = householdActivity(project), daySleep = householdSleep(project), autonomous = mindIds(project);
  const homes = new Set(project.teams.filter((team) => team.groupType === "Household").map((team) => team.id));
  const studios = new Set(project.teams.filter(t => homes.has(t.id) && openPlanHome(placeSetup(t.bundles ?? []))).map(t => t.id));
  const rooms = new Map<string, { place: string; room: string }>(), sleeping = new Map<string, boolean>();
  const acts = new Map<string, { place: string; room: string; activity: string; untilSec: number; taskId: string }>();
  let nowSec = 0;
  // The household supplies an initial condition. Later observation and
  // recording must agree with the resident's own sleep and wake events.
  const sleepAt: typeof daySleep = (id, place, minute) => sleeping.get(id) ?? daySleep(id, place, minute);
  return {
    observations: (input: SessionInput) => observations(project, input, sleepAt),
    at(simTimeSec: number): void { nowSec = simTimeSec; },
    note(event: SocietyEvent): void {
      if (event.kind === "spot") {
        rooms.set(event.agent, event);
        if (acts.get(event.agent)?.room !== event.room) acts.delete(event.agent);
      } else if (event.kind === "sleep") {
        sleeping.set(event.agent, event.asleep);
        if (event.asleep) { rooms.delete(event.agent); acts.delete(event.agent); }
      } else if (event.kind === "home-action") {
        if (!event.durationSec) { acts.delete(event.agent); return; }
        const { place, room } = event;
        // A shelf or a work desk outside a home is not a room. The body stays where it walked.
        if (room) rooms.set(event.agent, { place, room });
        acts.set(event.agent, { place, room, taskId: event.taskId, activity: (event.action + " " + event.prop).trim(), untilSec: nowSec + event.durationSec });
      }
    },
    /** The frame with `room`, `sleeping` and `activity` on every agent; null where a body on the move has none. */
    frame(frame: LiveStep["frame"], minute: number) {
      return {
        ...frame, metersPerWorldUnit,
        agents: frame.agents.map((agent) => {
          const { id, place } = agent;
          if (place === undefined) return { ...agent, room: null, sleeping: false, activity: agent.to === undefined ? null : "walking" };
          const asleep = sleepAt(id, place, minute);
          const own = rooms.get(id), act = acts.get(id), routine = homes.has(place) && !autonomous.has(id) ? dayActivity(id, place, minute) : undefined;
          const zone = asleep ? "bedroom" : own?.place === place ? own.room : routine ? ROOM_OF_ACTIVITY[routine] ?? "living room" : null;
          const room = homeRoomForArea(zone ?? undefined, studios.has(place)) ?? null;
          const doing = act?.place === place && act.untilSec > nowSec ? act.activity : null;
          return { ...agent, room, ...(zone && room !== zone && { zone }), sleeping: asleep, ...(doing && act && { taskId: act.taskId }), activity: asleep ? "sleep" : doing ?? (sleeping.has(id) ? null : routine ?? null) };
        }),
      };
    },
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
  const simLatencyMs = options.simLatencyMs ?? Number(process.env["NOOPOLIS_SIM_LATENCY_MS"] ?? 0);
  if (!Number.isSafeInteger(simLatencyMs) || simLatencyMs < 0) throw Error("Expected a whole number of milliseconds for simLatencyMs");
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
      ...spec, captureTraining: options.includePrivate ?? false, models, narrator: model, local: null, marks: pageMarks(), seed, beatMs: 0, councilMode,
      ...(options.mindConfig && { mindConfig: options.mindConfig }), personalReplay: !!options.personalReplay,
      post(event) {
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
