// The live dock over the world: plays the design's session in a worker and hands each observed frame
// (blended between ticks) to the world, with the activity log, transport lists and session settings.
import * as React from "react";
import { createPortal } from "react-dom";
import { civicEventOf, mergeRoadChanges, type Society } from "@noopolis/model";
import { saveDownload } from "../../simulation/export/index.ts";
import { checkWorldInput, compileSession, frameTransition, loadEngine, openWorldWorker, type LiveFrame } from "../../simulation/live/index.ts";
import { SkyDial } from "../../ui/components.ts";
import { skins } from "../../worlds/contract/index.ts";
import { LawPanel, lawLogLine, type LawEntry } from "./LawPanel.tsx";
import { LiveSettings } from "./LiveSettings.tsx";
import { SessionActivitySidebar, type SessionActivitySavedState } from "./SessionActivitySidebar.tsx";
import { defaultPlaybackSpeed, stepIntervalMs, targetTickForTime, weatherTiming } from "./live-speed.ts";
import { afterLayers, LoadProgress, trackLayer, worldsSettled } from "../shared/index.ts";
import { enrichLiveFrame, recordLiveFrame } from "../inspector/agent-pov.ts";
import { applySessionEdits, eventLines, frameTime, hasSession, inputFor, messageOf, replyOf, timeText, weatherText, type FrameReply, type LogLine, type PreparedInput } from "./live-log.ts";

// The world the dock draws into.
export interface LiveView { setLiveFrame(frame: object | null, animate?: boolean): void }

export interface LivePlaybackProps {
  project: Society;
  // A new live revision restarts the session.
  revision: number;
  // The element in the world pane the dock renders into.
  target: HTMLElement | null;
  handle: React.RefObject<LiveView | null>;
  persist(placesChanged?: boolean, options?: { keepPlaying?: boolean }): void;
  activityOpen?: boolean; onActivityChange?(open: boolean): void; selectedId?: string | null | undefined;
}

type Frame = FrameReply["frame"];
type Sampler = NonNullable<ReturnType<typeof frameTransition>>;
interface Playback { frame?: Frame; fraction?: number; blend?: Sampler | null | false; shown?: LiveFrame }

