// Room talk, the floor for the smallest models: agents with a voice or an inner mind who share a place talk, one short
// line at a time, each line answering what was said. Lines go through say, so the hearing rule applies to them too. It
// needs no tools, only a chat model, so it works on any body (a mechanical one too). A person with inner parts holds a
// private council first (`society-council.ts`) and says the line it settles on.
import { placeName, voiceRule, type AgentMindSpec, type WorldView } from "./society-bodies.ts";
import { homeRoomOf } from "./society-home-rooms.ts";
import { deliberate, type Council, type CouncilPush, type CouncilStep, type ModelAsk } from "./society-council.ts";
import { shouldConveneCouncil, type CouncilMode } from "./society-council-gate.ts";
import { inWorld, IN_WORLD } from "./in-world.ts";
import { activityPhrase, dayStamp, FOCUS, FOCUS_TEACHER, nowDoing } from "./society-focus.ts";
import { LONGEST_TEACHER, spokenLine } from "./society-talk-line.ts";
import { hasInterruptiveNews, PACE_SOCIAL, REST, talkPaceMinutes, talkPulse } from "./society-talk-pulse.ts";
import { avoidRule, mentions, notAReply, spentSubjects, talkedAbout, vocabulary, type PlaceLine, type TurnedDown } from "./society-talk-repeats.ts";

export { spokenLine } from "./society-talk-line.ts";
export { repeats } from "./society-talk-repeats.ts";

/** Everything behind one line said aloud, for the observer: each reply asked of the model with its prompt, the
 * parts' pushes and whom the person followed (none for a plain voice), and the tries turned down before it. */
export interface LineTrace {
  agent: string; place: string; time: string; beat: number; said: string;
  asks: ModelAsk[]; pushes: CouncilPush[]; winner: string; note?: string; turnedDown: TurnedDown[];
}

/** A council step, or the line a council settled on turned down (`dropped`), and why. */
export type InnerStep = CouncilStep | { dropped: string; why: string };

/** The room lines a compact local browser model reads before it answers. */
export const HEARD = 6;
/** Expanded conversation window for frontier/endpoint teacher models (`localModel === false`). */
export const HEARD_TEACHER = 16;
/** Beats between two lines in one place, so a room talks at a walking pace. */
export const PAUSE = 2;
/** Failed tries by the one whose turn it is before anyone else present may speak instead. */
export const PATIENCE = 5;

export interface TalkOptions {
  agents: readonly AgentMindSpec[];
  view: WorldView;
  roomOf?: (id: string) => string | undefined;
  cast: (id: string) => string;
  /** The conversation the agent took part in, as "Name: text", oldest first: what it heard and what it said itself. */
  heard: (agent: string) => string[];
  /** Says the line aloud where the agent stands. */
  say: (agent: string, text: string) => void | Promise<void>;
  /** One reply from the agent's model (its own for an inner mind, else the narrator's) for this system prompt and prompt;
   * null when it has none, so it stays out of the talk. */
  /** The speaker's model; `part` names the inner part a council call is for, none for the line itself. */
  speak: (agent: AgentMindSpec) => ((system: string, prompt: string, part?: string) => Promise<string>) | null;
  /** A line was said, with everything behind it. */
  said: (agent: string, place: string, text: string, trace: LineTrace) => void;
  /** A person's private council before its line; only the observer sees it. */
  deliberated?: (council: Council) => void;
  /** Each step of a council on the beat it began as it happens, and a council's line turned down. */
  inner?: (agent: string, beat: number, step: InnerStep) => void;
  failed: (error: unknown) => void;
  /** What happened in a place since minute `since` (an order made or served), in a few words each. */
  news?: (place: string, since: number) => string[];
  /** The named things the agent's place offers to talk about (its menu): one the talk keeps coming back to is spent. */
  subjects?: (agent: string) => string[];
  /** Personal memories recalled from Mneme for this speaker and scene cue. */
  memories?: (agent: string, cue: string, recentlyUsed?: ReadonlySet<string>) => Promise<string[]> | string[];
  /** Current bodily/health status for this speaker (symptoms, treatment, exposure anxiety). */
  health?: (agent: string) => string;
  /** Optional priority bonus per place (higher runs sooner when turns are queued across multiple rooms). */
  priority?: (place: string) => number;
  /** Caps simultaneous room deliberations (use 1 on a single local browser GPU so rooms finish cleanly in round-robin). */
  maxConcurrent?: number;
  /** Optional ISO start date ("2020-03-25") so multi-day runs show the day of lockdown in prompts. */
  startDate?: string | undefined;
  /** When false (frontier/endpoint teacher model), expands context to HEARD_TEACHER and lifts 0.6B brevity caps. */
  localModel?: boolean;
  /** Whether residents with inner parts convene a full council on every line ("always") or selectively ("selective"). */
  councilMode?: CouncilMode | undefined;
}

