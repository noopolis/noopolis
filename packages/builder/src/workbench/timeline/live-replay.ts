// Replay of a live session from its recording: the world worker records each tick it settles, and a seek into the past
// plays the recording read-only (the frame, the log and the agents' voice lines as they were) while the live run
// waits at its own tick. Back to live, or playing up to now, returns to it untouched.
import * as React from "react";
import { openSessionRecorder, type SessionRecorder } from "../../simulation/live/index.ts";
import { onMindEvent, setReplayTick } from "../shared/index.ts";
import type { FrameReply, LogLine } from "./live-log.ts";

const LOG_KEPT = 4000, VOICES_KEPT = 2000, LOG_SHOWN = 80, VOICE_SHOWN_MS = 12000;

/** The most recent tick at or before the live one whose clock read `targetMinute`, or -1 when it is not in the past. */
export function pastTick(targetMinute: number, liveTick: number, liveMinute: number, minutesPerTick: number | undefined): number {
  const step = minutesPerTick && Number.isFinite(minutesPerTick) && minutesPerTick > 0 ? minutesPerTick : 1;
  const back = Math.round((((liveMinute - targetMinute) % 1440) + 1440) % 1440 / step);
  return back > 0 && back <= liveTick ? liveTick - back : -1;
}

/** The log as it read at `tick`. */
export const logAt = (lines: readonly LogLine[], tick: number): LogLine[] => lines.filter((line) => line.tick <= tick).slice(-LOG_SHOWN);

/** What a live tick keeps in the recording. */
export type RecordedTick = Pick<FrameReply, "frame" | "simTime" | "localMinute" | "events" | "messages" | "actResults">;

export const replyOfRecord = ({ frame, simTime, localMinute, events, messages, actResults }: RecordedTick): FrameReply =>
  ({ type: "frame", frame, simTime, localMinute, events, messages, actResults, done: false, warnings: [], sought: true });

export interface ReplayView {
  tick: number;
  playing: boolean;
  output: FrameReply;
  previous: FrameReply["frame"] | null;
  entries: LogLine[];
}

export interface LiveReplay {
  view: ReplayView | null;
  /** Records a live world worker's ticks from now on. */
  connect(world: Worker): void;
  /** Notes a live tick the dock showed, with its log lines. */
  record(data: FrameReply, lines: readonly LogLine[]): void;
  reset(): void;
  /** Replays the past moment `targetMinute` names; false when it is now or ahead, for a live jump instead. */
  seekPast(targetMinute: number, liveTick: number, liveMinute: number, minutesPerTick: number | undefined): boolean;
  togglePlay(): void;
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

/** `prepare` readies a recorded frame for the world the way the dock readies a live one. */
export function useLiveReplay(projectId: string, stepMs: number, prepare: (reply: FrameReply) => FrameReply): LiveReplay {
  const recorder = React.useRef<SessionRecorder<RecordedTick> | null>(null), log = React.useRef<LogLine[]>([]), voices = React.useRef<Voice[]>([]);
  const liveTick = React.useRef(0), token = React.useRef(0);
  const [view, setView] = React.useState<ReplayView | null>(null);
  const viewRef = React.useRef(view);
  viewRef.current = view;
  const store = (): SessionRecorder<RecordedTick> => (recorder.current ??= openSessionRecorder<RecordedTick>());
  React.useEffect(() => () => { recorder.current?.dispose(); recorder.current = null; }, []);
  React.useEffect(() => onMindEvent((project, event) => {
    if (project !== projectId || (event.kind !== "voice" && event.kind !== "say") || !event.agent || !event.text) return;
    voices.current.push({ tick: liveTick.current, agent: event.agent, text: event.text });
    if (voices.current.length > VOICES_KEPT) voices.current.splice(0, voices.current.length - VOICES_KEPT);
  }), [projectId]);
  const land = (recorded: RecordedTick, previous: FrameReply["frame"] | null, playing: boolean): void => {
    const before = playing ? viewRef.current : null, tick = recorded.frame.tick;
    sayVoices(voices.current, before ? before.tick : tick - Math.ceil(VOICE_SHOWN_MS / stepMs), tick, !before);
    setReplayTick(projectId, tick);
    setView({ tick, playing, output: prepare(replyOfRecord(recorded)), previous, entries: logAt(log.current, tick) });
  };
  const backToLive = (): void => {
    token.current++;
    if (viewRef.current) clearVoices();
    setReplayTick(projectId, undefined);
    setView(null);
  };
  const goTo = (tick: number, playing: boolean): void => {
    const mine = ++token.current;
    void store().read(tick).then((recorded) => { if (recorded && mine === token.current) land(recorded, null, playing); });
  };
  React.useEffect(() => {
    if (!view?.playing) return;
    const timer = setTimeout(() => {
      const mine = ++token.current, from = view.output.frame;
      void store().read(view.tick, true).then((next) => {
        if (mine !== token.current) return;
        if (!next || next.frame.tick > liveTick.current) backToLive();
        else land(next, from, true);
      });
    }, stepMs);
    return () => clearTimeout(timer);
  }, [view, stepMs]);
  return {
    view,
    connect: (world) => store().connect(world),
    record(data, lines) {
      const tick = data.frame.tick;
      if (tick <= liveTick.current && log.current.length) log.current = log.current.filter((line) => line.tick < tick);
      liveTick.current = tick;
      log.current.push(...lines);
      if (log.current.length > LOG_KEPT) log.current.splice(0, log.current.length - LOG_KEPT);
      store().saw(tick);
    },
    reset() {
      backToLive();
      log.current = [];
      voices.current = [];
      liveTick.current = 0;
      recorder.current?.reset();
    },
    seekPast(targetMinute, tick, minute, minutesPerTick) {
      const first = store().range().first, wanted = pastTick(targetMinute, tick, minute, minutesPerTick);
      if (wanted < 0 || first < 0) return false;
      goTo(Math.max(first, wanted), false);
      return true;
    },
    togglePlay() {
      const now = viewRef.current;
      if (now) setView({ ...now, playing: !now.playing, previous: null });
    },
    backToLive,
  };
}
