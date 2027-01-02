// Replay of a live session from its recording: the world worker records each tick it settles, and a seek into the past
// plays the recording read-only (the frame, the log and the agents' voice lines as they were) while the live run
// waits at its own tick. The dock's one play state drives it: playing moves through the recording at the chosen speed
// from the moment shown, and on reaching now the live run takes over at the same tick and plays on. Back to live
// returns to the run untouched.
import * as React from "react";
import { savedRunValue, putRunValue, openSessionRecorder, type LiveFrame, type ScannedTick, type SessionRecorder } from "../../simulation/live/index.ts";
import { onMindEvent, publishSessionRecords, setReplayTick, showIndoors, showProfileReplay } from "../shared/index.ts";
import { keepFeed, timeText, type FrameReply, type LogLine } from "./live-log.ts";
import type { PaintGate } from "./playback-paint.ts";
import { wallTicks } from "./events/index.ts";

const LOG_KEPT = 4000, VOICES_KEPT = 2000, LOG_SHOWN = 80, VOICE_SHOWN_MS = 12000;

/**
 * The past tick a jump to `targetMinute` names: the latest one whose clock read it, when that is no farther back than
 * the next time it comes round ahead. -1 when it is now, nearer ahead, or before the run began.
 */
export function pastTick(targetMinute: number, liveTick: number, liveMinute: number, minutesPerTick: number | undefined): number {
  const step = minutesPerTick && Number.isFinite(minutesPerTick) && minutesPerTick > 0 ? minutesPerTick : 1;
  const back = Math.round((((liveMinute - targetMinute) % 1440) + 1440) % 1440 / step), ahead = Math.round(1440 / step) - back;
  return back > 0 && back <= ahead && back <= liveTick ? liveTick - back : -1;
}

/** What the dock says when the moment picked is past but has no recording, because a jump went past it. */
export const unrecordedText = (time: string): string => `No recording at ${time}: the run jumped past it.`;

/** The log as it read at `tick`. */
export const logAt = (lines: readonly LogLine[], tick: number): LogLine[] => keepFeed(lines.filter((line) => line.tick <= tick), LOG_SHOWN);

/** What a live tick keeps in the recording. */
export type RecordedTick = Pick<FrameReply, "frame" | "simTime" | "localMinute" | "events" | "messages" | "actResults"> & { recording?: string | undefined; before?: LiveFrame };

export const replyOfRecord = ({ frame, simTime, localMinute, events, messages, actResults }: RecordedTick): FrameReply =>
  ({ type: "frame", frame, simTime, localMinute, events, messages, actResults, done: false, warnings: [], sought: true });

export interface ReplayView {
  tick: number;
  output: FrameReply;
  previous: FrameReply["frame"] | null;
  entries: LogLine[];
}

export interface LiveReplay {
  view: ReplayView | null;
  /** Records a live world worker's ticks from now on. */
  connect(world: Worker, resume?: boolean, recording?: string): void;
  recorded(tick: number): Promise<RecordedTick | null>;
  /** What happened on up to `max` recorded ticks after `tick`, without their frames: the events console reads these. */
  scan(tick: number, max: number): Promise<ScannedTick[]>;
  log(): LogLine[];
  restore(lines: LogLine[], tick: number): void;
  /** Notes a live tick the dock showed, with its log lines. */
  record(data: FrameReply, lines: readonly LogLine[]): void;
  reset(): void;
  /**
   * Replays the past moment `targetMinute` names, exactly as recorded; false when it is now or nearer ahead, for a live
   * jump instead. True too when that moment has no recording: the view stays and `unrecorded` says why.
   */
  seekPast(targetMinute: number, liveTick: number, liveMinute: number, minutesPerTick: number | undefined): boolean;
  /** The note for the last past moment picked that had no recording, else empty. */
  unrecorded: string;
  backToLive(): void;
}

export interface Voice { tick: number; agent: string; text: string }

const say = (detail: { agent: string; text: string; instant?: boolean }): boolean =>
  window.dispatchEvent(new CustomEvent("noopolis-mind-voice", { detail }));
