// What the live dock reads from the world worker: its replies, the session input of a design, the
// activity log lines of a frame and the clock and sky captions.
import { strFromU8, unzipSync } from "fflate";
import { readPublicTransport, type RoadChange, type Society } from "@noopolis/model";
import { parse } from "yaml";
import { saveDownload } from "../../simulation/export/index.ts";
import { openWorldWorker, prepareLoadedSession, RUN_PLAYBACK, sessionLength, type AppliedActs, type LiveFrame, type SessionInput, type SimEvent } from "../../simulation/live/index.ts";
import { createMentionResolver, feedText, isMentionPart, timeText, weatherText, type ActResult, type FeedPart, type FrameReply, type RunFile, type WorkerMessage } from "../shared/index.ts";

export type { ActResult, FrameReply, WorkerMessage };
export { timeText, weatherText };

// Everything the worker posts back: frames, road edits, recording chunks and failures.
export type WorkerReply =
  | FrameReply
  | { type: "seek-progress"; tick: number; targetTick: number; localMinute: number | undefined; frame?: LiveFrame & { localMinute?: number }; events?: SimEvent[] }
  | { type: "road-changed"; change: RoadChange; closedRoads: string[]; nextPass: boolean }
  | { type: "road-error"; id: string; message: string }
  | { type: "error"; message: string }
  | { type: "applied-acts"; acts: AppliedActs[] }
  | { type: "bytes"; bytes: Uint8Array }
  | { type: "complete" };

// The worker's replies are messages it built itself, so their shape is known.
export const replyOf = (event: MessageEvent): WorkerReply => event.data as WorkerReply;

export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export { hasSession, type PreparedInput } from "../../simulation/live/index.ts";
export const inputFor = prepareLoadedSession;

export interface LogLine {
  tick: number;
  time?: string | undefined;
  actorId?: string | undefined;
  actorName?: string | undefined;
  /** A line about a member of the crowd (drivers, commuters), not one of the cast. */
  crowd?: true;
  text: string;
  parts: readonly FeedPart[];
}

/** The Feed's lines, the latest `cap` about the cast and the latest `cap` about the crowd, so the crowd never pushes the cast out. */
export function keepFeed(lines: readonly LogLine[], cap = 80): LogLine[] {
  let cast = 0, crowd = 0;
  const kept: LogLine[] = [];
  for (let at = lines.length - 1; at >= 0; at--) {
    const line = lines[at]!;
    if (line.crowd ? crowd++ < cap : cast++ < cap) kept.push(line);
  }
  return kept.reverse();
}

// The rules of a world that do nothing but send people on their way (a routine's trips): the Feed tells those moves
// by who left and arrived, so the rule firing is no line of its own.
const movingRules = new WeakMap<SessionInput, ReadonlySet<string>>();
function movingRulesOf(input: SessionInput): ReadonlySet<string> {
  let rules = movingRules.get(input);
  if (!rules) {
    let declared: Record<string, { do?: { action?: string }[] }> = {};
    try { declared = (parse(input.world) as { rules?: typeof declared } | null)?.rules ?? {}; } catch { declared = {}; }
    rules = new Set(Object.entries(declared).filter(([, rule]) => rule.do?.length && rule.do.every((step) => step.action === "move")).map(([id]) => id));
    movingRules.set(input, rules);
  }
  return rules;
}

/** Where the session stands: "Tick 12 of 30", or "Tick 12" while it runs until paused or reset. */
export function tickCaption(tick: number, settings: SessionInput["settings"]): string {
  const length = sessionLength(settings);
  return "Tick " + (tick + 1).toLocaleString("en") + (length === undefined ? "" : " of " + length.toLocaleString("en"));
}

export function frameTime(data: FrameReply, input: SessionInput): string | undefined {
  const minute = data.localMinute ?? (Number.isFinite(data.simTime) ? input.settings.startMinute + data.simTime / 60 : undefined);
  return minute !== undefined ? timeText(minute) : undefined;
}

function lineFromParts(tick: number, time: string | undefined, parts: readonly FeedPart[], actor?: FeedPart): LogLine {
  const mention = actor && isMentionPart(actor) ? actor : undefined;
  return {
    tick,
    time,
    ...(mention ? { actorId: mention.id, actorName: mention.label } : {}),
    ...(mention?.kind === "crowd" && { crowd: true as const }),
    text: feedText(parts),
    parts,
  };
}

