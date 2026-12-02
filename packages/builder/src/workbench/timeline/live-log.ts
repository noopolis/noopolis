// What the live dock reads from the world worker: its replies, the session input of a design, the
// activity log lines of a frame and the clock and sky captions.
import type { RoadChange, Society } from "@noopolis/model";
import { prepareSession, type LiveFrame, type LiveWeather, type SessionInput, type SimEvent } from "../../simulation/live/index.ts";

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

export { hasSession, type PreparedInput } from "../../simulation/live/index.ts";
export const inputFor = prepareSession;

export interface LogLine {
  tick: number;
  time?: string | undefined;
  actorId?: string | undefined;
  actorName?: string | undefined;
  text: string;
}

const placeLabel = (place: unknown): string | undefined =>
  typeof place === "object" && place !== null && "label" in place && typeof place.label === "string" ? place.label : undefined;

export function eventLines(data: FrameReply, project: Society, input: SessionInput): LogLine[] {
  const personOf = (id: string | undefined) => project.people.find(p => p.id === id);
  const place = (id: string | undefined): string => placeLabel(input.places[String(id)]) || String(id);
  const minute = data.localMinute ?? (Number.isFinite(data.simTime) ? input.settings.startMinute + data.simTime / 60 : undefined);
  const time = minute !== undefined ? timeText(minute) : undefined;
  const tick = data.frame.tick;
  const lines: LogLine[] = [];

  for (const m of data.messages) {
    const actor = personOf(m.from);
    const label = actor?.name || String(m.from);
    lines.push({
      tick,
      time,
      actorId: actor?.id,
      actorName: actor?.name,
      text: m.status === "delivered" ? label + " · " + m.text : label + " · Message refused (" + m.reason + ")",
    });
  }
  for (const e of data.events) {
    if (e.kind === "presence.left" || e.kind === "presence.arrived") {
      const actor = personOf(e.actor);
      const label = actor?.name || String(e.actor);
      const verb = e.kind === "presence.left" ? " left " : " arrived at ";
      lines.push({ tick, time, actorId: actor?.id, actorName: actor?.name, text: label + verb + place(e.target) });
    } else if (e.kind === "navigation.closed" || e.kind === "navigation.opened") {
      lines.push({ tick, time, text: (input.settings.roadLabels?.[e.target ?? ""] || e.target) + (e.kind === "navigation.closed" ? " closed" : " reopened") });
    } else if (e.kind === "world.dm" || e.kind === "world.message") {
      lines.push({ tick, time, text: "World · " + (payloadText(e.payload, "content") || payloadText(e.payload, "value")) });
    } else if (e.kind === "rule.fired") {
      lines.push({ tick, time, text: (e.actor ?? "").replaceAll("_", " ") });
    }
  }
  for (const act of data.actResults) {
    if (act.status === "rejected") lines.push({ tick, time, text: "Action refused · " + (act.reason || act.code) });
  }
  return lines;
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
