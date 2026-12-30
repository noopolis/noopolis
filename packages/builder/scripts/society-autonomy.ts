import { walkingSecondsLeft } from "./society-home-rooms.ts";
import { decisionClock } from "./society-decision-clock.ts";
import { remainingWait, withClockWait } from "./society-wait-clock.ts";
import { applauseInRange, streetSound } from "./society-public-sound.ts";
import { attentionQueue } from "./society-attention-queue.ts";
import { visitPlan } from "./society-continuity.ts";
import { audibleFor, conversationCue, REACTION, spokenCue, turnRecorder } from "./society-turn-evidence.ts";
import { tableAttention } from "./society-shared-attention.ts";
import { createTasks, type HomeTask, type TaskObserver } from "./society-tasks.ts";
import { breaksQuiet, reactionSeconds, speechAttention } from "./society-wake-policy.ts";
// Zero turn orchestration or topic scripting: agents wake on physical stimuli (hearing, arrivals, phone calls,
// health, schedule legs, or their own staggered rhythm) and freely choose to act, speak, or stay quiet (`wait`).
import { OPEN_ENDED_WORK, networkName, reachableNetworks, type NetworkSpec, type WakeParts } from "@noopolis/model";
import { hash, type AgentMindSpec, type WorldView } from "./society-bodies.ts";
import { activityPhrase, dayStamp, nowDoing } from "./society-focus.ts";
import { listMemories } from "./society-memory.ts";
import { recallMemories } from "./society-memory-recall.ts";
import { networkRoom } from "./society-networks.ts";
import type { MoltnetTransport, SocietyModule } from "./society-payload.ts";
import type { World, WorldEntry } from "./society-world.ts";

export type { WakeSignal } from "./society-attention-queue.ts";
interface WakeAnchor { place: string; day: number; people: string; holding: string; things: string; health: string; count: number }

const QUIET_ACT = new Set(["read", "work", "tinker", "call", "scroll", "bath", "sew", "sewing", "reading", "working"]);

const HIGH_WAKE = /\b(?:called|a message|offered|health|emergency|107|cough|fever|symptoms|civic|bumped into|walking with|heading (?:out|downstairs) to|waiting downstairs to|abruptly|woke you)\b/i;
const MED_WAKE = /^(?:blocked action|bathroom door opened|shared table|arrived|neighbor arrived|.+ stopped using the |.+ is (?:ready|free)|it is |schedule|woke up|browsing|moved room|finished typing|finished task|finished checkout)/i;

const priorityOf = (reason: string): number => (HIGH_WAKE.test(reason) ? 3 : MED_WAKE.test(reason) ? 2 : 1);

const stripAccents = (text: string): string => text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
const cueWords = (text: string): Set<string> =>
  new Set(stripAccents(text).replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((word) => word.length >= 4));

export interface AutonomyOptions {
  onTaskEnd?: TaskObserver;
  mind: SocietyModule; world: World; view: WorldView;
  transport: Pick<MoltnetTransport, "roomMessages">;
  networks?: readonly NetworkSpec[] | undefined; agents: readonly AgentMindSpec[];
  seed: string; startDate?: string | undefined; track: <T>(work: Promise<T>) => Promise<T>;
}

