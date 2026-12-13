// What the live dock reads from the world worker: its replies, the session input of a design, the
// activity log lines of a frame and the clock and sky captions.
import { strFromU8, strToU8, unzipSync, Zip, ZipDeflate } from "fflate";
import { readPublicTransport, weekdayName, weekdayOf, type RoadChange, type Society } from "@noopolis/model";
import { saveDownload } from "../../simulation/export/index.ts";
import { openWorldWorker, prepareLoadedSession, sessionLength, type LiveFrame, type RecordFile, type SessionInput, type SimEvent } from "../../simulation/live/index.ts";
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
  | { type: "chunk"; chunk: string }
  | { type: "complete"; files?: RecordFile[] };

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
  text: string;
  parts: readonly FeedPart[];
}

/** Which day of the run a tick falls on, by the run's own clock: "Monday, day 1" until the first midnight. A frame's
 * local minute cannot tell: daylight counts it within the day, and each pass of an open-ended run starts it again. */
export function dayCaption(tick: number, input: Pick<SessionInput, "minutesPerTick" | "settings">): string {
  const day = Math.max(0, Math.floor((input.settings.startMinute + tick * (input.minutesPerTick ?? 1 / 60)) / 1440));
  return weekdayName(weekdayOf(day)) + ", day " + (day + 1).toLocaleString("en");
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
    if (e.kind.startsWith("civic.") && e.payload.content) {
      const actor = resolver.resolveActor(e.actor) ?? String(e.actor);
      const at = e.payload.tick ?? tick;
      const when = at === tick ? time : timeText(input.settings.startMinute + at * (input.minutesPerTick ?? 1 / 60));
      lines.push(lineFromParts(at, when, [actor, " · " + e.kind.slice(6) + " · " + e.payload.content], actor));
    } else if (e.kind === "presence.left" || e.kind === "presence.arrived") {
      // At a session's first tick everyone is set down where their day starts: that is no journey, so no arrival.
      if (e.kind === "presence.arrived" && (e.payload.tick ?? tick) === 0) continue;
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
    } else if (e.kind === "rule.fired") {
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

const RUN_PLAYBACK = "noopolis/session.jsonl";

/**
 * The run as one zip: the timeline playback, the Simfile run record under `world/` (as `simfile run --local` writes it,
 * its inputs under `world-input/`) and every file the run's agents wrote, at the paths a local run exports them.
 */
export function runBundle(playback: readonly string[], files: readonly RecordFile[]): Blob {
  // Each file is compressed piece by piece, so no long run is ever held as one string or one buffer.
  const parts: Uint8Array[] = [];
  const zip = new Zip((error, data) => { if (error) throw error; parts.push(data); });
  for (const file of [{ path: RUN_PLAYBACK, chunks: playback }, ...files]) {
    const entry = new ZipDeflate(file.path, { level: 6 });
    zip.add(entry);
    if (!file.chunks.length) entry.push(new Uint8Array(0), true);
    file.chunks.forEach((chunk, at) => entry.push(strToU8(chunk), at === file.chunks.length - 1));
  }
  zip.end();
  return new Blob(parts as BlobPart[], { type: "application/zip" });
}

/** The timeline playback in a downloaded session: a run zip's playback, or the bare JSONL an edited run saves. */
export function sessionPlayback(bytes: Uint8Array): string {
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return strFromU8(bytes);
  const playback = unzipSync(bytes, { filter: (file) => file.name === RUN_PLAYBACK })[RUN_PLAYBACK];
  if (!playback) throw Error("the run zip holds no " + RUN_PLAYBACK + ".");
  return strFromU8(playback);
}

export function startSessionRecording(
  projectId: string,
  input: SessionInput | undefined,
  roadChanges: readonly RoadChange[],
  onError: (message: string) => void,
  onDone: () => void,
  runFiles: () => Promise<RunFile[]> = async () => [],
  active?: Worker | null,
): Pick<Worker, "terminate"> {
  const channel = active && input?.settings.sceneDesign ? new MessageChannel() : undefined;
  const runner = channel?.port1 ?? openWorldWorker(), chunks: string[] = [];
  const terminate = (): void => { if ("terminate" in runner) runner.terminate(); else runner.close(); };
  const finish = (): void => { terminate(); onDone(); };
  const save = async (world: readonly RecordFile[]): Promise<void> => {
    const files = [...world, ...(await runFiles()).map((file) => ({ path: file.path, chunks: [file.text] }))];
    if (!files.length) saveDownload(projectId + "-session.jsonl", new Blob(chunks), "application/x-ndjson");
    else saveDownload(projectId + "-run.zip", runBundle(chunks, files), "application/zip");
  };
  runner.onmessage = (event) => {
    const data = replyOf(event);
    if (data.type === "chunk") { chunks.push(data.chunk); return; }
    if (data.type === "complete") {
      void save(data.files ?? []).catch((error: unknown) => onError(error instanceof Error ? error.message : String(error))).finally(finish);
      return;
    }
    if ("message" in data) onError(data.message);
    finish();
  };
  if ("onerror" in runner) runner.onerror = (e) => { onError(e.message || "The recording could not finish."); finish(); };
  if (channel && active) active.postMessage({ type: "scene-record", port: channel.port2 }, [channel.port2]);
  else runner.postMessage({ type: "record", input, roadChanges });
  return { terminate };
}
