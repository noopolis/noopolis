// The live dock plays the session in a worker and sends each observed frame to the world.
import * as React from "react";
import { createPortal } from "react-dom";
import { mergeRoadChanges, ownChoice, type Society } from "@noopolis/model";
import { continuationEdits, type ContinuationEdit, checkWorldInput, loadEngine, openWorldWorker, sessionLength, trafficForSession, withWalkLinks, type LiveFrame } from "../../simulation/live/index.ts";
import { skins } from "../../worlds/contract/index.ts";
import { frameLaws, lawLogLine, newLawEntries, type LawEntry } from "./LawPanel.tsx";
import { LiveStripDock, type ClockView } from "./LiveStripDock.tsx";
import { useProfileMinds } from "./mind-run.ts";
import { SessionActivityPanel, type SessionActivitySavedState } from "./SessionActivityPanel.tsx";
import { TimelineDrawer } from "./TimelineDrawer.tsx";
import { TimelineHistory, type TimelineSnapshot } from "./timeline-history.ts";
import { reducedMotion, stepIntervalMs, targetTickForTime, weatherTiming } from "./live-speed.ts";
import { SpeedMeter } from "./live-speed-meter.ts"; import { StepBurst } from "./step-burst.ts";
import { composedWorld, enrichLiveFrame, recordLiveFrame, publishViewFrame, prioritizeProfileRun, resetProfileRun, resumeProfiles, thoughtThrough, trackLayer } from "../shared/index.ts";
import { applySessionEdits, eventLines, keepFeed, frameTime, hasSession, inputFor, messageOf, replyOf, timeText, weatherText, type FrameReply, type LogLine, type PreparedInput } from "./live-log.ts";
import { captureMode, useCaptureFrames } from "./capture-lighting.ts";
import { useMindBridge, useSteeredProject } from "./mind-bridge.ts";
import { useTransmissionBridge } from "./transmission-bridge.ts";
import { useCivicSession } from "./civic-feed.ts";
import { useMealFeed } from "./meal-feed.ts";
import { afterCityPicture, playingClock, playsOnOpen, startsSky, useRememberedRunning, useRunDownload, usePageVisible, usePlaybackEvents, usePlaybackSpeed, usePreparedSession, useRestartOnOwnChoice, useTourSeek, useWarmWorker, type PlayingClock } from "./live-playback-hooks.ts";
import { useHandover } from "./live-handover.ts";
import { useLiveReplay } from "./live-replay.ts";
import { composeShownFrame, createPaintGate, createSeekProgressCoalescer, useComposedWorldSink, usePlaybackPaint, type Playback, type LiveView } from "./playback-paint.ts";
import { useDebugSeek } from "./debug-seek.ts";
import { checkpointFrame, checkpointSource, readCheckpoint, resumeWorld, saveCheckpoint, saveSessionInput, type PlayedEdit, type SessionCheckpoint } from "./session-resume.ts";
import { ReplayBanner } from "./ReplayBanner.tsx";
export type { LiveView } from "./playback-paint.ts";
export interface LivePlaybackProps {
  project: Society;
  revision: number; // Changing the revision restarts the session.
  target: HTMLElement | null; // Dock mount in the world pane.
  handle: React.RefObject<LiveView | null>;
  persist(placesChanged?: boolean, options?: { keepPlaying?: boolean }): void;
  activityOpen?: boolean; onActivityChange?(open: boolean): void;
  // Opens with the Run setup panel showing.
  settingsOpen?: boolean;
}
type Frame = FrameReply["frame"];
export function LivePlayback({ project, revision, target, handle, persist, activityOpen, onActivityChange, settingsOpen }: LivePlaybackProps): React.JSX.Element | null {
  const { world, civicLines } = useCivicSession(useSteeredProject(project)), clock = React.useRef<PlayingClock>({ tick: 0, at: 0, running: false }), { prepared, compiling, missed, firstFrame, restart: restartCrowd } = usePreparedSession(world, revision, clock), mealLines = useMealFeed();
  const restored = React.useRef(false), restartProject = React.useRef<{ id: string; minute?: number; minds?: boolean } | null>(null);
  useRestartOnOwnChoice(project, restartProject); const edits = React.useRef<ContinuationEdit[]>([]);
  const lawHistory = React.useRef<LawEntry[]>([]);
  const worker = React.useRef<Worker | null>(null), busy = React.useRef(false);
  const [stepping, setStepping] = React.useState(false), [seekingLabel, setSeekingLabel] = React.useState(""), [seeking, setSeeking] = React.useState(false);
  const seekTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null), pendingSeek = React.useRef<number | null>(null), seekTargetText = React.useRef("");
  // The minute being jumped to (a session taking over mid-jump runs it again); the worker told to reset, until its next frame.
  const seekingTo = React.useRef<number | null>(null), resetOn = React.useRef<Worker | null>(null), storedDay = React.useRef<Worker | null>(null), cancelSeekPreview = React.useRef<() => void>(() => {});
  const clearSeekTimer = (): void => { cancelSeekPreview.current(); if (seekTimer.current) { clearTimeout(seekTimer.current); seekTimer.current = null; } };
  const pending = (on: boolean): void => { busy.current = on; setStepping(on); };
  const dispatchSeek = (w: Worker, cur: NonNullable<PreparedInput["input"]>, tick: number, curMin: number, targetMin: number): void => {
    const jump = targetTickForTime({
      targetMinute: targetMin, startMinute: cur.settings.startMinute, currentTick: tick, currentMinute: curMin,
      minutesPerTick: cur.minutesPerTick, maxTicks: sessionLength(cur.settings) ?? Infinity,
    });
    if (!jump.restart && jump.tick === tick) return;
    pending(true);
    setSeeking(true);
    clearSeekTimer();
    seekTargetText.current = timeText(targetMin);
    seekingTo.current = targetMin;
    seekTimer.current = setTimeout(() => setSeekingLabel(`Jumping to ${seekTargetText.current}…`), 100);
    w.postMessage({ type: "seek", tick: jump.tick, restart: jump.restart, fidelity: "coarse", targetMinute: targetMin });
  };
  const cancelSeek = (): void => {
    if (!worker.current || !seeking) return;
    pendingSeek.current = null;
    worker.current.postMessage({ type: "cancel-seek" });
  };
  const recorder = React.useRef<Pick<Worker, "terminate"> | null>(null);
  const [recording, setRecording] = React.useState(false);
  const frameRef = React.useRef<Frame | null>(null), previousFrame = React.useRef<Frame | null>(null), stepSentAt = React.useRef(0), skyEpoch = React.useRef(0);
  const playback = React.useRef<Playback>({}), paintGate = React.useRef(createPaintGate()), burst = React.useRef(new StepBurst()), sessionOf = React.useRef("");
  const roads = React.useRef<{ edits: FrameRoadEdits; played: PlayedEdit[]; preview: { closedRoads: string[]; roadsNextPass: boolean } | null }>({ edits: [], played: [], preview: null });
  const panelRef = React.useRef<HTMLElement | null>(null), [output, setOutput] = React.useState<FrameReply | null>(null), [error, setError] = React.useState("");
  const handover = useHandover(), [resets, reset] = React.useReducer((n: number) => n + 1, 0);
  const warm = useWarmWorker(world, worker, output && !compiling && !handover.busy ? prepared?.key ?? null : null);
  const [running, setRunning] = useRememberedRunning(project.id, () => !captureMode() && !reducedMotion() && playsOnOpen(project.people.length));
  const runningRef = React.useRef(running), autoPausedByEdit = React.useRef(false);
  runningRef.current = running;
  const commandRef = React.useRef<(type: "step" | "loop" | "restart") => void>(() => {});
  usePlaybackEvents(runningRef, autoPausedByEdit, setRunning, worker, busy, commandRef);
  const visible = usePageVisible(), [speed, setSpeed] = usePlaybackSpeed(project, prepared?.input);
  useMindBridge(worker, project, output, prepared?.input, speed);
  const [panel, setPanel] = React.useState<"" | Exclude<ClockView, "activity">>(() => (settingsOpen ? "settings" : ""));
  const [timelineOpen, setTimelineOpen] = React.useState(false), [localActivity, setLocalActivity] = React.useState(false);
  const timelineHistory = React.useRef(new TimelineHistory());
  const [timelineSnap, setTimelineSnap] = React.useState<TimelineSnapshot>(() => timelineHistory.current.snapshot());
  const activityState = React.useRef<SessionActivitySavedState>({ tab: "feed", scrollByTab: {}, vehicleSearch: "" });
  const showActivity = onActivityChange ? !!activityOpen : localActivity;
  const setActivity = (open: boolean): void => { if (open) setPanel(""); if (onActivityChange) onActivityChange(open); else setLocalActivity(open); };
  const view: ClockView | "" = showActivity ? "activity" : panel;
  const toggleView = (next: ClockView): void => {
    if (next === "activity") { setActivity(!showActivity); return; }
    if (showActivity) setActivity(false);
    setPanel(panel === next ? "" : next);
  };
  const stepMs = stepIntervalMs(prepared?.input?.minutesPerTick, speed), timing = weatherTiming(prepared?.input?.minutesPerTick, speed);
  clock.current = { ...playingClock(clock.current, frameRef.current?.tick ?? 0, running && visible), stepMs };

  // A seek into the past plays the recording (read-only) while the live run waits; `shown` is what the dock shows.
  const readyFrame = (data: FrameReply, input: NonNullable<PreparedInput["input"]>): Frame => withWalkLinks(enrichLiveFrame(projectRef.current,
    !data.frame.daylight && Number.isFinite(data.localMinute) ? { ...data.frame, localMinute: data.localMinute ?? 0 } : data.frame, input.settings.anchors), input.walkNodes, input.settings);
  const replay = useLiveReplay(project.id, stepMs, running && visible, (data) => prepared?.input ? { ...data, frame: readyFrame(data, prepared.input) } : data, () => { previousFrame.current = null; }, paintGate.current);
  const replayed = replay.view, shown = replayed?.output ?? output; useTransmissionBridge(project, output, prepared?.input, worker, { at: replayed?.output.frame.tick, provisional: !!prepared?.crowdLater || handover.busy });
  const meter = React.useRef(new SpeedMeter()), [runningSpeed, setRunningSpeed] = React.useState<number | undefined>();
  React.useEffect(() => { meter.current.reset(); setRunningSpeed(undefined); }, [speed, running]);
  React.useEffect(() => { if (running && output) setRunningSpeed(meter.current.record(performance.now(), output.frame.tick, output.frame.loop ?? 0, prepared?.input?.minutesPerTick, speed)); }, [output]);
  const [entries, setEntries] = React.useState<LogLine[]>([]), [laws, setLaws] = React.useState<LawEntry[]>([]);
  const trigger = React.useRef<HTMLButtonElement>(null), settingsTrigger = React.useRef<HTMLButtonElement>(null), heading = React.useRef<HTMLHeadingElement>(null);
  const projectRef = React.useRef(project), worldRef = React.useRef(world);
  projectRef.current = project; worldRef.current = world;
  React.useEffect(() => {
    const panelEl = target?.closest<HTMLElement>(".map-panel");
    if (!panelEl) return;
    panelRef.current = panelEl;
    const changeRoad = (event: Event): void => {
      if (!(event instanceof CustomEvent)) return;
      const detail: unknown = event.detail;
      if (typeof detail !== "object" || detail === null || !("id" in detail) || !("closed" in detail)) return;
      replay.backToLive();
      worker.current?.postMessage({ type: "road", id: detail.id, closed: detail.closed });
    };
    const onCancelSeek = (): void => { cancelSeek(); };
    panelEl.addEventListener("noopolis-road-change", changeRoad);
    panelEl.addEventListener("noopolis-cancel-seek", onCancelSeek);
    return () => { panelEl.removeEventListener("noopolis-road-change", changeRoad); panelEl.removeEventListener("noopolis-cancel-seek", onCancelSeek); delete panelEl.dataset["timelineExpanded"]; panelRef.current = null; };
  }, [target, seeking]);
  React.useEffect(() => {
    if (!panelRef.current) return;
    if (timelineOpen) panelRef.current.dataset["timelineExpanded"] = "true";
    else delete panelRef.current.dataset["timelineExpanded"];
  }, [timelineOpen]);
  const sessionTraffic = React.useMemo(() => trafficForSession(prepared?.input?.settings), [prepared?.input?.settings]);
  function show(frame: LiveFrame | null | undefined, animate?: boolean): void {
    if (!frame) { publishViewFrame(project.id, null); handle.current?.setLiveFrame(null, animate); return; }
    const drawn = composeShownFrame(project.id, frame, sessionTraffic, roads.current.preview, timing, stepMs, skyEpoch.current);
    publishViewFrame(project.id, drawn, animate);
    handle.current?.setLiveFrame(drawn, animate); firstFrame(target);
  }
  const composedMode = React.useSyncExternalStore(composedWorld.subscribe, () => composedWorld.get().mode);
  const composedActive = composedMode !== "idle";
  React.useEffect(() => {
    if (!running || !visible || stepMs > 1000) handover.pause();
    if (!visible || !target || error || composedActive) firstFrame();
  }, [running, visible, stepMs, target, error, composedActive, prepared?.crowdLater]);
  const minds = useProfileMinds(project, running && visible && !!output && !error && !composedActive && !replayed, !!output && restored.current, output?.frame.tick);
  const showRef = React.useRef(show);
  showRef.current = show;
  useComposedWorldSink(showRef, panelRef);
  React.useEffect(() => {
    const panelEl = target?.closest<HTMLElement>(".map-panel");
    if (!panelEl) return;
    if (composedActive) panelEl.dataset["composedMode"] = composedMode;
    else { delete panelEl.dataset["composedMode"]; delete panelEl.dataset["composedTick"]; show(playback.current.shown || frameRef.current); }
    return () => { delete panelEl.dataset["composedMode"]; delete panelEl.dataset["composedTick"]; };
  }, [composedMode, target]);
  React.useEffect(() => {
    // A reset can reopen the full day on the idle worker. An edit or a late crowd catches up alongside it.
    const restart = restartProject.current?.id === project.id && !!prepared?.input;
    if (restart) { if (restartProject.current?.minds) resetProfileRun(project.id); pendingSeek.current = restartProject.current?.minute ?? null; restartProject.current = null; restored.current = false; edits.current = []; lawHistory.current = []; }
    const kept = handover.take((!restart || !busy.current) && sessionOf.current === project.id && !!prepared?.input && frameRef.current !== null);
    const upgrade = restart ? null : kept;
    sessionOf.current = project.id;
    if (!upgrade) {
      setOutput(null); setEntries([]); setLaws([]); previousFrame.current = null; frameRef.current = null; playback.current = {}; replay.reset();
      timelineHistory.current.reset(prepared?.input?.settings.startMinute ?? 0);
      setTimelineSnap(timelineHistory.current.snapshot());
    }
    setError(""); roads.current = upgrade ? { ...roads.current, preview: null } : { edits: [], played: [], preview: null };
    setSeeking(false);
    if (!prepared) return;
    const { input } = prepared;
    if (!input) { publishViewFrame(project.id, null); handle.current?.setLiveFrame(null); return; }
    const source = checkpointSource(prepared.key).catch(() => undefined), recording = globalThis.crypto?.randomUUID?.();
    let engine: Worker | null = null, next: Worker | null = null, open = true, inputSaved = false;
    const seekPreview = createSeekProgressCoalescer<{ label: string; snap: TimelineSnapshot; frame?: Frame }>(
      ({ label, snap }) => { setSeekingLabel(label); setTimelineSnap(snap); },
      ({ frame }) => { if (frame) show(frame, true); },
    );
    cancelSeekPreview.current = () => seekPreview.cancel();
    if (!upgrade) pending(true);
    const engines = upgrade ? () => {} : trackLayer("simulation");
    const start = (opened: Worker, handed?: MessageEvent, checkpoint?: SessionCheckpoint): void => {
      engine = worker.current = opened;
      const receive = (event: MessageEvent, handedOver = false): void => {
        const data = replyOf(event);
        if (data.type === "applied-acts") return;
        if (resetOn.current === opened && (data.type === "seek-progress" || (data.type === "frame" && data.sought))) return; // a reset's leftover jump
        if (data.type === "frame" && resetOn.current === opened) resetOn.current = null;
        // A seek sends a structured clone of this worker's fixed input roads. Reuse the same table as ordinary frames.
        if (sessionTraffic && (data.type === "frame" || data.type === "seek-progress") && data.frame?.traffic) data.frame.traffic = sessionTraffic;
        if (data.type === "road-error") {
          panelRef.current?.querySelector("#orbit")?.dispatchEvent(new CustomEvent("noopolis-road-error", { detail: data }));
          return;
        }
        if (data.type === "road-changed") {
          roads.current.edits = mergeRoadChanges(roads.current.edits, [data.change]);
          roads.current.played.push({ at: frameRef.current?.tick ?? 0, road: { id: data.change.section, closed: data.change.closed } });
          roads.current.preview = { closedRoads: data.closedRoads, roadsNextPass: data.nextPass };
          show(playback.current.shown || frameRef.current);
          const design = projectRef.current;
          design.liveSession ??= {};
          design.liveSession.roadChanges = mergeRoadChanges(design.liveSession.roadChanges, [data.change]);
          persist(false, { keepPlaying: true });
          return;
        }
        if (data.type === "seek-progress") {
          const at = data.localMinute !== undefined ? ` (${timeText(data.localMinute)})` : "", label = `Jumping to ${seekTargetText.current}${at}…`;
          if (!data.frame) { setSeekingLabel(label); return; }
          const coarseFrame = withWalkLinks(!data.frame.daylight && Number.isFinite(data.localMinute)
            ? { ...data.frame, localMinute: data.localMinute ?? 0 } : data.frame, input.walkNodes, input.settings);
          seekPreview.push({ label, snap: timelineHistory.current.record(coarseFrame, data.localMinute, data.events ?? [], input, "coarse"), frame: coarseFrame });
          return;
        }
        seekPreview.cancel();
        pending(false);
        setSeeking(false); seekingTo.current = null;
        clearSeekTimer();
        setSeekingLabel("");
        engines();
        if (data.type === "error") { pendingSeek.current = null; setError(data.message); setRunning(false); return; }
        if (data.type !== "frame") return;
        roads.current.preview = null;
        const design = projectRef.current, tick = data.frame.tick;
        data.frame = readyFrame(data, input);
        const prevTick = frameRef.current?.tick ?? -1, resetLog = tick === 0 || (!!data.sought && tick < prevTick);
        previousFrame.current = data.sought && !handedOver ? null : frameRef.current; frameRef.current = data.frame;
        if (startsSky({ tick, sought: data.sought }, prevTick, handedOver)) skyEpoch.current++;
        const prior = resetLog ? [] : lawHistory.current;
        const passed = newLawEntries(prior, frameLaws(design, data, input));
        const time = frameTime(data, input);
        const lines = [...eventLines(data, design, input), ...passed.map((law) => lawLogLine(design, law, time)), ...civicLines(design, data, input, time), ...mealLines(design, data, input, time)];
        if (design.civics?.hearing) lines.sort((a, b) => a.tick - b.tick);
        if (checkpoint) {
          restored.current = true;
          timelineHistory.current.restore(checkpoint.timeline, checkpoint.tick, checkpoint.loop);
          replay.restore(checkpoint.log, tick);
          lawHistory.current = newLawEntries([], checkpoint.laws);
        } else {
          replay.record(data, lines);
          lawHistory.current = [...prior, ...passed].slice(-1000);
        }
        const timeline = checkpoint?.timeline ?? timelineHistory.current.record(data.frame, data.localMinute, data.events, input);
        setTimelineSnap(timeline);
        setEntries(keepFeed(replay.log()));
        setLaws(lawHistory.current);
        if (!checkpoint) recordLiveFrame(data, design, input);
        edits.current = checkpoint?.edits ?? continuationEdits(resetLog ? [] : handedOver ? edits.current.filter((edit) => "acts" in edit) : edits.current, handedOver ? undefined : data.continuation, tick, input.settings.passTicks);
        if (!checkpoint) void saveCheckpoint(design.id, { tick, recording, loop: data.frame.loop, edits: edits.current, timeline, laws: lawHistory.current, log: replay.log(), crowdFrom: input.settings.crowdFrom, crowdLater: prepared.crowdLater }, prevTick, lines, source)
          .catch(() => setSeekingLabel("Session could not be saved in this browser."));
        if (!checkpoint && !prepared.crowdLater && !inputSaved) { inputSaved = true; void saveSessionInput(design.id, worldRef.current, prepared, source).catch(() => {}); }
        checkpoint = undefined;
        setOutput(data);
        if (pendingSeek.current !== null) {
          const queued = pendingSeek.current;
          pendingSeek.current = null;
          dispatchSeek(opened, input, tick, data.localMinute ?? input.settings.startMinute + data.simTime / 60, queued);
        }
      };
      opened.onmessage = receive;
      opened.onerror = (event) => { pending(false); clearSeekTimer(); setSeekingLabel(""); pendingSeek.current = null; setError(event.message || "The world worker could not open."); setRunning(false); };
      if (handed) { replay.connect(opened, false, recording); return receive(handed, true); }
      if (checkpoint) {
        const saved = checkpointFrame(checkpoint, source, replay.recorded, data => { if (open && composedWorld.get().mode === "idle") show(readyFrame(data, input)); }).catch(() => null);
        resumeWorld(opened, checkpoint, (event) => {
          replay.connect(opened, true, recording);
          void saved.then(async (row) => {
            if (!open) return;
            if (row?.frame.tick === event.data.frame.tick) Object.assign(event.data, row);
            await resumeProfiles(projectRef.current, event.data, input);
          }).finally(() => { if (open) { opened.onmessage = receive; receive(event, true); } }).catch(() => {});
        }, (message) => { pending(false); setError(message); });
      } else replay.connect(opened, restart, recording);
      opened.postMessage(storedDay.current === opened ? { type: "restart" } : { type: "open", input }); storedDay.current = null;
    };
    if (upgrade) engine = worker.current = upgrade;
    if (!upgrade && kept) start(kept);
    else Promise.all([
      afterCityPicture(project).then(() => open ? loadEngine(input.settings) : undefined),
      restart || upgrade ? undefined : readCheckpoint(project.id).catch(() => undefined),
    ]).then(([, checkpoint]) => {
      if (!open) return;
      try {
        if (checkpoint && prepared.crowdLater) return;
        if (upgrade) {
          next = handover.open(input, () => ({ tick: frameRef.current?.tick ?? 0, running: runningRef.current && !document.hidden, stepMs: clock.current.stepMs, edits: [...edits.current.filter((edit) => "acts" in edit), ...roads.current.played].sort((a, b) => a.at - b.at) }),
            (opened, frame) => { upgrade.terminate(); next = null; pendingSeek.current ??= seekingTo.current; start(opened, frame); }, warm.current, missed);
        } else start(openWorldWorker(input.settings, warm.current), undefined, checkpoint);
        warm.current = null;
      }
      catch (err) { pending(false); setError(messageOf(err)); }
    }, (err: unknown) => { if (open) { pending(false); setError(messageOf(err)); } });
    return () => {
      open = false; seekPreview.cancel(); clearSeekTimer(); setSeekingLabel(""); pendingSeek.current = null; engines();
      next?.terminate();
      if (engine) handover.keep(engine);
      worker.current = null; recorder.current?.terminate(); recorder.current = null;
    };
  }, [prepared?.key, !prepared, project.id, handle, resets]);
  React.useEffect(() => { setRecording(false); }, [prepared?.key]);
  React.useEffect(() => { if (target) show(playback.current.shown || frameRef.current); }, [target, handle]);
  useDebugSeek(worker, busy, !stepping && !compiling && !handover.busy, setRunning, commandRef, playback, output);
  usePlaybackPaint(target, shown, replayed ? replayed.previous : previousFrame.current, running, stepMs, handle, visible, composedActive, playback, show, paintGate.current);
  useCaptureFrames(target, running, output?.frame, previousFrame.current, stepMs, show);
  function command(type: "step" | "loop" | "restart"): void {
    if (!worker.current || (busy.current && type !== "restart")) return;
    // A reset outranks a running jump or step: the worker drops the jump, and no queued or carried one runs after it.
    if (type === "restart") { pendingSeek.current = seekingTo.current = null; resetOn.current = worker.current; clearSeekTimer(); setSeekingLabel(""); setSeeking(false); }
    if (type === "restart" && (prepared?.crowdLater || prepared?.input?.laterDays || handover.busy)) {
      storedDay.current = prepared?.input?.laterDays && !handover.busy ? worker.current : null;
      restartProject.current = { id: project.id }; restartCrowd(); if (!prepared?.crowdLater) reset(); return;
    }
    const from = frameRef.current?.tick ?? 0, playing = runningRef.current;
    if (type === "step" && !thoughtThrough(project.id, from, () => { if (runningRef.current === playing) commandRef.current("step"); })) return;
    if (type === "step" && handover.step(from)) return;
    pending(true);
    stepSentAt.current = type === "step" ? performance.now() : 0;
    burst.current[type === "step" ? "step" : "reset"](); worker.current.postMessage({ type });
  }
  commandRef.current = command;
  const seekRef = React.useRef(seekToMinute); seekRef.current = seekToMinute;
  useTourSeek(seekRef);
  // `ahead` jumps the live clock forward to that minute even when it has already passed today.
  function seekToMinute(targetMinute: number, ahead = false): void {
    if (!worker.current || !prepared?.input || !output) return;
    if (prepared.crowdLater && restartProject.current?.id === project.id) { restartProject.current.minute = targetMinute; return; }
    const liveMinute = output.localMinute ?? prepared.input.settings.startMinute + output.simTime / 60;
    if (!ahead && replay.seekPast(targetMinute, output.frame.tick, liveMinute, prepared.input.minutesPerTick)) return;
    replay.backToLive();
    if (busy.current) { pendingSeek.current = targetMinute; return; }
    dispatchSeek(worker.current, prepared.input, output.frame.tick, liveMinute, targetMinute);
  }
  React.useEffect(() => {
    if (!visible || !target || !running || !output || error || composedActive || replayed) return;
    if (output.done) {
      if (busy.current) return;
      if (!output.frame.scene || reducedMotion()) return setRunning(false);
      const stop = setTimeout(() => setRunning(false), stepMs);
      return () => clearTimeout(stop);
    }
    const previous = previousFrame.current;
    const immediate = !reducedMotion() && (!previous || previous.loop !== output.frame.loop || (previous.tick !== output.frame.tick && previous.tick + 1 !== output.frame.tick));
    const delay = immediate ? 0 : Math.max(0, stepMs - (stepSentAt.current ? performance.now() - stepSentAt.current : 0));
    if (!immediate && burst.current.again(performance.now(), stepMs)) return command("step");
    let cancelWait: (() => void) | undefined;
    const clock = setTimeout(() => { cancelWait = paintGate.current.whenPainted(output.frame, () => { burst.current.picture(performance.now(), stepMs); if (runningRef.current) command("step"); }); }, delay);
    return () => { clearTimeout(clock); cancelWait?.(); };
  }, [target, running, output, stepMs, error, visible, composedActive, !replayed]);
  React.useEffect(() => {
    if (!view) return;
    heading.current?.focus({ preventScroll: true });
    const escape = (e: KeyboardEvent): void => {
      if (e.key === "Escape" && !(e.target instanceof Element && e.target.closest("dialog, [data-escape-local]"))) { e.stopPropagation(); close(); }
    };
    document.addEventListener("keydown", escape, true);
    return () => document.removeEventListener("keydown", escape, true);
  }, [view]);
  function close(): void {
    if (showActivity) { trigger.current?.focus(); setActivity(false); return; }
    (panel === "settings" ? settingsTrigger : trigger).current?.focus();
    setPanel("");
  }
  const downloadRun = useRunDownload(project.id, { prepared, tick: output?.frame.tick ?? 0, edits: () => roads.current.edits, worker, recorder, recording, setRecording, setError });
  if (!target || (prepared ? !prepared.input && !prepared.error : !hasSession(project))) return null;
  const input = prepared?.input;
  const failure = prepared?.error || error;
  const w = shown?.frame.weather;
  const phase = shown?.frame.daylight?.phase;
  const sky = [phase && (phase[0] ?? "").toUpperCase() + phase.slice(1), w && weatherText(w, phase)].filter(Boolean).join(" · ");
  const minute = shown && input ? shown.localMinute ?? input.settings.startMinute + shown.simTime / 60 : undefined;
  // Skins from before clocks read the hour off a sundial; the dial is looks only.
  const face = skins.resolve(project).artSet === "roman" ? "sundial" : "dial";
  async function save(next: Society): Promise<void> {
    const { input: checked, error: invalid, key } = await inputFor(next, true, prepared?.input && { from: prepared.input.settings.crowdFrom ?? 0 });
    if (invalid) throw Error(invalid);
    if (!checked) throw Error("This design has nothing to simulate.");
    await checkWorldInput(checked);
    if (key === prepared?.key) command("restart");
    else restartProject.current = { id: project.id };
    persist(applySessionEdits(project, next));
    setRunning(true);
  }
  const drawerHost = target.closest<HTMLElement>(".map-panel") ?? target;
  const toggleRun = (): void => {
    autoPausedByEdit.current = false;
    if (!running && !replayed) { prioritizeProfileRun(project.id, ownChoice(project)); if (output?.done) command("restart"); }
    // The press renders ahead of a step sent just before it: say so in the same render, or the dock looks at rest early.
    if (busy.current) setStepping(true);
    setRunning(!running);
  };
  return <>
    {createPortal(<LiveStripDock project={project} output={output} failure={failure} stepping={stepping} compiling={compiling || handover.busy} running={running && !composedActive} speed={speed} runningSpeed={runningSpeed} stepMs={stepMs} minute={minute} sky={sky} weather={w} face={face} view={timelineOpen ? "" : view} timelineOpen={timelineOpen} timeline={timelineSnap} minds={minds} triggerRef={trigger} settingsTriggerRef={settingsTrigger} onToggleRun={toggleRun} onSpeedChange={setSpeed} onToggleView={toggleView} onSeekToMinute={(m) => seekToMinute(m)} onExpandTimeline={() => { setPanel(""); setActivity(false); setTimelineOpen(true); }}>
      {view && <SessionActivityPanel view={view} project={project} input={input} output={shown} target={target} failure={failure} running={running} speed={speed} runningSpeed={runningSpeed} recording={recording} weather={w} minute={minute} entries={replayed?.entries ?? entries} laws={replayed ? laws.filter(law => law.tick <= replayed.tick) : laws} minds={replayed ? { ...minds, lines: minds.lines.filter(line => (line.tick ?? 0) <= replayed.tick) } : minds} headingRef={heading} seekingLabel={seekingLabel} jumpNote={replay.unrecorded} savedState={activityState} onToggleRun={toggleRun} onSpeedChange={setSpeed} onSeekToMinute={seekToMinute} onRestart={() => { resetProfileRun(project.id); replay.reset(); command("restart"); }} onDownload={downloadRun} onSaveSettings={save} scan={replay.scan} close={close} />}
    </LiveStripDock>, target)}
    {timelineOpen && input && !failure && createPortal(<TimelineDrawer snapshot={timelineSnap} input={input} currentTick={shown?.frame.tick ?? 0} running={running} speed={speed} runningSpeed={runningSpeed} seeking={seeking} seekingLabel={seekingLabel} supportsCoarseSeek={Boolean(output?.supportsCoarseSeek)} onToggleRun={toggleRun} onSpeedChange={setSpeed} onSeekToMinute={seekToMinute} replayMinute={replayed ? minute : undefined} replayTick={replayed?.tick} unrecordedNote={replay.unrecorded} onBackToLive={replay.backToLive} onCancelSeek={cancelSeek} onCollapse={() => setTimelineOpen(false)} />, drawerHost)}
    {replayed && createPortal(<ReplayBanner tick={replayed.tick} time={minute === undefined ? "" : timeText(minute)} liveTime={output && input ? timeText(output.localMinute ?? input.settings.startMinute + output.simTime / 60) : ""} playing={running} onTogglePlay={toggleRun} onBackToLive={replay.backToLive} />, drawerHost)}
  </>;
}
type FrameRoadEdits = ReturnType<typeof mergeRoadChanges>;