export function createAutonomy(options: AutonomyOptions) {
  const { mind, world, view, transport, agents, seed } = options;
  const table = tableAttention(world, view);
  const tasks = createTasks(world, options.onTaskEnd, task => {
    if (task.action === "eat") table.finished(task, organicIntervalSec(task.agent));
  });
  const signals = attentionQueue(world, view);
  const quietUntilSec = new Map<string, number>();
  const clock = decisionClock();
  const lastSpokeSec = new Map<string, number>();
  const lastPeers = new Map<string, { place?: string | undefined; ids: Set<string>; minute: number }>();
  const firedLegs = new Set<string>();
  const recentRecalls = new Map<string, string[]>();
  const anchors = new Map<string, WakeAnchor>();
  const networks = options.networks ?? [];
  const street = streetSound();
  let prevNowSec = -Infinity;

  const nowSec = (at: number): number => {
    if (view.simTimeSec !== undefined && Number.isFinite(view.simTimeSec)) return view.simTimeSec;
    if (view.simSecondsPerTick && view.simSecondsPerTick > 0) return (view.tick ?? at) * view.simSecondsPerTick;
    return ((view.day ?? 0) * 1440 + view.minute) * 60 + at * 10;
  };

  const roomKeyOf = (id: string, placeId = view.where(id).place): string | undefined => {
    if (placeId) return placeId + "/" + (world.roomOf(id) ?? "");
    const near = world.passingNear(id)[0];
    return near ? "passing:" + (id < near.id ? id + "|" + near.id : near.id + "|" + id) : undefined;
  };

  const peersIn = (placeId: string | undefined, excludeId: string): AgentMindSpec[] => {
    if (!placeId) return [];
    const myRoom = world.roomOf(excludeId);
    return agents.filter((agent) => {
      if (agent.id === excludeId) return false;
      const w = view.where(agent.id);
      if (world.sleeping(agent.id) || w.moving || w.place !== placeId) return false;
      const theirRoom = world.roomOf(agent.id);
      return !myRoom || !theirRoom || myRoom === theirRoom;
    });
  };

  const organicIntervalSec = (id: string): number => {
    const here = view.where(id);
    const peers = peersIn(here.place, id);
    const act = here.activity;
    const min = act && QUIET_ACT.has(act) ? 7 : peers.length ? 4 : 5;
    return min * 60 + hash(seed + "/rhythm/" + id + "/" + view.minute) % 41 - 20;
  };

  const startTask = (id: string, action: string, durationSec: number, at = 0, data?: Pick<HomeTask, "place" | "room" | "prop" | "taskId" | "toolId" | "materialId" | "portionSec" | "resumedFrom">) => {
    const info = data ?? { taskId: "task-" + world.record.length, place: world.placeOf(id)?.id ?? "", room: world.roomOf(id) ?? "", prop: "" };
    const station = world.roomOf(id) === "open room" ? { zone: info.room, room: "open room" } : {};
    const task = { ...info, ...station, agent: id, action, durationSec, startedSec: nowSec(at) };
    tasks.start(task);
    table.start(task, other => wake(other, "shared table", at));
    if ((signals.get(id)?.priority ?? 0) < 3) signals.forgetSignal(id);
  };
  const advanceTasks = (at = 0) => {
    const now = nowSec(at);
    for (const id of tasks.advance(now)) if (!signals.get(id)) signals.add(id, { priority: 2, reason: "finished task", readySec: now });
  };

  const wake = (id: string, reason: string, atBeat = 0): void => {
    // Refresh available actions, exits and belongings when a physical attempt failed.
    if (reason === "blocked action") anchors.delete(id);
    const greeting = /\bwoke up\b/i.test(reason);
    const task = tasks.current(id);
    // A newcomer is visible during everyday work. Attention does not cancel the task or require a greeting.
    const conversation = task && !QUIET_ACT.has(task.action) && task.room !== "bathroom"
      && (reason === "entered room" || (reason === "heard" && world.of(id).heard.at(-1)?.band === "clear"
        && (task.action === "eat" || peersIn(view.where(id).place, id).length === 1)));
    const noticed = task && reason === "heard" && task.room !== "bathroom" && task.action !== "call"
      && breaksQuiet(world.of(id), task.startedSec);
    const interrupt = conversation || noticed || (task && reason === "schedule") || /^(?:at |it is |chosen wait elapsed$)/i.test(reason) || (world.of(id).waitingFor && /^(heard|entered room|neighbor arrived)/i.test(reason));
    const priority = interrupt || greeting || (task && /^(?:heard\?|arrived\b)/i.test(reason)) ? 3 : reason === "heard?" ? 2 : priorityOf(reason);
    if (task && priority < 3) return;
    const now = nowSec(atBeat);
    const h = hash(seed + "/lag/" + id + "/" + atBeat + "/" + reason);
    const targetSec = speechAttention(reason, world.of(id).heard.at(-1), now, h) ?? reactionSeconds(reason, priority, greeting, h);
    signals.add(id, { priority, reason, readySec: now + targetSec });
  };

  const checkScheduleLegs = (spec: AgentMindSpec, at: number): void => {
    const day = view.day ?? 0;
    for (const meal of spec.meals ?? []) {
      const key = spec.id + "/" + day + "/" + meal.kind + "/" + meal.start;
      if (view.minute < meal.start || view.minute >= meal.end || firedLegs.has(key)) continue;
      firedLegs.add(key);
      world.of(spec.id).notes.push("It is " + meal.kind + " time at home.");
      wake(spec.id, "it is " + meal.kind, at);
    }
    for (const leg of spec.day ?? []) {
      const key = spec.id + "/" + day + "/" + leg.at;
      if (firedLegs.has(key)) continue;
      if (view.minute >= leg.at - 1 && view.minute <= leg.at + 2) {
        firedLegs.add(key);
        if (!visitPlan(world, spec, view).reached.has(leg.at)) wake(spec.id, "schedule", at);
      }
    }
  };

  /** Picks which autonomous LLM agents wake at `at` using pure physical stimuli + staggered organic intervals.
   * Select at most one person per room per beat. Utterances can still overlap. */
  const selectWakes = (at: number, busy: ReadonlySet<string>): AgentMindSpec[] => {
    const now = nowSec(at);
    world.speech.advance();
    advanceTasks(at);
    // Only a clock reset invalidates due times. Busy agents and rooms already limit outstanding work.
    if (now < prevNowSec - 5) {
      signals.clear();
      world.roomWalks.clear();
      for (const agent of world.state.values()) { agent.waitingFor = undefined; delete agent.clockWait; delete agent.stopWait; delete agent.stopSeen; }
      quietUntilSec.clear();
      clock.reset();
      firedLegs.clear();
      table.reset();
      street.reset();
    }
    prevNowSec = now;
    street.observe(world, view);

    const busyRooms = new Set<string>();
    for (const id of busy) {
      const key = roomKeyOf(id);
      if (key) busyRooms.add(key);
    }
    const candidates: { spec: AgentMindSpec; roomKey?: string | undefined; priority: number; fromSignal: boolean }[] = [];
    for (const spec of agents) {
      if (spec.body !== "llm") continue;
      const here = view.where(spec.id);
      if (world.sleeping(spec.id)) { clock.forget(spec.id); signals.forgetMovement(spec.id); continue; }
      if (street.first(world, view, spec.id) && !signals.get(spec.id)) {
        signals.add(spec.id, { priority: 1, reason: "street applause", readySec: now + 1 + hash(seed + "/street/" + spec.id) % 8 });
      }
      if (signals.get(spec.id)?.reason === "street applause" && !applauseInRange(view, world, spec.id)) signals.forgetSignal(spec.id);
      if (busy.has(spec.id)) continue;
      const me = world.of(spec.id);
      // A speaker finishes their own line. Listeners can still react to independent events.
      if ((me.said.at(-1)?.untilSec ?? 0) > now) continue;
      checkScheduleLegs(spec, at);
      if (signals.get(spec.id)?.reason === "shared table" && !table.stillVisible(spec.id, now)) signals.forgetSignal(spec.id);
      const signal = signals.get(spec.id);
      // A call can reach a walker. Movement still constrains what the body can do.
      if ((here.moving || walkingSecondsLeft(world, spec.id) > 0) && (!signal || signal.priority < 3)) continue;
      const roomKey = roomKeyOf(spec.id, here.place);
      if (signal) {
        if (now < signal.readySec) continue;
        if (signal.priority === 1 && here.activity && QUIET_ACT.has(here.activity)) {
          signals.forgetSignal(spec.id);
          continue;
        }
        candidates.push({ spec, roomKey, priority: signal.priority, fromSignal: true });
        continue;
      }
      const active = tasks.current(spec.id);
      // Ordinary attention can return during open-ended work. A private decision
      // does not end the task. External events and due reminders have priority above.
      if (active && !OPEN_ENDED_WORK.has(active.action) && (active.action !== "eat" || !peersIn(here.place, spec.id).length)) continue;
      if (active && me.clockWait && !me.clockWait.signaled) continue;
      const restUntil = quietUntilSec.get(spec.id) ?? -Infinity;
      if (now < restUntil) continue;
      let due = clock.due(spec.id);
      if (due === undefined) {
        const peers = peersIn(here.place, spec.id);
        const initialSpan = peers.length ? 75 : 210;
        const initialOffset = 15 + (hash(seed + "/init/" + spec.id) % initialSpan);
        due = now + initialOffset;
        clock.schedule(spec.id, now, initialOffset, "initial");
      }
      if (now >= due) {
        candidates.push({ spec, roomKey, priority: 0, fromSignal: false });
      }
    }
    candidates.sort((a, b) =>
      b.priority - a.priority
      || (lastSpokeSec.get(a.spec.id) ?? -Infinity) - (lastSpokeSec.get(b.spec.id) ?? -Infinity)
      || (hash(seed + "/tie/" + at + "/" + a.spec.id) - hash(seed + "/tie/" + at + "/" + b.spec.id)));
    const pickedRooms = new Set<string>(busyRooms);
    const chosen: AgentMindSpec[] = [];
    for (const item of candidates) {
      if (item.roomKey && pickedRooms.has(item.roomKey)) continue;
      if (item.roomKey) pickedRooms.add(item.roomKey);
      // A busy room defers everyone else. Only the chosen person had a turn.
      clock.select(item.spec.id, at, now, item.fromSignal ? signals.get(item.spec.id)?.readySec : undefined);
      if (item.fromSignal) signals.consume(item.spec.id);
      else clock.schedule(item.spec.id, now, organicIntervalSec(item.spec.id));
      world.of(item.spec.id).waitingFor = undefined;
      quietUntilSec.delete(item.spec.id);
      chosen.push(item.spec);
    }
    return chosen;
  };

  const noteOutcome = (id: string, at: number, spoke: boolean, acted: boolean, waitingFor?: string): void => {
    const now = nowSec(at);
    if (spoke) lastSpokeSec.set(id, now);
    world.of(id).waitingFor = waitingFor;
    const remaining = remainingWait(world.of(id), now, acted);
    if (!waitingFor && remaining === undefined && (spoke || acted)) {
      quietUntilSec.delete(id);
      clock.schedule(id, now, organicIntervalSec(id));
      return;
    }
    const delay = remaining ?? (waitingFor ? 4 * 60 + hash(seed + "/rest/" + id + "/" + at) % 121 : organicIntervalSec(id));
    quietUntilSec.set(id, now + delay);
    clock.schedule(id, now, delay, remaining !== undefined || waitingFor ? "waiting" : "routine");
  };

  const enrichWake = async (spec: AgentMindSpec, parts: WakeParts, castText: string, healthText: string, sleepOrLines: string | readonly string[] = "", extraMemories: readonly string[] = [], phoneLines: readonly string[] = []) => {
    const me = world.of(spec.id);
    const here = view.where(spec.id);
    const stamp = dayStamp(view.day, view.time, options.startDate);
    parts.time = stamp;
    const doing = spec.body === "llm" ? "" : nowDoing(spec, view, here.activity);
    const compactCast = parts.people.length && world.placeOf(spec.id)?.kind === "home" ? castText.replace(/\s*With you at [\s\S]*$/, "").trim() : castText;
    parts.where = [parts.where, compactCast, doing, healthText].filter(Boolean).join(" ");

    const { selected } = audibleFor(world, spec.id, view.minute);
    const heardLines = selected.map(entry => spokenCue(entry, view.minute, here.place));
    // 2. Direct room signs and unread Agora/network posts so agents never burn extra `read()` round-trips.
    const signLines: string[] = [];
    const unseenSigns = world.signsInSight(spec.id).filter((sign) => !me.seenSigns.has(sign));
    for (const sign of unseenSigns) me.seenSigns.add(sign);
    if (unseenSigns.length) signLines.push("Signs: " + unseenSigns.join(" | "));
    const postLines: string[] = [];
    if (networks.length) {
      const reach = reachableNetworks(networks, { id: spec.id, items: me.items }, here.place ? { place: here.place, moving: false } : { moving: true });
      for (const net of reach) {
        const room = networkRoom(net.id);
        const cursor = world.cursor(spec.id, room);
        const page = await transport.roomMessages(room, { limit: 200 }, { token: spec.id + "-token" });
        if (page.messages.length <= cursor) continue;
        world.setCursor(spec.id, room, page.messages.length);
        for (const msg of page.messages.slice(cursor).slice(-4)) {
          if (msg.from?.id === spec.id) continue;
          const text = msg.parts.map((part) => part.text ?? "").join("").trim();
          if (text) postLines.push("On " + networkName(net) + ", " + (msg.from?.id ? world.nameOf(msg.from.id) : "Someone") + " posted: \u201c" + text + "\u201d");
        }
      }
    }

    // 3. Two observations reveal a change of view, not where someone went.
    const roomKey = roomKeyOf(spec.id, world.placeOf(spec.id)?.id);
    const nowPeerIds = new Set(agents.filter(a => a.id !== spec.id && world.inSight(spec.id, a.id)).map(a => a.id));
    const prevPeers = lastPeers.get(spec.id);
    const presenceNotes: string[] = [];
    if (roomKey && prevPeers && prevPeers.place === roomKey && ((view.minute - prevPeers.minute + 1440) % 1440) <= 1) {
      const entered = [...nowPeerIds].filter((id) => !prevPeers.ids.has(id)).map(id => world.nameOf(id));
      const left = [...prevPeers.ids].filter((id) => !nowPeerIds.has(id)).map(id => world.nameOf(id));
      if (entered.length) presenceNotes.push("Now in view: " + entered.join(", ") + ".");
      if (left.length) presenceNotes.push("No longer in view: " + left.join(", ") + ".");
    }
    lastPeers.set(spec.id, { place: roomKey, ids: nowPeerIds, minute: view.minute });

    // 4. Cue-triggered involuntary memory recall (skip recent <=20m verbatim chat logs already in working memory).
    const atShop = world.placeOf(spec.id)?.kind === "shop";
    const shopCue = atShop ? (world.placeOf(spec.id)?.name ?? "") + " " + (me.spot ?? "aisle flour milk bread") : "";
    const cueText = [...selected.map((entry) => entry.text), ...phoneLines, ...postLines, ...presenceNotes, healthText, shopCue].filter(Boolean).join(" ");
    const memoryNotes: string[] = [];
    const cueSet = cueWords(cueText);
    if (cueSet.size >= 2) {
      try {
        const bank = await options.track(listMemories(mind, spec.id));
        if (bank.length > 12 || (atShop && bank.length > 0)) {
          const recent = new Set(recentRecalls.get(spec.id) ?? []);
          const candidates = recallMemories(bank, cueText, 6, false, recent);
          for (const rawItem of candidates) {
            const item = rawItem.replace(/^\[(?:semantic|procedural|prospective|tom):[^\]]+\]\s*/i, "").trim();
            if (!item || recent.has(item.toLowerCase())) continue;
            const logHit = /^At Day \d+ \([^)]+\),\s*(\d{2}):(\d{2})\s+in\s+/.exec(item);
            if (logHit && ((view.minute - (Number(logHit[1]) * 60 + Number(logHit[2])) + 1440) % 1440) <= 20) continue;
            if (selected.some((entry) => entry.text.length >= 12 && item.includes(entry.text))) continue;
            let overlap = 0;
            for (const word of cueWords(item)) if (cueSet.has(word)) overlap += 1;
            if (overlap >= 2) memoryNotes.push(item);
            if (memoryNotes.length >= 2) break;
          }
          if (memoryNotes.length) recentRecalls.set(spec.id, [...(recentRecalls.get(spec.id) ?? []), ...memoryNotes.map((m) => m.toLowerCase())].slice(-10));
        }
      } catch { /* ignore recall errors */ }
    }

    const existing = parts.news.filter((item) =>
      !/\b(?:line(?:s)? heard|notice(?:s)?|post(?:s)? on |message(?:s)? to your phone)\b/i.test(item)
      && !selected.some(entry => item.includes("said: “" + entry.text + "”")));
    const remainingRead = me.heard.some(e => !e.read && e.band === "gist");
    const extraRead = remainingRead ? ["You heard faint talk nearby. Use read."] : [];
    const sleepBlock = typeof sleepOrLines === "string" ? (sleepOrLines ? [sleepOrLines] : []) : [...sleepOrLines].filter(Boolean);
    const seenMems = new Set<string>();
    const allMems = [...extraMemories, ...memoryNotes].filter((m) => { const k = m.toLowerCase(); if (seenMems.has(k)) return false; seenMems.add(k); return true; }).slice(0, 3);
    const memBlock = allMems.length ? ["Comes to mind: " + allMems.join(" | ")] : [];
    const actHint = !heardLines.length && !phoneLines.length && spec.body !== "llm" && here.activity ? ["Activity: " + activityPhrase(here.activity) + "."] : [];
    parts.news = [tasks.description(spec.id, nowSec(0)), ...sleepBlock, ...presenceNotes, ...heardLines, ...phoneLines, ...postLines, ...signLines, ...existing, ...extraRead, ...memBlock, ...actHint, conversationCue(selected, view.minute)].filter(Boolean);
    for (const entry of selected) entry.read = true;
    return selected;
  };

  /** Formats either a compact full-room anchor wake (on first wake, room change, new day, or every 6 wakes)
   * or a tiny diff-only delta wake while staying in the exact same room. */
  const formatPrompt = (spec: AgentMindSpec, parts: WakeParts, healthText: string, compact: boolean): string => {
    if (!compact) return mind.formatWorldWake(parts);
    const currentPlace = world.placeOf(spec.id);
    const basePlace = view.where(spec.id).place ?? (view.where(spec.id).moving ? "moving:" + (view.where(spec.id).to ?? "") : "outside");
    const place = basePlace + "/" + (world.zoneOf(spec.id) ?? world.of(spec.id).spot ?? "");
    const day = view.day ?? 0;
    const staffHere = Boolean(currentPlace && world.isStaff(spec.id, currentPlace));
    const people = parts.people.join(", ");
    const holding = parts.holding
      .map((item) => item.replace(/^phone \(check balance or transfer \{amount\} to \{person\} or pay off card \{amount\}\)$/, "phone (check balance / transfer {amount} to {person})"))
      .join(", ");
    const things = parts.things
      .filter((item) => !(staffHere && /^checkout till:\s*buy /i.test(item)))
      .map((item) => (/^wardrobe:\s*wear /i.test(item) ? "wardrobe: wear/take off coat, sweater, raincoat, hat, umbrella" : item))
      .join(", ");
    const prev = anchors.get(spec.id);
    const full = !prev || prev.place !== place || prev.day !== day || prev.count >= 6;
    anchors.set(spec.id, { place, day, people, holding, things, health: healthText, count: full ? 1 : prev.count + 1 });
    // What the person just settled on closes the wake, so it is never lost inside a crowded "New:" line.
    const isStance = (line: string): boolean => line.startsWith("Privately settled") || line.startsWith(REACTION);
    const stanceLines = parts.news.filter(isStance), otherNews = parts.news.filter((line) => !isStance(line));
    if (full) {
      return [
        parts.time + ". " + parts.where,
        parts.rules.length ? "Rules: " + parts.rules.join(" ") : "",
        people ? "People: " + people + "." : "",
        things ? "Things: " + things + "." : "",
        holding ? "Holding: " + holding + "." : "",
        parts.reach.length ? "Reach: " + parts.reach.join(", ") + "." : "",
        otherNews.length ? "New: " + otherNews.join(" ") : "",
        parts.exits.length ? "Exits: " + parts.exits.join(", ") + "." : "",
        ...stanceLines,
      ].filter(Boolean).join("\n");
    }
    const delta = [
      view.time + ".",
      people !== prev.people ? "People: " + (people || "none") + "." : "",
      holding !== prev.holding ? "Holding: " + (holding || "none") + "." : "",
      things !== prev.things ? "Things: " + (things || "none available") + "." : "",
      healthText && healthText !== prev.health ? "Health: " + healthText : "",
      ...otherNews,
    ].filter(Boolean);
    if (delta.length === 1 && !stanceLines.length) delta.push("Quiet here.");
    return [...delta, ...stanceLines].join("\n");
  };

  const formatDeltaWake = (...params: Parameters<typeof formatPrompt>) =>
    withClockWait(world.of(params[0].id), formatPrompt(...params), world.seconds());
  const record = turnRecorder(noteOutcome, wake, nowSec, id => !!tasks.current(id) || view.where(id).moving);
  const recordTurn = (id: string, at: number, own: readonly WorldEntry[], waitingFor?: string) => {
    signals.settled(id, own, nowSec(at), waitingFor);
    record(id, at, own, waitingFor);
    if (clock.afterTurn(world, agents.find(a => a.id === id), at, nowSec(at), own)) quietUntilSec.delete(id);
  };
  return { wake, tasks, startTask, advanceTasks, selectWakes, wakeTiming: clock.timing, noteOutcome, recordTurn, enrichWake, formatDeltaWake };
}