/** Immutable per-speaker system prompt for direct room talk so server-side prefix caches hit across every turn. */
export function talkSystem(
  speaker: Pick<AgentMindSpec, "name" | "role" | "story" | "duties" | "soul">,
  teacher: boolean,
): string {
  const identity = teacher
    ? "You are " + speaker.name + (speaker.role ? ", " + speaker.role : "") + "."
      + (speaker.story ? " " + speaker.story : "")
      + (speaker.duties ? " " + speaker.duties : "")
    : "You are " + speaker.name + (speaker.role ? ", " + speaker.role : "") + "."
      + (speaker.duties ? " " + speaker.duties : "")
      + (speaker.story ? " " + speaker.story : "");
  return identity
    + " " + (teacher ? FOCUS_TEACHER : FOCUS)
    + (teacher
      ? " Speak naturally as yourself. Often just 4-15 words (a quick reaction, tease, or answer); usually 1-2 short sentences; up to 4-5 sentences only when actually telling a story or sharing a vivid memory."
        + " Answer the last thing said (or open casually from what is right in front of you if nobody has spoken yet). Stay on one thread, add a small detail, tease, or let it shift naturally. Do not greet again, do not bundle three separate topics into one turn, and never sound like an assistant ('I cannot confirm from here'). "
      : " Speak as yourself in one line, under 20 words."
        + " Answer the last thing said (or open with what you are here for right now if nobody has spoken yet), then carry it on: news, a question, a next step, a problem."
        + " If the talk drifted off into fancy, bring it back to what you are here for. Do not greet again. ")
    + IN_WORLD + voiceRule(speaker);
}

/** What the room already went over today, so the next line picks up another part of the work: the subjects it wore out
 * stay out, and the ones not raised yet are offered instead. */
const covered = (words: readonly string[], spent: readonly string[], open: readonly string[]): string =>
  (words.length || spent.length ? " Already talked about here today: " + [...spent, ...words].join(", ") + ". Bring up something else you are here for: "
    + [...open, "someone here", "your next task"].join(", ") + "." : "") + (spent.length ? " Leave " + spent.join(" and ") + " be until something new happens to it." : "");

const textOf = (line: string): string => line.slice(line.indexOf(": ") + 2).replace(/[“”]/g, "");
const stripSpeaker = (line: string): string => line.replace(/^[^:\n]{1,40}:\s+/, "");

