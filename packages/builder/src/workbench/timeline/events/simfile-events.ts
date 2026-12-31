// The Simfile side of the console: each recorded tick of the session (the `noopolis.world-live-frame.v1` line the
// recording keeps, which a local run writes to raw/noopolis-world-live-frames.jsonl) as rows, one per world event,
// organization message and act result, and one for the tick itself.
import type { ScannedTick } from "../../../simulation/live/index.ts";
import { incidentMinute, incidentPoint, timeText } from "../../shared/index.ts";
import { field, oneLine, type EventDraft, type EventType, type Namer } from "./console-event.ts";

type Loose = Readonly<Record<string, unknown>>;
const loose = (value: unknown): Loose => (value && typeof value === "object" && !Array.isArray(value) ? value as Loose : {});

/** The console type of a Simfile event kind. */
export function simfileType(kind: string): EventType {
  if (kind === "presence.arrived" || kind === "here.arrived") return "arrival";
  if (kind === "presence.left" || kind === "here.left") return "departure";
  if (kind.startsWith("service.")) return "transit";
  if (kind === "rule.fired") return "rule";
  if (kind === "population.action" || kind === "population.work") return "action";
  if (kind === "population.decisions") return "tick";
  if (kind === "world.act") return "act";
  if (kind === "world.message" || kind === "world.dm" || kind.startsWith("transmission.")) return "message";
  if (kind === "road.accident" || kind.startsWith("navigation.")) return "road";
  return "sim";
}

const verbs: Readonly<Record<string, string>> = {
  "presence.arrived": "arrived at", "here.arrived": "arrived at", "presence.left": "left", "here.left": "left",
  "service.boarded": "boarded", "service.alighted": "got off",
};

function simEvent(raw: unknown, tick: number, time: string | undefined, index: number, name: Namer): EventDraft | null {
  const event = loose(raw), kind = field(event, "kind");
  if (!kind) return null;
  const payload = loose(event["payload"]), type = simfileType(kind);
  // At a session's first tick everyone is set down where their day starts: that is no journey.
  if (type === "arrival" && (typeof payload["tick"] === "number" ? payload["tick"] : tick) === 0) return null;
  const actor = field(event, "actor"), target = field(event, "target");
  const place = type === "arrival" || type === "departure" ? target || field(payload, "place") : field(payload, "place") || undefined;
  const who = actor && actor !== "@world" ? name(actor) : "World";
  let text: string;
  const value = loose(payload["value"]);
  if (kind.startsWith("civic.")) text = who + " · " + kind.slice(6) + " · " + field(payload, "content");
  // A scheduled bulletin or chat message (LEDGER.md): who, what happened to it, its id and its words.
  else if (kind.startsWith("transmission.")) {
    const at = typeof value["minute"] === "number" ? " " + timeText(value["minute"] % 1440) : "";
    text = who + " · " + kind.slice(13) + at + " · " + field(value, "id") + " · " + field(payload, "content");
  }
  else if (kind === "population.action") {
    text = who + " · " + field(value, "activity") + " at " + name(place ?? "?") + " · +" + field(value, "elapsed") + "s";
  } else if (kind === "population.work") {
    text = name(place ?? "?") + " · " + field(value, "success") + " completed, " + field(value, "failure") + " failed, " + field(value, "sales") + " sales";
  } else if (kind === "population.decisions") text = "Population decisions · " + field(value, "seconds") + " seconds";
  else if (verbs[kind]) text = who + " " + verbs[kind] + " " + name(place || field(payload, "service") || target || "?");
  else if (type === "rule") text = (field(payload, "rule") || actor).replaceAll("_", " ") + (target ? " · " + name(target) : "");
  else if (kind === "road.accident") text = field(payload, "content") || "Traffic accident";
  else if (type === "road") text = name(target) + (kind === "navigation.closed" ? " closed" : " reopened");
  else if (type === "message") text = who + (target ? " to " + name(target) : "") + " · " + (field(payload, "content") || field(payload, "value"));
  else if (type === "act") text = who + " · " + (field(payload, "act_id") || field(payload, "variable") || kind) + (field(payload, "value") ? " = " + field(payload, "value") : "");
  else text = kind + (actor ? " · " + name(actor) : "") + (target ? " → " + name(target) : "");
  const agent = actor && actor !== "@world" ? actor : undefined;
  const others = target && target !== place && type !== "road" ? [target] : undefined;
  const when = kind === "road.accident" ? incidentMinute(value) : undefined;
  const reported = kind === "road.accident" && typeof payload["tick"] === "number" ? payload["tick"] : tick;
  return { type, kind, tick: reported, time: when === undefined ? time : timeText(when), ...(kind === "road.accident" && { location: incidentPoint(value) }), agent, others, place: place || undefined, text: oneLine(text), ref: { source: "simfile", tick, list: "events", index } };
}

/** Every row of one recorded tick, in the order Simfile reported them. */
export function simfileRows(recorded: ScannedTick, name: Namer, withTick = true): EventDraft[] {
  const { tick } = recorded, time = recorded.localMinute === undefined ? undefined : timeText(recorded.localMinute);
  const rows: EventDraft[] = [];
  if (withTick) {
    const text = "Tick " + (tick + 1).toLocaleString("en") + (time ? " · " + time : "") + " · " + recorded.events.length + " events, "
      + recorded.messages.length + " messages, " + recorded.actResults.length + " act results";
    rows.push({ type: "tick", kind: "tick", tick, time, text, ref: { source: "simfile", tick, list: "tick", index: 0 } });
  }
  recorded.events.forEach((raw, index) => { const row = simEvent(raw, tick, time, index, name); if (row) rows.push(row); });
  recorded.messages.forEach((raw, index) => {
    const message = loose(raw), from = field(message, "from"), delivered = field(message, "status") === "delivered";
    rows.push({ type: "message", kind: "organization.message", tick, time, agent: from || undefined,
      text: oneLine(name(from) + " · " + (delivered ? field(message, "text") : "Message refused (" + field(message, "reason") + ")")),
      ref: { source: "simfile", tick, list: "messages", index } });
  });
  recorded.actResults.forEach((raw, index) => {
    // Simfile's act result: { accepted, act_id, event_id?, apply_tick?, code? }.
    const result = loose(raw), refused = result["accepted"] === false, code = field(result, "code"), at = Number(result["apply_tick"]);
    rows.push({ type: refused ? "refused" : "act", kind: refused ? "act.refused" : "act.accepted", tick, time,
      text: oneLine((refused ? "Act refused · " : "Act accepted · ") + field(result, "act_id") + (code ? " · " + code : "")
        + (!refused && Number.isFinite(at) ? " · applies at tick " + (at + 1) : "")),
      ref: { source: "simfile", tick, list: "actResults", index } });
  });
  return rows;
}

/** The record behind a Simfile row, from its tick read again. */
export function simfileRecord(recorded: ScannedTick, list: "events" | "messages" | "actResults" | "tick", index: number): unknown {
  if (list === "tick") return { tick: recorded.tick, simTime: recorded.simTime, localMinute: recorded.localMinute, events: recorded.events.length, messages: recorded.messages.length, actResults: recorded.actResults.length };
  return recorded[list][index] ?? null;
}