const reducedMotion = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function LivePlayback({ project, revision, target, handle, persist, activityOpen, onActivityChange, selectedId }: LivePlaybackProps): React.JSX.Element | null {
  // The session input compiles on a worker once the world's layout is in, while the meshes mount: the main thread
  // stays free, and a large city's compile (a second or more) no longer waits for the mount to start.
  // The dock reads as busy while an input compiles, so a test or a script knows a restart may still come.
  const [prepared, setPrepared] = React.useState<PreparedInput | null>(null), [compiling, setCompiling] = React.useState(true);
  React.useEffect(() => {
    // The last input stays until the new one is ready, so an edit with the same input keeps the session playing.
    let open = true;
    const done = trackLayer("session");
    setCompiling(true);
    void afterLayers(["layout"]).then(() => compileSession(project)).then((input) => {
      if (!open) return;
      setPrepared(input);
      setCompiling(false);
      done();
    });
    return () => { open = false; done(); };
  }, [project, revision]);
  const worker = React.useRef<Worker | null>(null), busy = React.useRef(false);
  // The engines download once the world's own chunk is in, and a worker starts reading them while the main
  // thread compiles the input; the session then opens on that worker.
  const warm = React.useRef<Worker | null>(null);
  React.useEffect(() => {
    let open = true;
    if (!hasSession(project)) return;
    void worldsSettled().then(loadEngine).then(() => {
      if (open && !worker.current && !warm.current) warm.current = openWorldWorker();
    }, () => {});
    return () => { open = false; warm.current?.terminate(); warm.current = null; };
  }, []);
  const [stepping, setStepping] = React.useState(false), [seekingLabel, setSeekingLabel] = React.useState("");
  const seekTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null), pendingSeek = React.useRef<number | null>(null), seekTargetText = React.useRef("");
  const clearSeekTimer = (): void => { if (seekTimer.current) { clearTimeout(seekTimer.current); seekTimer.current = null; } };
  const pending = (on: boolean): void => { busy.current = on; setStepping(on); };
  const dispatchSeek = (w: Worker, cur: NonNullable<PreparedInput["input"]>, tick: number, curMin: number, targetMin: number): void => {
    const jump = targetTickForTime({
      targetMinute: targetMin, startMinute: cur.settings.startMinute, currentTick: tick, currentMinute: curMin,
      minutesPerTick: cur.minutesPerTick, maxTicks: cur.settings.ticks,
    });
    if (!jump.restart && jump.tick === tick) return;
    pending(true);
    clearSeekTimer();
    seekTargetText.current = timeText(targetMin);
    seekTimer.current = setTimeout(() => setSeekingLabel(`Jumping to ${seekTargetText.current}…`), 100);
    w.postMessage({ type: "seek", tick: jump.tick, restart: jump.restart });
  };
  const recorder = React.useRef<Worker | null>(null);
  const [recording, setRecording] = React.useState(false);
  const frameRef = React.useRef<Frame | null>(null), previousFrame = React.useRef<Frame | null>(null), stepSentAt = React.useRef(0), skyEpoch = React.useRef(0);
  const playback = React.useRef<Playback>({});
  const roads = React.useRef<{ edits: FrameRoadEdits; preview: { closedRoads: string[]; roadsNextPass: boolean } | null }>({ edits: [], preview: null });
  const panelRef = React.useRef<HTMLElement | null>(null);
  const [output, setOutput] = React.useState<FrameReply | null>(null), [error, setError] = React.useState("");
  const [running, setRunning] = React.useState(() => !reducedMotion());
  const runningRef = React.useRef(running), autoPausedByEdit = React.useRef(false);
  runningRef.current = running;
  React.useEffect(() => {
    const onPlayback = (event: Event): void => {
      const action = event instanceof CustomEvent ? (event.detail as { action?: string } | null)?.action : undefined;
      if (action === "pause-for-edit" && runningRef.current) { autoPausedByEdit.current = true; setRunning(false); }
      else if (action === "resume-from-edit" && autoPausedByEdit.current) { autoPausedByEdit.current = false; setRunning(true); }
    };
    window.addEventListener("noopolis:live-playback", onPlayback);
    return () => window.removeEventListener("noopolis:live-playback", onPlayback);
  }, []);
  const [visible, setVisible] = React.useState(() => !document.hidden);
  React.useEffect(() => {
    const changed = (): void => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", changed);
    return () => document.removeEventListener("visibilitychange", changed);
  }, []);
  const [speed, setSpeedState] = React.useState(() => defaultPlaybackSpeed(project));
  const speedOverridden = React.useRef(false);
  const setSpeed = (next: number): void => {
    speedOverridden.current = true;
    setSpeedState(next);
  };
  React.useEffect(() => {
    if (!speedOverridden.current && prepared?.input) {
      setSpeedState(defaultPlaybackSpeed(project, prepared.input));
    }
  }, [project, prepared?.input]);
  const [panel, setPanel] = React.useState<"" | "settings" | "laws">("");
  const [localActivity, setLocalActivity] = React.useState(false);
  const activityState = React.useRef<SessionActivitySavedState>({ tab: "feed", timeInput: null, scrollByTab: {}, vehicleSearch: "" });
  const showActivity = onActivityChange ? !!activityOpen : localActivity;
  const setActivity = (open: boolean): void => { if (open) setPanel(""); if (onActivityChange) onActivityChange(open); else setLocalActivity(open); };
  const togglePanel = (next: "settings" | "laws"): void => { if (showActivity) setActivity(false); setPanel(panel === next ? "" : next); };
  const stepMs = stepIntervalMs(prepared?.input?.minutesPerTick, speed);
  const timing = weatherTiming(prepared?.input?.minutesPerTick, speed);
  const [entries, setEntries] = React.useState<LogLine[]>([]);
  const [laws, setLaws] = React.useState<LawEntry[]>([]);
  const trigger = React.useRef<HTMLButtonElement>(null), settingsTrigger = React.useRef<HTMLButtonElement>(null), heading = React.useRef<HTMLHeadingElement>(null);
  const projectRef = React.useRef(project);
  projectRef.current = project;
  React.useEffect(() => {
    const panel = target?.closest<HTMLElement>(".map-panel");
    if (!panel) return;
    panelRef.current = panel;
    const changeRoad = (event: Event): void => {
      if (!(event instanceof CustomEvent)) return;
      const detail: unknown = event.detail;
      if (typeof detail === "object" && detail !== null && "id" in detail && "closed" in detail)
        worker.current?.postMessage({ type: "road", id: detail.id, closed: detail.closed });
    };
    panel.addEventListener("noopolis-road-change", changeRoad);
    return () => { panel.removeEventListener("noopolis-road-change", changeRoad); panelRef.current = null; };
  }, [target]);
  function show(frame: LiveFrame | null | undefined, animate?: boolean): void {
    if (!frame) { handle.current?.setLiveFrame(null, animate); return; }
    const preview = roads.current.preview, rt = frame.renderTick ?? frame.tick;
    handle.current?.setLiveFrame({ ...frame, ...preview, rainTime: rt * timing.rainSecPerTick, cloudSecPerTick: timing.cloudSecPerTick, tickSeconds: timing.tickSeconds, skyEpoch: skyEpoch.current }, animate);
  }
  React.useEffect(() => {
    setOutput(null); setError(""); setEntries([]); setLaws([]); previousFrame.current = null; frameRef.current = null; playback.current = {};
    roads.current = { edits: [], preview: null };
    const input = prepared?.input;
    if (!prepared) return;
    if (!input) { handle.current?.setLiveFrame(null); return; }
    let engine: Worker | null = null, open = true;
    pending(true);
    // The engines arrive in their own chunk; nothing above the dock waits for them.
    const engines = trackLayer("simulation");
    const start = (opened: Worker): void => {
      engine = opened;
      worker.current = opened;
      opened.onmessage = (event) => {
        const data = replyOf(event);
        if (data.type === "road-error") {
          panelRef.current?.querySelector("#orbit")?.dispatchEvent(new CustomEvent("noopolis-road-error", { detail: data }));
          return;
        }
        if (data.type === "road-changed") {
          roads.current.edits = mergeRoadChanges(roads.current.edits, [data.change]);
          roads.current.preview = { closedRoads: data.closedRoads, roadsNextPass: data.nextPass };
          show(playback.current.shown || frameRef.current);
          const design = projectRef.current;
          design.liveSession ??= {};
          design.liveSession.roadChanges = mergeRoadChanges(design.liveSession.roadChanges, [data.change]);
          persist(false, { keepPlaying: true });
          return;
        }
        if (data.type === "seek-progress") {
          const at = data.localMinute !== undefined ? ` (${timeText(data.localMinute)})` : "";
          setSeekingLabel(`Jumping to ${seekTargetText.current}${at}…`);
          return;
        }
        pending(false);
        clearSeekTimer();
        setSeekingLabel("");
        engines();
        if (data.type === "error") { pendingSeek.current = null; setError(data.message); setRunning(false); return; }
        if (data.type !== "frame") return;
        roads.current.preview = null;
        if (!data.frame.daylight && Number.isFinite(data.localMinute)) data.frame = { ...data.frame, localMinute: data.localMinute ?? 0 };
        const design = projectRef.current, tick = data.frame.tick;
        data.frame = enrichLiveFrame(design, data.frame, input.settings.anchors);
        const prevTick = frameRef.current?.tick ?? -1, resetLog = tick === 0 || (!!data.sought && tick < prevTick);
        previousFrame.current = data.sought ? null : frameRef.current; frameRef.current = data.frame;
        if (data.sought || tick === 0 || tick < prevTick) skyEpoch.current++;
        // Law changes are world.act events in the ledger; the history keeps every one, the log its line.
        const passed = data.events.flatMap((e): LawEntry[] => { const law = civicEventOf(design, e); return law ? [{ tick, event: law }] : []; });
        const time = frameTime(data, input);
        const lines = [...eventLines(data, design, input), ...passed.map((law) => lawLogLine(design, law, time))];
        setEntries(old => [...(resetLog ? [] : old), ...lines].slice(-80));
        setLaws(old => (resetLog ? passed : passed.length ? [...old, ...passed] : old));
        recordLiveFrame(data, design, input);
        setOutput(data);
        if (pendingSeek.current !== null) {
          const queued = pendingSeek.current;
          pendingSeek.current = null;
          dispatchSeek(opened, input, tick, data.localMinute ?? input.settings.startMinute + data.simTime / 60, queued);
        }
      };
      opened.onerror = (event) => { pending(false); clearSeekTimer(); setSeekingLabel(""); pendingSeek.current = null; setError(event.message || "The world worker could not open."); setRunning(false); };
      opened.postMessage({ type: "open", input });
    };
    loadEngine().then(() => {
      if (!open) return;
      try {
        start(warm.current ?? openWorldWorker());
        warm.current = null;
      }
      catch (err) { pending(false); setError(messageOf(err)); }
    }, (err: unknown) => { if (open) { pending(false); setError(messageOf(err)); } });
    return () => {
      open = false;
      clearSeekTimer();
      setSeekingLabel("");
      pendingSeek.current = null;
      engines();
      engine?.terminate();
      worker.current = null; recorder.current?.terminate(); recorder.current = null;
    };
  }, [prepared?.key, !prepared, project.id, handle]);
  React.useEffect(() => { setRecording(false); }, [prepared?.key]);
  React.useEffect(() => { if (target) show(playback.current.shown || frameRef.current); }, [target, handle]);
  React.useLayoutEffect(() => {
    if (!target || !output || !visible) return;
    const state = playback.current;
    if (state.frame !== output.frame) {
      state.frame = output.frame;
      state.fraction = 0;
      state.blend = !reducedMotion() && frameTransition(previousFrame.current, output.frame,
        !!target.closest(".map-panel")?.querySelector("[data-idle-actors]"));
    } else if (!running && state.shown) {
      show(state.shown);
      return;
    }
    const blend = state.blend;
    if (!running || !blend || (state.fraction ?? 0) >= 1) {
      state.shown = output.frame;
      state.fraction = 1;
      show(output.frame);
      return;
    }
    let raf = 0, drawn = -Infinity;
    const start = performance.now() - (state.fraction ?? 0) * stepMs;
    const paint = (now: number): void => {
      const part = Math.min(1, (now - start) / stepMs);
      if (part >= 1 || now - drawn >= 16) {
        state.fraction = part;
        state.shown = blend(part);
        show(state.shown, true);
        drawn = now;
      }
      if (part < 1) raf = requestAnimationFrame(paint);
    };
    raf = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(raf);
  }, [target, output, running, stepMs, handle, visible]);
  function command(type: "step" | "loop" | "restart"): void {
    if (busy.current || !worker.current) return;
    pending(true);
    stepSentAt.current = type === "step" ? performance.now() : 0;
    worker.current.postMessage({ type });
  }
  function seekToMinute(targetMinute: number): void {
    if (!worker.current || !prepared?.input || !output) return;
    if (busy.current) { pendingSeek.current = targetMinute; return; }
    dispatchSeek(
      worker.current, prepared.input, output.frame.tick,
      output.localMinute ?? prepared.input.settings.startMinute + output.simTime / 60, targetMinute,
    );
  }
  React.useEffect(() => {
    if (!visible || !target || !running || !output || error) return;
    if (output.done) {
      if (!busy.current) setRunning(false);
      return;
    }
    // On opening or restart, step tick 1 right away so smooth tick 0 -> tick 1 interpolation begins immediately.
    const previous = previousFrame.current;
    const immediate = !reducedMotion() && (!previous || previous.loop !== output.frame.loop || previous.tick + 1 !== output.frame.tick);
    const delay = immediate ? 0 : Math.max(0, stepMs - (stepSentAt.current ? performance.now() - stepSentAt.current : 0));
    const clock = setTimeout(() => command("step"), delay);
    return () => clearTimeout(clock);
  }, [target, running, output, stepMs, error, visible]);
  const activeSurface = showActivity ? "activity" : panel;
  React.useEffect(() => {
    if (!activeSurface) return;
    heading.current?.focus({ preventScroll: true });
    const escape = (e: KeyboardEvent): void => {
      if (e.key === "Escape" && !(e.target instanceof Element && e.target.closest("dialog"))) { e.stopPropagation(); close(); }
    };
    document.addEventListener("keydown", escape, true);
    return () => document.removeEventListener("keydown", escape, true);
  }, [activeSurface]);
  function close(): void {
    if (showActivity) { trigger.current?.focus(); setActivity(false); return; }
    (panel === "settings" ? settingsTrigger : trigger).current?.focus();
    setPanel("");
  }
  function downloadRun(): void {
    if (recorder.current) return;
    const runner = openWorldWorker(), chunks: string[] = [];
    recorder.current = runner;
    setRecording(true);
    const finish = (): void => { runner.terminate(); recorder.current = null; setRecording(false); };
    runner.onmessage = (event) => {
      const data = replyOf(event);
      if (data.type === "chunk") { chunks.push(data.chunk); return; }
      if (data.type === "complete") saveDownload(project.id + "-session.jsonl", new Blob(chunks), "application/x-ndjson");
      else if ("message" in data) setError(data.message);
      finish();
    };
    runner.onerror = (e) => { setError(e.message || "The recording could not finish."); finish(); };
    runner.postMessage({ type: "record", input: prepared?.input, roadChanges: roads.current.edits });
  }
  if (!target || (prepared ? !prepared.input && !prepared.error : !hasSession(project))) return null;
  const input = prepared?.input;
  const failure = prepared?.error || error;
  const w = output?.frame.weather;
  const phase = output?.frame.daylight?.phase;
  const sky = [phase && (phase[0] ?? "").toUpperCase() + phase.slice(1), w && weatherText(w, phase)].filter(Boolean).join(" · ");
  const minute = output && input ? output.localMinute ?? input.settings.startMinute + output.simTime / 60 : undefined;
  // Skins from before clocks read the hour off a sundial; the dial is looks only.
  const face = skins.resolve(project).artSet === "roman" ? "sundial" : "dial";
  async function save(next: Society): Promise<void> {
    const { input: checked, error: invalid } = await inputFor(next);
    if (invalid) throw Error(invalid);
    if (!checked) throw Error("This design has nothing to simulate.");
    await checkWorldInput(checked);
    persist(applySessionEdits(project, next));
    setRunning(true);
  }
  const sidebarHost = target.closest(".shell") ?? document.body;
  return <>
    {createPortal(<div
      className="live-dock"
      aria-label="Live simulation"
      aria-busy={stepping || compiling}
      data-live-tick={output?.frame.tick}
      data-live-loop={output?.frame.loop}
      data-live-speed={speed}
      data-live-step-ms={Math.round(stepMs)}
    >
      <div className="live-strip">
        {!failure && <button type="button" className="live-play" aria-label={running ? "Pause live simulation" : "Play live simulation"} onClick={() => {
          autoPausedByEdit.current = false;
          if (!running && output?.done) command("restart");
          setRunning(!running);
        }}><span aria-hidden="true">{running ? "Ⅱ" : "▶"}</span></button>}
        <button type="button" ref={trigger} aria-label="Show session activity" aria-expanded={showActivity} onClick={() => setActivity(!showActivity)}>
          {/* Before the first frame the dial and the sky line keep their places, so the clock never moves. */}
          {minute !== undefined && !failure ? <SkyDial face={face} state={{ minute, cloud: w?.cloud ?? 0, rain: w?.rain ?? 0, wind: w?.wind ?? 0 }} />
            : !output && !failure && <span className="sky-dial sky-dial-pending" aria-hidden="true" />}
          <span className="live-clock"><span className="live-time"><span className={"live-dot" + (running && !failure ? " on" : "")} />
            {failure ? "Session issue" : minute !== undefined ? timeText(minute) : "Opening"}</span>
          {(sky || (!output && !failure)) && <span className="live-sky">{sky || " "}</span>}</span></button>
        {project.civics && <button type="button" className="live-laws" aria-label="Show law history" aria-expanded={panel === "laws"} onClick={() => togglePanel("laws")}>Laws</button>}
        <button type="button" ref={settingsTrigger} aria-label="Edit live session" aria-expanded={panel === "settings"} onClick={() => togglePanel("settings")}>Session</button>
      </div>
      {panel && <section className="live-popover" role="region" aria-label={titles[panel] ?? panel}>
        <header><h2 tabIndex={-1} ref={heading}>{titles[panel]}</h2><button type="button" aria-label="Close session panel" onClick={close}>×</button></header>
        {failure && <p role="alert">{failure}</p>}
        {panel === "laws" && <LawPanel project={project} live={laws} tick={output?.frame.tick} />}
        {panel === "settings" && input && <LiveSettings project={project} input={input} onSave={save} close={close} />}
      </section>}
      {!panel && !showActivity && <LoadProgress />}
    </div>, target)}
    {showActivity && createPortal(
      <SessionActivitySidebar
        project={project} input={input} output={output} previousFrame={previousFrame.current} selectedId={selectedId} target={target} failure={failure}
        running={running} speed={speed} recording={recording} weather={w} minute={minute} savedState={activityState}
        entries={entries} headingRef={heading} seekingLabel={seekingLabel}
        onToggleRun={() => { if (!running && output?.done) command("restart"); setRunning(!running); }}
        onSpeedChange={setSpeed}
        onSeekToMinute={seekToMinute}
        onRestart={() => command("restart")}
        onOpenSettings={() => { setActivity(false); setPanel("settings"); }}
        onDownload={downloadRun}
        close={close}
      />,
      sidebarHost,
    )}
  </>;
}

const titles: Readonly<Record<string, string>> = { activity: "Session activity", settings: "Session settings", laws: "Law history" };

type FrameRoadEdits = ReturnType<typeof mergeRoadChanges>;