// What the live dock reads from the world worker: its replies, the session input of a design, the
// activity log lines of a frame and the clock and sky captions.
import { cityEnvironment, type RoadChange, type Society } from "@noopolis/model";
import { projectFiles } from "../../simulation/export/index.ts";
import { sessionInput, type LiveFrame, type LiveWeather, type SessionInput, type SimEvent } from "../../simulation/live/index.ts";

export interface WorkerMessage { from: string; text: string; status: string; reason?: string }
export interface ActResult { status: string; reason?: string; code?: string }

// One observed tick, as the worker posts it.
export interface FrameReply {
  type: "frame";
  frame: LiveFrame & { localMinute?: number };
  simTime: number;
  localMinute: number | undefined;
  events: SimEvent[];
  messages: WorkerMessage[];
  actResults: ActResult[];
  done: boolean;
  warnings: string[];
}
// Everything the worker posts back: frames, road edits, recording chunks and failures.
export type WorkerReply =
  | FrameReply
  | { type: "road-changed"; change: RoadChange; closedRoads: string[]; nextPass: boolean }
  | { type: "road-error"; id: string; message: string }
  | { type: "error"; message: string }
  | { type: "chunk"; chunk: string }
  | { type: "complete" };

// The worker's replies are messages it built itself, so their shape is known.
export const replyOf = (event: MessageEvent): WorkerReply => event.data as WorkerReply;

export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

// A design's session input, keyed by its content, or why it cannot run; nothing when there is nothing to run.
export interface PreparedInput { key?: string; input?: SessionInput; error?: string }

// Whether a design has a session to play at all: a cheap check the dock makes before compiling it.
export const hasSession = (project: Society): boolean =>
  !!project.people.length || !!project.worldFiles?.["Simfile"] || !!cityEnvironment(project);

export function inputFor(project: Society): PreparedInput {
  try {
    if (!hasSession(project)) return {};
    const input = sessionInput(projectFiles(project));
    return { key: JSON.stringify(input), input };
  } catch (error) { return { error: messageOf(error) }; }
}

export interface LogLine { tick: number; text: string }

const placeLabel = (place: unknown): string | undefined =>
  typeof place === "object" && place !== null && "label" in place && typeof place.label === "string" ? place.label : undefined;

export function eventLines(data: FrameReply, project: Society, input: SessionInput): LogLine[] {
  const name = (id: string | undefined): string => project.people.find(p => p.id === id)?.name || String(id);
  const place = (id: string | undefined): string => placeLabel(input.places[String(id)]) || String(id);
  const lines = data.messages.map(m => m.status === "delivered" ? name(m.from) + " · " + m.text : name(m.from) + " · Message refused (" + m.reason + ")");
  for (const e of data.events) {
    if (e.kind === "presence.left") lines.push(name(e.actor) + " left " + place(e.target));
    else if (e.kind === "presence.arrived") lines.push(name(e.actor) + " arrived at " + place(e.target));
    else if (e.kind === "navigation.closed" || e.kind === "navigation.opened")
      lines.push((input.settings.roadLabels?.[e.target ?? ""] || e.target) + (e.kind === "navigation.closed" ? " closed" : " reopened"));
    else if (e.kind === "world.dm" || e.kind === "world.message") lines.push("World · " + (payloadText(e.payload, "content") || payloadText(e.payload, "value")));
    else if (e.kind === "rule.fired") lines.push((e.actor ?? "").replaceAll("_", " "));
  }
  for (const act of data.actResults)
    if (act.status === "rejected") lines.push("Action refused · " + (act.reason || act.code));
  return lines.map(text => ({ tick: data.frame.tick, text }));
}

function payloadText(payload: object, key: string): unknown {
  return key in payload ? Reflect.get(payload, key) : undefined;
}

export const weatherText = (w: LiveWeather, phase: string | undefined): string => w.rain >= .35 ? "Rain" : w.rain >= .05 ? "Drizzle" : w.wind > .6 ? "Windy"
  : w.cloud > .45 ? "Cloudy" : (phase === "night" || w.sun < .4) ? "Clear" : "Sunny";

export const timeText = (localMinutes: number): string => {
  const minutes = Math.floor(localMinutes % 1440);
  return [Math.floor(minutes / 60), minutes % 60].map(n => String(n).padStart(2, "0")).join(":");
};