export function eventLines(data: FrameReply, project: Society, input: SessionInput): LogLine[] {
  const liveAgentIds = new Set(data.frame.agents.map((agent) => agent.id));
  const resolver = createMentionResolver(project, {
    places: input.places,
    anchors: input.settings.anchors,
    unmapped: input.settings.unmapped,
    cohortIds: input.cohortIds,
    liveAgentIds,
  });
  const time = frameTime(data, input);
  const tick = data.frame.tick;
  const lines: LogLine[] = [];

  for (const m of data.messages) {
    const actor = resolver.resolveActor(m.from) ?? String(m.from);
    const suffix = m.status === "delivered" ? " · " + m.text : " · Message refused (" + m.reason + ")";
    lines.push(lineFromParts(tick, time, [actor, suffix], actor));
  }
  for (const e of data.events) {
    if (e.kind === "presence.left" || e.kind === "presence.arrived") {
      const actor = resolver.resolveActor(e.actor) ?? String(e.actor);
      const placeId = e.target ?? e.payload.place;
      const destination = resolver.resolvePlace(placeId) ?? String(placeId);
      const verb = e.kind === "presence.left" ? " left " : " arrived at ";
      lines.push(lineFromParts(tick, time, [actor, verb, destination], actor));
    } else if (e.kind === "navigation.closed" || e.kind === "navigation.opened") {
      const text = (input.settings.roadLabels?.[e.target ?? ""] || e.target) + (e.kind === "navigation.closed" ? " closed" : " reopened");
      lines.push(lineFromParts(tick, time, [text]));
    } else if (e.kind === "world.dm" || e.kind === "world.message") {
      const body = String(payloadText(e.payload, "content") || payloadText(e.payload, "value") || "");
      const actor = e.actor && e.actor !== "@world" ? resolver.resolveTarget(e.actor) : undefined;
      const target = resolver.resolveTarget(e.target);
      const parts: FeedPart[] = actor && target
        ? [actor, " to ", target, " · " + body]
        : target
          ? ["World to ", target, " · " + body]
          : actor
            ? [actor, " · " + body]
            : ["World · " + body];
      lines.push(lineFromParts(tick, time, parts, actor ?? target));
    } else if (e.kind === "rule.fired" && !movingRulesOf(input).has(e.payload.rule ?? e.actor ?? "")) {
      const rule = (e.actor ?? "").replaceAll("_", " ");
      const target = resolver.resolveTarget(e.target);
      lines.push(lineFromParts(tick, time, target ? [rule, " · ", target] : [rule], target));
    }
  }
  for (const act of data.actResults) {
    if (act.status === "rejected") lines.push(lineFromParts(tick, time, ["Action refused · " + (act.reason || act.code)]));
  }
  return lines;
}

function payloadText(payload: object, key: string): unknown {
  return key in payload ? Reflect.get(payload, key) : undefined;
}

// Copies validated session settings and trip edits onto the active project, returning whether places/transit changed.
export function applySessionEdits(project: Society, next: Society): boolean {
  const placesChanged = JSON.stringify(project.outdoorPlaces || []) !== JSON.stringify(next.outdoorPlaces || []);
  const transportChanged = JSON.stringify(readPublicTransport(project)) !== JSON.stringify(readPublicTransport(next));
  const fields = ["worldFiles", "liveSession", "liveWeather", "liveDecisions", "outdoorPlaces", "worldPopulation"] as const;
  for (const key of fields) {
    if (next[key] === undefined) delete project[key];
    else Object.assign(project, { [key]: next[key] });
  }
  for (const updated of next.people) {
    const current = project.people.find(person => person.id === updated.id);
    if (current && updated.trips && JSON.stringify(updated.trips) !== JSON.stringify(current.trips)) current.trips = updated.trips;
  }
  return placesChanged || transportChanged;
}

/** The timeline playback in a downloaded session: a run zip's playback, or the bare JSONL an edited run saves. */
export function sessionPlayback(bytes: Uint8Array): string {
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return strFromU8(bytes);
  const playback = unzipSync(bytes, { filter: (file) => file.name === RUN_PLAYBACK })[RUN_PLAYBACK];
  if (!playback) throw Error("the run zip holds no " + RUN_PLAYBACK + ".");
  return strFromU8(playback);
}

/**
 * Records the session for download on a worker of its own: the run as one zip of the timeline playback, the Simfile run
 * record under `world/` (none for a run with road edits), its inputs under `world-input/`, and every file the run's
 * agents wrote, at the paths a local run exports them. The worker zips as it steps and hands the bytes over a piece at
 * a time, so the page holds only the download, as blobs the browser may keep on disk.
 */
export function startSessionRecording(
  projectId: string,
  input: SessionInput | undefined,
  roadChanges: readonly RoadChange[],
  onError: (message: string) => void,
  onDone: () => void,
  runFiles: () => Promise<RunFile[]> = async () => [],
  appliedActs: () => Promise<AppliedActs[]> = async () => [],
): Worker {
  const runner = openWorldWorker(), parts: Blob[] = [];
  const finish = (): void => { runner.terminate(); onDone(); };
  runner.onmessage = (event) => {
    const data = replyOf(event);
    if (data.type === "bytes") { parts.push(new Blob([data.bytes as BlobPart])); return; }
    if (data.type === "complete") {
      saveDownload(projectId + "-run.zip", new Blob(parts), "application/zip");
      finish();
      return;
    }
    if ("message" in data) onError(data.message);
    finish();
  };
  runner.onerror = (e) => { onError(e.message || "The recording could not finish."); finish(); };
  void Promise.all([runFiles(), appliedActs()]).then(([files, acts]) => {
    runner.postMessage({ type: "record", input, roadChanges, acts, files: files.map((file) => ({ path: file.path, text: file.text })) });
  }, (error: unknown) => { onError(messageOf(error)); finish(); });
  return runner;
}

/** The body acts the live world applied so far, each at its tick, asked of the live world worker (none without one). */
export function appliedActs(worker: Worker | null): Promise<AppliedActs[]> {
  if (!worker) return Promise.resolve([]);
  return new Promise((resolve) => {
    const take = (event: MessageEvent): void => {
      const data = replyOf(event);
      if (data.type !== "applied-acts") return;
      worker.removeEventListener("message", take);
      resolve(data.acts);
    };
    worker.addEventListener("message", take);
    worker.postMessage({ type: "applied-acts" });
  });
}
