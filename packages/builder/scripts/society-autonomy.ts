// Pure decoupled sensory perception, organic wake rhythm, and associative memory for autonomous LLM bodies.
// Zero turn orchestration or topic scripting: agents wake on physical stimuli (hearing, arrivals, phone calls,
// health, schedule legs, or their own staggered rhythm) and freely choose to act, speak, or stay quiet (`wait`).
import { phoneRoom, type WakeParts } from "@noopolis/model";
import { hash, type AgentMindSpec, type WorldView } from "./society-bodies.ts";
import { activityPhrase, dayStamp, nowDoing } from "./society-focus.ts";
import { listMemories } from "./society-memory.ts";
import { recallMemories } from "./society-memory-recall.ts";
import type { MoltnetTransport, SocietyModule } from "./society-payload.ts";
import type { World } from "./society-world.ts";

export interface WakeSignal { priority: number; reason: string; readyBeat: number }

const QUIET_ACT = new Set(["read", "work", "tinker", "call", "scroll", "bath"]);
const AMBIENT_ACT = new Set(["tv", "game", "stove", "fridge", "sink", "window"]);
const HIGH_WAKE = /\b(?:called|a message|offered|health|emergency|107|cough|fever|symptoms|civic)\b/i;
const MED_WAKE = /^(?:arrived|neighbor arrived|.+ is ready|at |it is |schedule)/i;

const priorityOf = (reason: string): number => (HIGH_WAKE.test(reason) ? 3 : MED_WAKE.test(reason) ? 2 : 1);

const stripAccents = (text: string): string => text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
const cueWords = (text: string): Set<string> =>
  new Set(stripAccents(text).replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((word) => word.length >= 4));

export interface AutonomyOptions {
  mind: SocietyModule;
  world: World;
  view: WorldView;
  transport: Pick<MoltnetTransport, "roomMessages">;
  agents: readonly AgentMindSpec[];
  seed: string;
  startDate?: string | undefined;
  track: <T>(work: Promise<T>) => Promise<T>;
}