/** Starts the talk; call the returned function once per beat. */
export function roomTalk(options: TalkOptions): (beat: number) => void {
  const { agents, view } = options;
  // The beat each agent last spoke a line, and last tried to.
  const spoke = new Map<string, number>();
  const tried = new Map<string, number>();
  const busy = new Set<string>();
  const lastLine = new Map<string, number>();
  const lastTurn = new Map<string, number>();
  let turnSeq = 0;
  // Who said the last line in each place, and how often the one owing a reply has failed since.
  const lastSpeaker = new Map<string, string>();
  const misses = new Map<string, number>();
  // Lines a speaker came up with that were no reply, so its next try says something else.
  const turnedDown = new Map<string, TurnedDown[]>();
  // Every line said in each place today, the parts each person followed (capped for 24h+ runs), and accepted speaker turns.
  const today = new Map<string, PlaceLine[]>();
  const won = new Map<string, string[]>();
  const speakerTurns = new Map<string, number>();
  const lastSpokenMinute = new Map<string, number>();
  const lastHealth = new Map<string, string>();
  const recentlyRecalled = new Map<string, string[]>();
  const names = agents.map((agent) => agent.name);
  const placeKind = new Map(view.places.map((p) => [p.id, p.kind]));
  const talkRoomOf = (id: string): string | undefined => {
    const w = view.where(id);
    if (w.sleeping || w.moving || !w.place) return undefined;
    if (placeKind.get(w.place) !== "home") return w.place;
    return w.place + "\0" + (options.roomOf?.(id) ?? homeRoomOf("home", undefined, w.activity, w.sleeping) ?? "living room");
  };
  const placeOfKey = (key: string): string => key.split("\0")[0] ?? key;
  const pulse = talkPulse(options.news);
  const teacher = options.localModel === false;
  const councilMode: CouncilMode = options.councilMode ?? "always";
  const heardCap = teacher ? HEARD_TEACHER : HEARD;
  const recallWindow = teacher ? 12 : 6;
  let now = 0, clockDay = 0, lastClockMinute = -1, lastViewDay: number | undefined = view.day, totalMinute = 0, clockMoved = false;

  const line = async (speaker: AgentMindSpec, place: string, present: readonly AgentMindSpec[], at: number): Promise<string | null> => {
    const model = options.speak(speaker);
    if (!model) return null;
    const cast = options.cast(speaker.id);
    const asks: ModelAsk[] = [];
    const ask = async (system: string, prompt: string): Promise<string> => {
      const reply = await model(system, prompt);
      asks.push({ who: speaker.name, system, prompt, reply });
      return reply;
    };
    const said = today.get(place) ?? [];
    // After a rest in local mode the talk starts fresh; teacher mode keeps 2 trailing lines for continuity.
    const kept = pulse.heard(place, said.length, heardCap, teacher ? 2 : 0);
    const heard = (kept ? options.heard(speaker.id).slice(-kept) : []).map((entry) => entry.replace(/[“”]/g, ""));
    const news = pulse.news(place);
    // A named subject the last lines here kept coming back to is spent until something happens to it (an order, a cup
    // served): naming it is not enough, since a goal or a sign that names it would pull the talk back to it all day.
    const subjects = options.subjects?.(speaker.id) ?? [];
    const spent = spentSubjects(said, subjects, news), open = subjects.filter((subject) => !said.some((line) => mentions(line.text, subject)));
    const others = present
      .filter((agent) => agent.id !== speaker.id)
      .map((agent) => agent.name + (agent.role && (!teacher || !agent.home || agent.home !== speaker.home) ? " (" + agent.role + ")" : ""))
      .join(", ");
    const avoid = turnedDown.get(speaker.id) ?? [];
    const time = view.time;
    const stamp = dayStamp(view.day, time, options.startDate);
    const activity = view.where(speaker.id).activity;
    const doingNow = nowDoing(speaker, view, activity);
    const health = options.health?.(speaker.id) ?? "";
    const prevHealth = lastHealth.get(speaker.id);
    const healthChanged = prevHealth !== undefined ? health !== prevHealth : health.trim().length > 0;
    const cue = [...heard.slice(-3).map(stripSpeaker), ...news, health, activityPhrase(activity)].filter(Boolean).join(" ");
    const recentSet = new Set(recentlyRecalled.get(speaker.id) ?? []);
    const memories = (await options.memories?.(speaker.id, cue, recentSet)) ?? [];
    let text: string | null;
    let council: Omit<Council, "said"> | undefined;
    const useCouncil = Boolean(speaker.parts?.length) && shouldConveneCouncil({
      mode: councilMode,
      parts: (speaker.parts ?? []).map((part) => part.name),
      won: won.get(speaker.id) ?? [],
      speakerTurns: speakerTurns.get(speaker.id) ?? 0,
      saidCount: said.length,
      heard, news, health, healthChanged,
      avoidCount: avoid.length,
      localModel: !teacher,
    });
    if (useCouncil) {
      const where = placeName(view, place);
      const step = (inner: CouncilStep): void => options.inner?.(speaker.id, at, inner);
      const result = await deliberate({
        speaker, others, where, cast,
        doing: [doingNow, news.length ? "Just now here: " + news.join("; ") + "." : ""].filter(Boolean).join(" "),
        time: stamp, heard, ask: model, step, avoid, won: won.get(speaker.id) ?? [],
        talked: teacher ? spent : [...spent, ...talkedAbout(said, names)],
        ...(memories.length && { memories }),
        ...(health && { health }),
        localModel: !teacher,
      });
      asks.push(...result.asks);
      text = inWorld(result.said);
      council = { agent: speaker.id, place, time, beat: at, heard, pushes: result.pushes, winner: result.winner, ...(result.note && { note: result.note }) };
    } else {
      // Static identity & style live in `system` for prefix caching; dynamic scene, schedule, health, memories and turn
      // directives go into the user prompt right above the conversation transcript.
      const system = talkSystem(speaker, teacher);
      const situation = "It is " + stamp + " and you are at " + placeName(view, place) + " with " + others + "."
        + (cast ? " " + cast : "") + (doingNow ? " " + doingNow : "")
        + (health ? " How you feel right now: " + health : "")
        + (memories.length ? " What you remember: " + memories.join(" | ") + "." : "")
        + (news.length ? " Just now here: " + news.join("; ") + ". Start from that." : "")
        + covered(teacher ? [] : talkedAbout(said, names), spent, open)
        + (heard.length ? "" : teacher ? " Start the conversation naturally." : " Open with what you are here for right now.")
        + avoidRule(avoid);
      const prompt = situation + "\n\n" + (heard.length ? "What was said so far:\n" + heard.join("\n") + "\n" : "") + speaker.name + ":";
      text = inWorld(spokenLine(await ask(system, prompt), speaker.name, teacher ? { maxLength: LONGEST_TEACHER, rich: true } : undefined));
    }
    // A line that says again what was said here today, or what the speaker said recently elsewhere, is no reply; nor is
    // one that opens like a recent line or answers a question with a question.
    const inRoom = new Set(said.map((entry) => entry.text));
    const own = options.heard(speaker.id)
      .filter((entry) => entry.startsWith(speaker.name + ": "))
      .map((entry) => ({ who: speaker.id, text: textOf(entry) }))
      .filter((entry) => !inRoom.has(entry.text))
      .slice(teacher ? -4 : -HEARD);
    const worn = text ? spent.find((subject) => mentions(text ?? "", subject)) : undefined;
    const why = text ? notAReply(text, speaker.id, [...own, ...said], vocabulary([cast, speaker.role ?? "", speaker.duties ?? ""].join(" ")), { names, wornAt: teacher ? 6 : 4 }) || (worn ? "it brings up the " + worn + " again" : "") : "";
    if (!text || why) {
      if (text) turnedDown.set(speaker.id, [...avoid, { text, why }].slice(-3));
      if (council) options.inner?.(speaker.id, at, { dropped: text ?? "", why: why || "it breaks the scene" });
      return null;
    }
    // A reply can finish after the speaker or the last listener has gone to bed or walked to another room.
    const speakerRoom = talkRoomOf(speaker.id);
    const awake = (agent: AgentMindSpec): boolean => {
      const w = view.where(agent.id);
      return !w.sleeping && !w.moving && w.place === place && (!speakerRoom || talkRoomOf(agent.id) === speakerRoom);
    };
    if (!awake(speaker) || !present.some(agent => agent !== speaker && awake(agent))) return null;
    turnedDown.delete(speaker.id);
    await options.say(speaker.id, text);
    if (!awake(speaker)) return null;
    today.set(place, [...said, { who: speaker.id, text }]);
    speakerTurns.set(speaker.id, (speakerTurns.get(speaker.id) ?? 0) + 1);
    lastHealth.set(speaker.id, health);
    if (memories.length) {
      const prev = recentlyRecalled.get(speaker.id) ?? [];
      recentlyRecalled.set(speaker.id, [...prev, ...memories.map((item) => item.trim().toLowerCase())].slice(-recallWindow));
    }
    pulse.answered(place);
    if (council) {
      won.set(speaker.id, [...(won.get(speaker.id) ?? []), council.winner].slice(-64));
      options.deliberated?.({ ...council, said: text, ...(avoid.length && { turnedDown: avoid }) });
    }
    options.said(speaker.id, place, text, {
      agent: speaker.id, place, time, beat: at, said: text, asks, pushes: council?.pushes ?? [], winner: council?.winner ?? "",
      ...(council?.note && { note: council.note }), turnedDown: avoid,
    });
    return text;
  };

  // A try that came to nothing; after REST in a row the place's talk rests until something happens there.
  const miss = (place: string): void => {
    const count = (misses.get(place) ?? 0) + 1;
    misses.set(place, count >= REST ? 0 : count);
    if (count < REST) return;
    pulse.rest(place, totalMinute);
    for (const agent of agents) if (view.where(agent.id).place === place) turnedDown.delete(agent.id);
  };

  const readyByPace = (place: string, present: readonly AgentMindSpec[]): boolean => {
    if (!teacher || !clockMoved) return true;
    const lastAt = lastSpokenMinute.get(place);
    if (lastAt === undefined) return true;
    if (hasInterruptiveNews(pulse.news(place))) return true;
    return totalMinute - lastAt >= talkPaceMinutes(present.map((agent) => view.where(agent.id).activity));
  };

  return (beat) => {
    now = beat;
    // A new day starts the day's talk afresh while keeping monotonic totalMinute across midnight.
    const dayRolled = view.day !== undefined
      ? (lastViewDay !== undefined && view.day > lastViewDay)
      : (lastClockMinute >= 0 && view.minute < lastClockMinute);
    if (dayRolled) {
      if (view.day === undefined) clockDay += 1;
      today.clear();
      pulse.newDay();
    }
    if (view.day !== undefined) lastViewDay = view.day;
    const prevTotal = lastClockMinute >= 0 ? totalMinute : -1;
    lastClockMinute = view.minute;
    totalMinute = (view.day ?? clockDay) * 1440 + view.minute;
    if (prevTotal >= 0 && totalMinute > prevTotal) clockMoved = true;
    const stepMinutes = prevTotal >= 0 ? Math.max(0, totalMinute - prevTotal) : 1;
    const here = new Map<string, AgentMindSpec[]>(), partners = new Map<string, AgentMindSpec[]>(), everyone = new Map<string, AgentMindSpec[]>();
    for (const agent of agents) {
      const where = view.where(agent.id);
      if (where.sleeping || where.moving || !where.place) continue;
      everyone.set(where.place, [...everyone.get(where.place) ?? [], agent]);
      const roomKey = talkRoomOf(agent.id) ?? where.place;
      const talksHere = Boolean((agent.voice || agent.parts?.length) && options.speak(agent));
      if (talksHere) here.set(roomKey, [...here.get(roomKey) ?? [], agent]);
      if (talksHere || agent.body === "llm") partners.set(roomKey, [...partners.get(roomKey) ?? [], agent]);
    }
    pulse.observe(everyone, totalMinute);
    // Round-robin across occupied rooms (with optional priority boost for urgent health/news events),
    // and optional concurrency limit so rooms finish cleanly without bursting simultaneously.
    // In clocked teacher mode, sim-minute `readyByPace` governs room rhythm directly instead of stacking beat-based `PAUSE`.
    const candidates = [...here.entries()].filter(([roomKey, present]) => {
      const place = placeOfKey(roomKey);
      return (partners.get(roomKey)?.length ?? 0) >= 2 && present.length >= 1 && !busy.has(place)
        && ((teacher && clockMoved) || beat - (lastLine.get(place) ?? -PAUSE) >= PAUSE)
        && !pulse.resting(place, totalMinute, today.get(place)?.length ?? 0)
        && readyByPace(place, partners.get(roomKey) ?? present);
    });
    candidates.sort(([a], [b]) => {
      const pa = options.priority?.(placeOfKey(a)) ?? 0, pb = options.priority?.(placeOfKey(b)) ?? 0;
      if (pa !== pb) return pb - pa;
      return (lastTurn.get(placeOfKey(a)) ?? -1) - (lastTurn.get(placeOfKey(b)) ?? -1);
    });
    const pickSpeaker = (place: string, present: readonly AgentMindSpec[]): AgentMindSpec | undefined => {
      const open = (misses.get(place) ?? 0) >= PATIENCE;
      const owed = open ? undefined : lastSpeaker.get(place);
      const answeredByPartner = (agent: AgentMindSpec): boolean => {
        const tail = options.heard(agent.id).at(-1) ?? "";
        return Boolean(tail) && !tail.startsWith(agent.name + ": ");
      };
      const key = (agent: AgentMindSpec): number => (open ? tried : spoke).get(agent.id) ?? -1;
      return present
        .filter((agent) => agent.id !== owed || (present.length === 1 && answeredByPartner(agent)))
        .sort((a, b) => key(a) - key(b))[0];
    };
    const commitLine = (place: string, speakerId: string, atBeat: number): void => {
      spoke.set(speakerId, atBeat);
      lastSpokenMinute.set(place, totalMinute);
      lastSpeaker.set(place, speakerId);
      misses.set(place, 0);
    };
    for (const [roomKey, present] of candidates) {
      const place = placeOfKey(roomKey);
      if (busy.has(place)) continue;
      if (options.maxConcurrent && busy.size >= options.maxConcurrent) break;
      const speaker = pickSpeaker(place, present);
      if (!speaker) continue;
      const roomPeers = partners.get(roomKey) ?? present;
      busy.add(place);
      lastTurn.set(place, turnSeq += 1);
      tried.set(speaker.id, beat);
      void (async () => {
        const first = await line(speaker, place, roomPeers, beat);
        if (!first) { miss(place); return; }
        commitLine(place, speaker.id, beat);
        // On coarse (1-min+) teacher beats, follow a social opening or any direct question with one immediate reply
        // so conversations feel like a real 30s back-and-forth instead of waiting minutes between sentences.
        if (!teacher || !clockMoved || roomPeers.length < 2) return;
        const pace = talkPaceMinutes(roomPeers.map((agent) => view.where(agent.id).activity));
        if (!first.includes("?") && (pace > PACE_SOCIAL || stepMinutes < 0.75)) return;
        const stillHere = present.filter((agent) => talkRoomOf(agent.id) === roomKey);
        const replySpeaker = pickSpeaker(place, stillHere);
        if (!replySpeaker) return;
        tried.set(replySpeaker.id, beat);
        const second = await line(replySpeaker, place, roomPeers, beat);
        if (second) commitLine(place, replySpeaker.id, beat);
        else miss(place);
      })().catch((error: unknown) => {
        miss(place);
        options.failed(error);
      }).finally(() => {
        busy.delete(place);
        lastLine.set(place, now);
      });
    }
  };
}
