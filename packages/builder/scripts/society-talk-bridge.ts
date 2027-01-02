import { addressCue } from "./society-speech-delivery.ts";
// Bridges room talk, Jungian councils, Mneme memory recall/writing, live home activity beats, and multi-day stochastic
// contagion for society-mind. Also what society-mind shares with them: the work in flight and an agent's unread counts.
import { networkName, networkRoom, type ContagionConfig } from "@noopolis/model";
import { receiveTexts, type TextObserver } from "./society-phone.ts";
import { addMemory, listMemories } from "./society-memory.ts";
import { recallMemories } from "./society-memory-recall.ts";
import { createContagion } from "./society-contagion.ts";
import { hash, placeName, type AgentMindSpec, type BodyGo, type WorldView } from "./society-bodies.ts";
import type { Council } from "./society-council.ts";
import type { CouncilMode } from "./society-council-gate.ts";
import { activityPhrase, dayStamp, placeNews, placeScene, placeSubjects } from "./society-focus.ts";
import type { LineRecords } from "./society-lines.ts";
import type { MoltnetTransport, SocietyModule } from "./society-payload.ts";
import { inWorld, IN_WORLD } from "./in-world.ts";
import { HEARD, HEARD_TEACHER, roomTalk, type InnerStep } from "./society-talk.ts";
import { LONGEST_TEACHER, spokenLine, talkOf } from "./society-talk-line.ts";
import type { HeardDetail, World } from "./society-world.ts";