const clearVoices = (): boolean => window.dispatchEvent(new CustomEvent("noopolis-mind-voice-reset"));

/** Puts the recorded lines between two ticks back over the world: played through, each line in the order it was said;
 * after a jump, what each agent was last saying, up at once. */
export function sayVoices(voices: readonly Voice[], from: number, to: number, jumped: boolean): void {
  const between = voices.filter((voice) => voice.tick > from && voice.tick <= to);
  if (!jumped) {
    for (const { agent, text } of between) say({ agent, text });
    return;
  }
  clearVoices();
  const latest = new Map<string, string>();
  for (const voice of between) latest.set(voice.agent, voice.text);
  for (const [agent, text] of latest) say({ agent, text, instant: true });
}

/** How long a playing replay waits before its next tick: a step's length after a step, none when play has just begun
 * or the replay has just landed, so the world moves at once as a live run does. */
export const replayDelay = (stepped: boolean, stepMs: number): number => stepped ? stepMs : 0;

/** `prepare` readies a recorded frame for the world the way the dock readies a live one; `playing` is the dock's play
 * state, and `onCaughtUp` runs when a playing replay reaches the live tick and hands over to the live run. */
export function useLiveReplay(projectId: string, stepMs: number, playing: boolean, prepare: (reply: FrameReply) => FrameReply,
  onCaughtUp: () => void, paintGate?: PaintGate): LiveReplay {
  const recorder = React.useRef<SessionRecorder<RecordedTick> | null>(null), log = React.useRef<LogLine[]>([]), voices = React.useRef<Voice[]>([]);
  const liveTick = React.useRef(0), token = React.useRef(0), stepped = React.useRef(false);
  // Settles once a reloaded run knows which spans its recording kept; a past moment picked before then waits for it.
  const restoring = React.useRef<Promise<void>>(Promise.resolve()), restoringDone = React.useRef(true);
  const [view, setView] = React.useState<ReplayView | null>(null), project = React.useRef(projectId), [unrecorded, setUnrecorded] = React.useState("");
  project.current = projectId;
  const viewRef = React.useRef(view);
  viewRef.current = view;
  const playingRef = React.useRef(playing);
  playingRef.current = playing;
  const store = (): SessionRecorder<RecordedTick> => (recorder.current ??= openSessionRecorder<RecordedTick>(projectId));
  React.useEffect(() => () => { recorder.current?.dispose(); recorder.current = null; }, []);
  // Other sheets read the same recording (a place's visitor history).
  React.useEffect(() => publishSessionRecords(projectId, { scan: (tick, max) => store().scan(tick, max), range: () => store().range() }), [projectId]);
  React.useEffect(() => onMindEvent((project, event) => {
    if (project !== projectId || (event.kind !== "voice" && event.kind !== "say") || !event.agent || !event.text) return;
    // A reopened run says the lines of its saved step once more.
    if (voices.current.some((voice) => voice.tick === liveTick.current && voice.agent === event.agent && voice.text === event.text)) return;
    voices.current.push({ tick: liveTick.current, agent: event.agent, text: event.text });
    if (voices.current.length > VOICES_KEPT) voices.current.splice(0, voices.current.length - VOICES_KEPT);
    void putRunValue("mindFeed", [projectId, "voices", "history"], voices.current).catch(() => {});
  }), [projectId]);
  const land = (recorded: RecordedTick, previous: FrameReply["frame"] | null): void => {
    const before = previous ? viewRef.current : null, tick = recorded.frame.tick;
    sayVoices(voices.current, before ? before.tick : tick - Math.ceil(VOICE_SHOWN_MS / stepMs), tick, !before);
    const output = prepare(replyOfRecord(recorded));
    showProfileReplay(output);
    setReplayTick(project.current, tick);
    showIndoors(project.current, tick);
    setView({ tick, output, previous, entries: logAt(log.current, tick) });
  };
  // Closes the replay at once, so a step already due before the next render finds it closed.
  const backToLive = (): void => {
    token.current++;
    setUnrecorded("");
    const viewed = viewRef.current;
    if (viewed) clearVoices();
    showProfileReplay(null);
    viewRef.current = null;
    setReplayTick(project.current, undefined);
    if (viewed) showIndoors(project.current);
    setView(null);
  };
  // Opening the world builder edits the live run, at now: the replay of the past gives way to it.
  React.useEffect(() => {
    const onPlayback = (event: Event): void => {
      if (event instanceof CustomEvent && (event.detail as { action?: string } | null)?.action === "pause-for-edit") backToLive();
    };
    window.addEventListener("noopolis:live-playback", onPlayback);
    return () => window.removeEventListener("noopolis:live-playback", onPlayback);
  }, []);
  const goTo = (tick: number, time: string): void => {
    const mine = ++token.current;
    void store().read(tick).then((recorded) => {
      if (mine !== token.current) return;
      // Only the tick itself shows it, never a frame from another time.
      if (!recorded || recorded.frame.tick !== tick) { setUnrecorded(unrecordedText(time)); return; }
      setUnrecorded("");
      stepped.current = false;
      land(recorded, null);
    });
  };
  React.useEffect(() => {
    if (!view || !playing) { stepped.current = false; return; }
    let cancelWait: (() => void) | undefined;
    const advance = (): void => {
      // Pausing paints the frame at once, which must not count as the paint this step waited for.
      if (viewRef.current !== view || !playingRef.current) return;
      const mine = ++token.current, from = view.output.frame;
      void store().read(view.tick, true).then((next) => {
        if (mine !== token.current) return;
        if (next && next.frame.tick <= liveTick.current) { stepped.current = true; land(next, from); return; }
        backToLive();
        onCaughtUp();
      });
    };
    const timer = setTimeout(() => {
      cancelWait = paintGate ? paintGate.whenPainted(view.output.frame, advance) : (advance(), undefined);
    }, replayDelay(stepped.current, stepMs));
    return () => { clearTimeout(timer); cancelWait?.(); };
  }, [view, playing, stepMs]);
  return {
    view,
    log: () => log.current,
    restore(lines, tick) {
      void savedRunValue<Voice[]>("mindFeed", [projectId, "voices", "history"]).then(saved => { if (saved) voices.current = saved; }).catch(() => {});
      log.current = lines;
      liveTick.current = tick;
      restoringDone.current = false;
      restoring.current = store().restore(tick).finally(() => { restoringDone.current = true; });
    },
    connect: (world, resume, recording) => store().connect(world, resume, recording),
    recorded: (tick) => store().read(tick),
    scan: (tick, max) => store().scan(tick, max),
    record(data, lines) {
      const tick = data.frame.tick;
      if (tick <= liveTick.current) {
        log.current = log.current.filter((line) => line.tick < tick);
        if (voices.current.length) {
          voices.current = voices.current.filter(voice => voice.tick < tick);
          void putRunValue("mindFeed", [projectId, "voices", "history"], voices.current).catch(() => {});
        }
      }
      liveTick.current = tick;
      wallTicks(project.current).note(Date.now(), tick);
      log.current.push(...lines);
      if (log.current.length > LOG_KEPT) log.current = keepFeed(log.current, LOG_KEPT);
      store().saw(tick);
    },
    reset() {
      backToLive();
      log.current = [];
      voices.current = [];
      liveTick.current = 0;
      restoringDone.current = true;
      restoring.current = Promise.resolve();
      recorder.current?.reset();
    },
    seekPast(targetMinute, tick, minute, minutesPerTick) {
      const wanted = pastTick(targetMinute, tick, minute, minutesPerTick);
      if (wanted < 0) return false;
      const mine = ++token.current, time = timeText(targetMinute);
      const run = (): void => {
        if (mine !== token.current) return;
        if (store().has(wanted)) goTo(wanted, time);
        else setUnrecorded(unrecordedText(time));
      };
      if (restoringDone.current) run();
      else void restoring.current.then(run);
      return true;
    },
    unrecorded,
    backToLive,
  };
}
