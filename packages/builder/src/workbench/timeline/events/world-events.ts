// The mind run's world record (organization/raw/noopolis/world.jsonl in the run export) as console rows: each world
// verb an agent called, every change it made to the world, purchases and wages, talk, wakes and decisions; and the
// run's model calls (`model` entries of its observer record: an LLM body's turn, narrator lines, room lines, inner parts).
import { field, oneLine, type EventDraft, type EventType, type Namer } from "./console-event.ts";

type Loose = Readonly<Record<string, unknown>>;

/** The console type of a world record kind. */
export function worldType(entry: Loose): EventType {
  const kind = field(entry, "kind");
  switch (kind) {
    case "model": return "model";
    case "verb": return "action";
    case "wake": case "decided": return "mind";
    case "say": case "heard": case "phone": case "post": return "message";
    case "served": return "purchase";
    case "unpaid": return "wage";
    case "bank": return field(entry, "action") === "wage" ? "wage" : "purchase";
    case "used": return entry["gives"] !== undefined || entry["takes"] !== undefined ? "purchase" : "world";
    case "board": case "stop": return "transit";
    case "leave": return entry["stop"] !== undefined ? "transit" : "world";
    case "arrive": return "arrival";
    default: return "world";
  }
}

const tokens = (entry: Loose): string => {
  const used = entry["tokens"];
  if (!used || typeof used !== "object") return "tokens not reported";
  const total = Reflect.get(used, "total");
  return typeof total === "number" ? total.toLocaleString("en") + " tokens" : "tokens not reported";
};

const params = (value: unknown): string => (value && typeof value === "object" ? Object.entries(value).map(([key, item]) => key + "=" + String(item)).join(" ") : "");

/** What a model call was for, as the list says it: "Narrator", "Inner part Shadow", "Body turn". */
export function modelPurpose(entry: Loose): string {
  const purpose = field(entry, "purpose"), part = field(entry, "part");
  return purpose === "body" ? "Body turn" : purpose === "narrator" ? "Narrator" : purpose === "talk" ? "Room line"
    : purpose === "council" ? "Inner part " + part : purpose === "tour" ? "Tour storyteller" : purpose === "family" ? "Family message" : purpose || "Model call";
}

function summary(entry: Loose, name: Namer): string {
  const kind = field(entry, "kind"), who = name(field(entry, "agent")), text = field(entry, "text");
  switch (kind) {
    case "model": {
      const ticks = (Number(entry["asked"]) + 1) + "→" + (Number(entry["tick"]) + 1);
      const outcome = field(entry, "error") ? "error: " + field(entry, "error") : field(entry, "reply") || (Array.isArray(entry["calls"]) ? "calls " + (entry["calls"] as Loose[]).map((call) => field(call, "name")).join(", ") : "");
      return modelPurpose(entry) + " · " + who + " · " + field(entry, "provider") + "/" + field(entry, "model") + " · " + tokens(entry) + " · " + field(entry, "ms") + " ms · ticks " + ticks + " · " + outcome;
    }
    case "verb": return who + " " + field(entry, "verb") + " " + params(entry["params"]) + " → " + field(entry, "result");
    case "wake": return who + " wakes";
    case "decided": return who + " decides: " + text;
    case "say": return who + " says" + (field(entry, "to") ? " to " + name(field(entry, "to")) : "") + ": " + text;
    case "heard": return who + " hears (" + field(entry, "band") + "): " + text;
    case "phone": return who + " messages " + name(field(entry, "to")) + ": " + text;
    case "post": return who + " posts on " + field(entry, "network") + ": " + text;
    case "bank": return name(field(entry, "agent")) + " · " + field(entry, "action") + " " + field(entry, "sum") + (field(entry, "party") ? " · " + name(field(entry, "party")) : "");
    case "unpaid": return "Wage unpaid to " + name(field(entry, "party")) + " · " + field(entry, "sum") + " · " + field(entry, "why");
    case "served": return who + " served " + field(entry, "item") + (field(entry, "servedBy") ? " by " + name(field(entry, "servedBy")) : "");
    case "used": return who + " used " + (field(entry, "thing") || field(entry, "item")) + " · " + field(entry, "action") + (field(entry, "gives") ? " → " + field(entry, "gives") : "");
    case "go": return who + " goes to " + name(field(entry, "place"));
    case "leave": return who + " leaves" + (field(entry, "to") ? " for " + name(field(entry, "to")) : field(entry, "place") ? " " + name(field(entry, "place")) : "") + (field(entry, "stop") ? " at " + field(entry, "stop") : "");
    case "board": return who + " boards " + field(entry, "line");
    case "stop": return who + " rides " + field(entry, "line") + " · stop " + field(entry, "stop");
    case "arrive": return who + " arrives at " + name(field(entry, "place"));
    case "hand": return who + " offers " + field(entry, "item") + " to " + name(field(entry, "to"));
    case "take": return who + " takes " + field(entry, "item") + (field(entry, "from") ? " from " + name(field(entry, "from")) : "");
    case "wait": return who + " waits for " + field(entry, "for");
    case "dress": return who + " · " + field(entry, "thing");
    case "activity": return text || who + " · " + field(entry, "activity");
    case "health": return text || who + " · " + field(entry, "event");
    default: return who + " · " + kind + (text ? " · " + text : "");
  }
}

/** The people a world entry involves besides its agent. */
const othersOf = (entry: Loose): string[] | undefined => {
  const ids = ["to", "party", "from", "servedBy", "madeBy"].map((key) => field(entry, key)).filter(Boolean);
  return ids.length ? ids : undefined;
};

/** One row per world record entry; `at` is the entry's place in the record of mind run `run`. */
export function worldRow(entry: Loose, at: number, name: Namer, placeOf?: (agent: string) => string | undefined, run = "", list: "world" | "calls" = "world"): EventDraft {
  const agent = field(entry, "agent") || undefined, kind = field(entry, "kind") || "entry";
  const own = field(entry, "place") || undefined;
  const place = own ?? (agent ? placeOf?.(agent) : undefined);
  return {
    type: worldType(entry), kind, tick: typeof entry["tick"] === "number" ? entry["tick"] : 0, time: field(entry, "time") || undefined,
    agent, others: othersOf(entry), place, text: oneLine(summary(entry, name)), ref: { source: "world", at, run, list },
  };
}