/** A stream of numbers in [0, 1) from a seed (mulberry32), so a run's chances replay with its seed. */
function seededRng(seed: string): () => number {
  let state = hash(seed);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One whole turn of the event loop. A timer would do, but a browser makes each of them at least 4 ms long, which is more
 * than the thinking of a step takes. */
const nextTurn = (): Promise<void> => new Promise(resolve => {
  if (typeof setImmediate === "function") setImmediate(resolve);
  else {
    if (!turns.length) port1.onmessage = () => { turns.shift()?.(); };
    turns.push(resolve);
    port2.postMessage(null);
  }
});
const turns: (() => void)[] = [], { port1, port2 } = new MessageChannel();

/** The work a run starts and does not wait for: turns, room lines, memory notes. */
export function inFlight() {
  const pending = new Set<Promise<unknown>>();
  return {
    track<T>(work: Promise<T>): Promise<T> {
      const done = (): void => { pending.delete(work); };
      pending.add(work);
      work.then(done, done);
      return work;
    },
    /** Settles once nothing is under way. A council asks its next model call only after the last one answered, so a
     * whole turn of the event loop must pass with nothing new. */
    async idle(): Promise<void> {
      do {
        await Promise.allSettled(pending);
        await nextTurn();
      } while (pending.size);
    },
  };
}

/** What is new on the networks and phone an agent reaches, as counts for its wake. */
export async function unreadNews(transport: MoltnetTransport, world: World, id: string, reach: readonly { id: string; name: string }[], onNew: TextObserver) {
  const count = async (room: string): Promise<number> => {
    const page = await transport.roomMessages(room, { limit: 200 }, { token: id + "-token" });
    return page.messages.slice(world.cursor(id, room)).filter((message) => message.from?.id !== id).length;
  };
  const posts = [];
  for (const net of reach) posts.push({ network: networkName(net), count: await count(networkRoom(net.id)) });
  // A wake may take several ticks to prepare, or fail before it is issued.
  const staged: (() => void)[] = [];
  const phoneLines = await receiveTexts(world, transport, id, { via: "prompt", onNew, stage: show => staged.push(show) });
  return { posts, messages: phoneLines.length, phoneLines, present() { for (const show of staged.splice(0)) show(); } };
}

export interface TalkBridgeOptions {
  mind: SocietyModule;
  /** The run's seed: the same seed and observations roll the same contagion. */
  seed: string;
  agents: readonly AgentMindSpec[];
  world: World;
  view: WorldView;
  records: LineRecords;
  contagion?: ContagionConfig | undefined;
  startDate?: string | undefined;
  focusPlace?: string | undefined;
  localModel: boolean;
  councilMode?: CouncilMode | undefined;
  cast: (id: string) => string;
  speak: (spec: AgentMindSpec) => ((system: string, prompt: string, part?: string) => Promise<string>) | null;
  transcript: (agent: string, place: string, text: string) => void;
  onSay: (agent: string, place: string, where: string, text: string, beat: number, time: string) => void;
  onCouncil: (council: Council) => void;
  onInner: (agent: string, beat: number, step: InnerStep) => void;
  onAct: (agent: string, body: string, text: string, reason: string, go?: BodyGo) => void;
  onFailed: (error: unknown) => void;
  onWake?: (agentId: string, why: string) => void;
  /** Optional midnight hook triggered when `view.day` advances to a new day (for nightly dream consolidation). */
  onNewDay?: (day: number, previousDay: number) => void | Promise<void>;
  /** Counts a promise as work in flight until it settles (`inFlight`). */
  track: <T>(work: Promise<T>) => Promise<T>;
}

const SALIENT = /\b(cough|fever|sick|throat|virus|covid|mask|doctor|paramedic|ambulance|107|hospital|debt|rent|loan|borrowed|sorry|truth|scared|afraid|mother|rosa|applause|book|news|tv|isolated|quarantine)\b/i;
/** A line as one listener got it: a gist in brackets, a partly heard line marked, as `talkOf` prints them. */
const perceived = (detail: HeardDetail): string =>
  detail.band === "gist" ? "(" + detail.text + ")" : detail.band === "partial" ? detail.text + " (partly heard)" : detail.text;
const NOTEWORTHY_ACT = new Set(["read", "tv", "game", "stove", "cook", "sink", "eat", "work", "tinker", "call", "window", "applaud", "meme"]);
const OBSERVABLE_HEALTH = new Set(["prodrome", "symptoms", "cough", "triage", "recovered", "call_107"]);

export function createTalkBridge(options: TalkBridgeOptions) {
  const { mind, agents, world, view, records } = options;
  const nameOf = (id: string): string => agents.find((agent) => agent.id === id)?.name ?? id;
  const specOf = (id: string): AgentMindSpec | undefined => agents.find((agent) => agent.id === id);
  const lastMemAt = new Map<string, number>();
  const lastActivity = new Map<string, string>();
  let dayRecordCursor = 0;
  let lastDay: number | undefined = view.day;
  let seededActs = false;
  let lastSpokenPlace = "";
  const heardCap = options.localModel ? HEARD : HEARD_TEACHER;
  const memoryCap = options.localModel ? 4 : 8;

  const elapsedNow = (): number => (view.day ?? 0) * 1440 + view.minute;
  const stampNow = (): string => dayStamp(view.day, view.time, options.startDate);

  const remember = (agentId: string, text: string, force = false): Promise<void> => {
    const now = elapsedNow();
    if (!force && now - (lastMemAt.get(agentId) ?? -99) < 8) return Promise.resolve();
    lastMemAt.set(agentId, now);
    return options.track(addMemory(mind, agentId, text)).catch(() => undefined);
  };

  const recordSalient = (agent: string, place: string, text: string, heardDetails: readonly HeardDetail[]): void => {
    const note = (who: string, words: string): string => "At " + stampNow() + " in " + placeName(view, place) + ", " + who + " said: \"" + words + "\"";
    if (SALIENT.test(text)) remember(agent, note(nameOf(agent), text));
    // A listener keeps only its own share of the line, and only when that share is worth keeping.
    world.speech.whenHeard(heardDetails, detail => {
      if (SALIENT.test(detail.text)) remember(detail.agent, note(detail.speaker ?? detail.who, perceived(detail)) + addressCue(detail));
    });
  };

  const consolidateNight = (previousDay: number, nextDay: number): void => {
    if (options.onNewDay) {
      void options.track(Promise.resolve().then(() => options.onNewDay?.(nextDay, previousDay))).catch(options.onFailed);
    }
    const dayRecords = world.record.slice(dayRecordCursor);
    dayRecordCursor = world.record.length;
    const prevLabel = dayStamp(previousDay, "23:59", options.startDate).replace(/, 23:59$/, "");
    for (const agent of agents) {
      if (options.localModel) continue;
      const model = options.speak(agent);
      if (!model) continue;
      // Read the day's spoken/heard lines from `dayRecords` instead of ring-buffered `said`/`heard` arrays so multi-day
      // runs (>120 lines) never stall nightly dream consolidation.
      const dayTalk = dayRecords.flatMap((entry) => {
        const text = typeof entry["text"] === "string" ? entry["text"].trim() : "";
        if (!text) return [];
        if (entry.kind === "say" && entry.agent === agent.id) return [nameOf(agent.id) + ": " + text];
        if (entry.kind === "heard" && entry.agent === agent.id) {
          const band = entry["band"];
          const spoken = band === "gist" ? "(" + text + ")" : band === "partial" ? text + " (partly heard)" : text;
          const lineId = entry["line"];
          const sayRow = typeof lineId === "string" ? dayRecords.find((r) => r.kind === "say" && r["line"] === lineId) : undefined;
          const speaker = sayRow?.agent ? nameOf(sayRow.agent) : "Someone";
          return [speaker + ": " + spoken];
        }
        return [];
      });
      const dayNotes = dayRecords.flatMap((entry) => {
        const text = typeof entry["text"] === "string" ? entry["text"].trim() : "";
        if (!text) return [];
        if (entry.kind === "health") {
          const event = typeof entry["event"] === "string" ? entry["event"] : "";
          const mine = entry.agent === agent.id || (event === "triage" && entry["to"] === agent.id);
          return mine && OBSERVABLE_HEALTH.has(event) ? [entry.time + " " + text] : [];
        }
        return entry.agent === agent.id && (entry.kind === "activity" || entry.kind === "phone") ? [entry.time + " " + text] : [];
      });
      const highlights = [...dayTalk, ...dayNotes].slice(-HEARD_TEACHER);
      if (!highlights.length) continue;
      // Immutable system prompt across days so nightly dream reflections reuse the prefix cache.
      const system = "You are " + agent.name + (agent.role ? ", " + agent.role : "") + ". At midnight at the end of the day,"
        + " write a brief 1-2 sentence first-person reflection summarizing what mattered most today (conversations, something funny or kind, worries, promises, or health) to keep in memory for tomorrow. " + IN_WORLD;
      const prompt = "What happened on " + prevLabel + ":\n" + highlights.join("\n") + "\n\nReflection:";
      void options.track((async () => {
        const raw = await model(system, prompt, "dream");
        const reflection = inWorld(spokenLine(raw, agent.name, { maxLength: LONGEST_TEACHER, rich: true }));
        if (reflection) await remember(agent.id, "Nightly reflection (" + prevLabel + "): " + reflection, true);
      })()).catch(options.onFailed);
    }
  };

  const checkNewDay = (): void => {
    const day = view.day;
    if (day === undefined) return;
    if (lastDay === undefined) { lastDay = day; return; }
    if (day > lastDay) {
      const previousDay = lastDay;
      lastDay = day;
      consolidateNight(previousDay, day);
    }
  };

  const noteActivities = (): void => {
    for (const agent of agents) {
      if (agent.body === "llm") continue;
      const where = view.where(agent.id);
      const act = where.moving || where.sleeping ? "" : where.activity ?? "";
      const prev = lastActivity.get(agent.id);
      if (act === prev) continue;
      lastActivity.set(agent.id, act);
      if (!seededActs || !act || !where.place || !NOTEWORTHY_ACT.has(act)) continue;
      const phrase = activityPhrase(act);
      if (!phrase) continue;
      world.log("activity", { agent: agent.id, place: where.place, activity: act, text: nameOf(agent.id) + " started " + phrase });
    }
    seededActs = true;
  };

  const contagion = options.contagion
    ? createContagion(options.contagion, agents.map((agent) => ({ id: agent.id, name: agent.name, home: agent.home, age: agent.age, body: agent.body })), {
      log: (fields) => world.log("health", fields),
      act: (agentId, text, reason, go) => options.onAct(agentId, specOf(agentId)?.body ?? "mechanical", text, reason, go),
      remember: (agentId, text) => remember(agentId, text, true),
      placeName: (id) => placeName(view, id),
      ...(options.onWake && { wake: options.onWake }),
    }, seededRng(options.seed + "/contagion"))
    : undefined;

  const talk = !agents.some((agent) => options.speak(agent)) ? undefined : roomTalk({
    agents,
    view, roomOf: world.roomOf,
    startDate: options.startDate,
    cast: (id) => [options.cast(id), placeScene(world.placeOf(id), world.of(id))].filter(Boolean).join(" "),
    news: (place, since) => placeNews(world.record, place, since, world.nameOf, (id) => world.placeOf(id)?.id, elapsedNow()),
    subjects: (id) => placeSubjects(world.placeOf(id)),
    memories: async (agentId, cue, recentlyUsed) => {
      try { return recallMemories(await options.track(listMemories(mind, agentId)), cue, memoryCap, false, recentlyUsed); } catch { return []; }
    },
    ...(contagion && { health: (agentId) => contagion.describe(agentId, (id) => view.where(id)) }),
    priority: (placeId) => {
      const clinical = contagion?.urgency(placeId, (id) => view.where(id)) ?? 0;
      const focusBoost = options.focusPlace && placeId === options.focusPlace && lastSpokenPlace !== placeId ? 1 : 0;
      return clinical + focusBoost;
    },
    localModel: options.localModel,
    councilMode: options.councilMode,
    // Serialize to 1 room on a single local browser GPU, and allow 4 active teacher rooms so breakfast/shop conversations run in parallel without stalling replies.
    maxConcurrent: options.localModel ? 1 : 4,
    speak: options.speak,
    heard: (agent) => talkOf(world.of(agent), agent).slice(-heardCap).map((line) => (line.heard ? line.from : nameOf(line.from)) + ": \u201c" + line.text + "\u201d"),
    say: (agent, text) => {
      const heard = world.speak(agent, text, "normal");
      const place = view.where(agent).place;
      if (!place) return;
      options.transcript(agent, place, text);
      recordSalient(agent, place, text, heard.heardDetails);
    },
    said: (agent, place, text, trace) => {
      lastSpokenPlace = place;
      records.trace(trace);
      options.onSay(agent, place, placeName(view, place), text, trace.beat, trace.time);
    },
    deliberated: (council) => {
      records.council(council);
      options.onCouncil(council);
      if (council.winner === "Shadow" && council.note) {
        remember(council.agent, "At " + stampNow() + ", your Shadow broke through and you finally said: \"" + council.said + "\"");
      }
    },
    inner: options.onInner,
    failed: options.onFailed,
  });

  return {
    mustIsolate: (agentId: string): boolean => contagion?.mustIsolate(agentId) ?? false,
    health: (agentId: string): string => contagion?.describe(agentId, (id) => view.where(id)) ?? "",
    onPhone: (callerId: string, toId: string): void => {
      contagion?.recordCall107(callerId, toId, elapsedNow(), stampNow(), (id) => view.where(id));
    },
    onHand: (giverId: string, toId: string, itemLabel: string): void => {
      if (/\b(?:masks?|paracetamol|triage|thermometer|oximeter|medicine|kit)\b/i.test(itemLabel)) {
        contagion?.treatPatient(giverId, toId, elapsedNow(), stampNow(), (id) => view.where(id));
      }
    },
    onSaid: (agent: string, place: string, text: string, heardDetails: readonly HeardDetail[]): void => {
      recordSalient(agent, place, text, heardDetails);
    },
    step(beat: number): void {
      checkNewDay();
      noteActivities();
      contagion?.step(elapsedNow(), stampNow(), (id) => view.where(id));
      talk?.(beat);
    },
  };
}