/** Per-agent decoupled sensory wake controller and wake-perception enricher for autonomous `body === "llm"` agents. */
export function createAutonomy(options: AutonomyOptions) {
  const { mind, world, view, transport, agents, seed } = options;
  const signals = new Map<string, WakeSignal>();
  const quietUntil = new Map<string, number>();
  const lastSpokeBeat = new Map<string, number>();
  const lastPeers = new Map<string, Set<string>>();
  const firedLegs = new Set<string>();
  const recentRecalls = new Map<string, string[]>();
  const specOf = new Map(agents.map((agent) => [agent.id, agent]));
  let lastMinute = -1;
  let lastMinuteBeat = 0;
  let beatsPerMinute = 1;
  let lockedScale = false;

  const tickSec = (): number => {
    if (view.simSecondsPerTick && view.simSecondsPerTick > 0) return view.simSecondsPerTick;
    return Math.max(5, Math.round(60 / Math.max(1, beatsPerMinute)));
  };

  const updateClockScale = (beat: number): void => {
    if (view.simSecondsPerTick && view.simSecondsPerTick > 0) {
      beatsPerMinute = Math.max(1, Math.min(12, Math.round(60 / view.simSecondsPerTick)));
      lockedScale = true;
      return;
    }
    const total = (view.day ?? 0) * 1440 + view.minute;
    if (lastMinute < 0) {
      lastMinute = total;
      lastMinuteBeat = beat;
    } else if (total > lastMinute) {
      const dMin = total - lastMinute;
      const dBeats = Math.max(1, beat - lastMinuteBeat);
      beatsPerMinute = Math.max(1, Math.min(12, Math.round(dBeats / dMin)));
      lockedScale = true;
      lastMinute = total;
      lastMinuteBeat = beat;
    } else if (!lockedScale && beat > lastMinuteBeat) {
      beatsPerMinute = Math.max(beatsPerMinute, Math.min(12, beat - lastMinuteBeat + 1));
    }
  };

  /** Records a physical stimulus wake for an agent with natural human reaction latency, keeping highest priority. */
  const wake = (id: string, reason: string, atBeat = 0): void => {
    const priority = priorityOf(reason);
    const sec = tickSec();
    const h = hash(seed + "/lag/" + id + "/" + atBeat + "/" + reason);
    const range = reason === "called?" || reason === "heard?"
      ? [5, 20]
      : /^a message$/i.test(reason)
        ? [15, 45]
        : /^(?:offered |health|emergency|107|arrived|neighbor arrived|schedule)/i.test(reason)
          ? [5, 15]
          : priority >= 2
            ? [10, 30]
            : [15, 50];
    const [minSec = 5, maxSec = 20] = range;
    const span = Math.max(1, maxSec - minSec + 1);
    const targetSec = minSec + (h % span);
    const delay = Math.max(1, Math.round(targetSec / sec));
    const next: WakeSignal = { priority, reason, readyBeat: atBeat + delay };
    const prev = signals.get(id);
    if (!prev || next.priority > prev.priority || (next.priority === prev.priority && next.readyBeat < prev.readyBeat)) {
      signals.set(id, next);
    }
  };

  const peersIn = (placeId: string | undefined, excludeId: string): AgentMindSpec[] => {
    if (!placeId) return [];
    return agents.filter((agent) => agent.id !== excludeId && !view.where(agent.id).sleeping && !view.where(agent.id).moving && view.where(agent.id).place === placeId);
  };

  /** Checks if an autonomous agent's planned day leg just arrived so its own mind can decide whether to leave or stay. */
  const checkScheduleLegs = (spec: AgentMindSpec, at: number): void => {
    if (!spec.day?.length) return;
    const day = view.day ?? 0;
    for (const leg of spec.day) {
      const key = spec.id + "/" + day + "/" + leg.at;
      if (firedLegs.has(key)) continue;
      if (view.minute >= leg.at - 1 && view.minute <= leg.at + 2) {
        firedLegs.add(key);
        wake(spec.id, "schedule", at);
      }
    }
  };

  /** Picks which autonomous LLM agents wake on beat `at` using pure physical stimuli + staggered organic intervals.
   * Serializes wakes to at most one agent per occupied room per beat so roommates never generate overlapping replies
   * before hearing each other, while separate rooms still run freely in parallel. */
  const selectWakes = (at: number, busy: ReadonlySet<string>): AgentMindSpec[] => {
    updateClockScale(at);
    const busyPlaces = new Set<string>();
    for (const id of busy) {
      const place = view.where(id).place;
      if (place) busyPlaces.add(place);
    }
    const candidates: { spec: AgentMindSpec; place?: string | undefined; priority: number; fromSignal: boolean }[] = [];
    for (const spec of agents) {
      if (spec.body !== "llm") continue;
      const here = view.where(spec.id);
      if (here.sleeping || busy.has(spec.id)) continue;
      checkScheduleLegs(spec, at);
      const signal = signals.get(spec.id);
      if (signal) {
        if (at < signal.readyBeat) continue;
        if (signal.priority === 1) {
          // Priority-1 ambient clear room speech: ignore while absorbed in quiet solo activity unless 2-person question.
          const peers = peersIn(here.place, spec.id);
          const quietSolo = Boolean(here.activity && QUIET_ACT.has(here.activity));
          if (quietSolo && !(peers.length === 1 && signal.reason === "heard?")) {
            signals.delete(spec.id);
            continue;
          }
        }
        candidates.push({ spec, place: here.place, priority: signal.priority, fromSignal: true });
        continue;
      }
      // Organic independent wake when no sensory stimulus arrived, honoring voluntary `wait` silences.
      const restUntil = quietUntil.get(spec.id) ?? 0;
      if (at < restUntil) continue;
      const peers = peersIn(here.place, spec.id);
      const act = here.activity;
      const intervalMin = !peers.length || (act && QUIET_ACT.has(act)) ? 18 : act && AMBIENT_ACT.has(act) ? 6 : 3;
      const interval = Math.max(4, intervalMin * beatsPerMinute);
      const phase = hash(seed + "/wake/" + spec.id) % interval;
      if (at === 0 ? phase < Math.max(1, Math.ceil(interval / 2)) : at % interval === phase) {
        candidates.push({ spec, place: here.place, priority: 0, fromSignal: false });
      }
    }
    // Highest stimulus priority first, then least recently spoken, then seeded stagger.
    candidates.sort((a, b) =>
      b.priority - a.priority
      || (lastSpokeBeat.get(a.spec.id) ?? -1) - (lastSpokeBeat.get(b.spec.id) ?? -1)
      || (hash(seed + "/tie/" + at + "/" + a.spec.id) - hash(seed + "/tie/" + at + "/" + b.spec.id)));
    const pickedPlaces = new Set<string>(busyPlaces);
    const chosen: AgentMindSpec[] = [];
    for (const item of candidates) {
      if (item.place && pickedPlaces.has(item.place)) continue;
      if (item.place) pickedPlaces.add(item.place);
      if (item.fromSignal) signals.delete(item.spec.id);
      quietUntil.delete(item.spec.id);
      chosen.push(item.spec);
    }
    return chosen;
  };

  /** Records the outcome of an autonomous wake so voluntary `wait` creates real lived silence. */
  const noteOutcome = (id: string, at: number, spoke: boolean, acted: boolean, waitingFor?: string): void => {
    if (spoke) lastSpokeBeat.set(id, at);
    if (spoke || acted) { quietUntil.delete(id); return; }
    const here = view.where(id);
    const peers = peersIn(here.place, id);
    const act = here.activity;
    const baseMin = waitingFor ? 12 : !peers.length || (act && QUIET_ACT.has(act)) ? 18 : act && AMBIENT_ACT.has(act) ? 6 : 3;
    const jitter = hash(seed + "/rest/" + id + "/" + at) % 3;
    quietUntil.set(id, at + Math.max(3, (baseMin + jitter) * beatsPerMinute));
  };

  /** Enriches an autonomous wake with direct sensory hearing, incoming phone texts, room arrivals/departures,
   * bodily activity/date, and cue-triggered involuntary Mneme memories. */
  const enrichWake = async (spec: AgentMindSpec, parts: WakeParts, castText: string, healthText: string): Promise<void> => {
    const me = world.of(spec.id);
    const here = view.where(spec.id);
    const stamp = dayStamp(view.day, view.time, options.startDate);
    parts.time = stamp;
    // Autonomous LLM bodies own their own activity instead of inheriting synthetic home-day.ts labels.
    const doing = nowDoing(spec, view, spec.body === "llm" ? undefined : here.activity);
    parts.where = [parts.where, castText, doing, healthText].filter(Boolean).join(" ");

    // 1. Direct room hearing: deliver unread clear/partial speech directly to the agent's ears (marking read).
    const unread = me.heard.filter((entry) => !entry.read);
    const audible = unread.filter((entry) => entry.band !== "gist");
    for (const entry of audible) entry.read = true;
    const heardLines = audible.slice(-4).map((entry) => {
      const ageMin = (view.minute - entry.minute + 1440) % 1440;
      const ago = ageMin >= 2 && ageMin < 720 ? " (" + ageMin + " min ago)" : "";
      return (entry.speaker ?? entry.who) + (entry.band === "partial" ? " (partly heard)" : "") + ago + " said: \u201c" + entry.text + "\u201d";
    });

    // 2. Direct incoming text messages: deliver unread texts sent before this tick (preventing 0s same-tick reply races).
    const phoneLines: string[] = [];
    const currentTick = view.tick ?? 0;
    for (const other of agents) {
      if (other.id === spec.id) continue;
      const sameTickSent = currentTick > 0 && world.record.some((entry) => entry.kind === "phone" && entry.tick === currentTick && entry.agent === other.id && entry["to"] === spec.id);
      if (sameTickSent) continue;
      const room = phoneRoom(spec.id, other.id);
      const cursor = world.cursor(spec.id, room);
      const page = await transport.roomMessages(room, { limit: 200 }, { token: spec.id + "-token" });
      if (page.messages.length <= cursor) continue;
      world.setCursor(spec.id, room, page.messages.length);
      for (const msg of page.messages.slice(cursor)) {
        if (msg.from?.id === spec.id) continue;
        const text = msg.parts.map((part) => part.text ?? "").join("").trim();
        if (text) phoneLines.push("Text message from " + world.nameOf(other.id) + " (@" + (world.handles.get(other.id) ?? other.id) + "): \u201c" + text + "\u201d");
      }
    }

    // 3. Physical presence transitions (bumping / entering / leaving).
    const nowPeerIds = new Set(peersIn(here.place, spec.id).map((agent) => agent.id));
    const prevPeers = lastPeers.get(spec.id);
    const presenceNotes: string[] = [];
    if (prevPeers) {
      const entered = [...nowPeerIds].filter((id) => !prevPeers.has(id)).map((id) => specOf.get(id)?.name ?? id);
      const left = [...prevPeers].filter((id) => !nowPeerIds.has(id)).map((id) => specOf.get(id)?.name ?? id);
      if (entered.length) presenceNotes.push("Just walked in: " + entered.join(", ") + ".");
      if (left.length) presenceNotes.push("Just stepped out: " + left.join(", ") + ".");
    }
    lastPeers.set(spec.id, nowPeerIds);

    // 4. Cue-triggered involuntary memory recall (only when concrete cues match — never dump backstory on blank wake 0).
    const cueText = [...audible.map((entry) => entry.text), ...phoneLines, ...presenceNotes, healthText].filter(Boolean).join(" ");
    const memoryNotes: string[] = [];
    const cueSet = cueWords(cueText);
    if (cueSet.size > 0) {
      try {
        const bank = await options.track(listMemories(mind, spec.id));
        const recent = new Set(recentRecalls.get(spec.id) ?? []);
        const candidates = recallMemories(bank, cueText, 4, false, recent);
        for (const item of candidates) {
          const itemWords = cueWords(item);
          let overlap = 0;
          for (const word of itemWords) if (cueSet.has(word)) overlap += 1;
          if (overlap >= 1) memoryNotes.push(item);
          if (memoryNotes.length >= 2) break;
        }
        if (memoryNotes.length) {
          const prev = recentRecalls.get(spec.id) ?? [];
          recentRecalls.set(spec.id, [...prev, ...memoryNotes.map((m) => m.toLowerCase())].slice(-10));
        }
      } catch {
        // Ignore memory recall errors cleanly.
      }
    }

    // Replace raw "1 line heard. Use read." / duplicated called line with clean direct sensory news.
    const existing = parts.news.filter((item) => !/\bline(?:s)? heard\b/i.test(item) && !/\bmessage(?:s)? to your phone\b/i.test(item) && !heardLines.some((line) => item.includes(line)));
    const remainingRead = unread.some((entry) => !entry.read);
    const extraRead = remainingRead ? ["You heard faint talk nearby. Use read."] : [];
    const memBlock = memoryNotes.length ? ["Comes to mind: " + memoryNotes.join(" | ")] : [];
    const actHint = !heardLines.length && !phoneLines.length && spec.body !== "llm" && here.activity ? ["Activity: " + activityPhrase(here.activity) + "."] : [];
    parts.news = [...presenceNotes, ...heardLines, ...phoneLines, ...existing, ...extraRead, ...memBlock, ...actHint];
  };

  return { wake, selectWakes, noteOutcome, enrichWake };
}
