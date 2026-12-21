// Tracks live browser session metrics (tick rate, agents awake, sim time) from EditorSurface frames
// without modifying LivePlayback.tsx. Updates only when frame.tick changes, keeping animation frames free.
import type { SceneObservation, Society } from "@noopolis/model";

export interface BrowserSessionStats {
  projectId: string;
  active: boolean;
  tick: number;
  tickRate: number;
  agentsAwake: number;
  agentsTotal: number;
  simTime: string;
  phase: string;
  updatedAt: number;
  scene?: SceneObservation;
}

interface FrameLike {
  scene?: SceneObservation;
  tick?: unknown;
  loop?: unknown;
  agents?: unknown;
  daylight?: unknown;
  localMinute?: unknown;
  simTime?: unknown;
}

interface InternalTracker {
  stats: BrowserSessionStats;
  lastTick: number;
  lastLoop: number;
  stamps: number[];
}

const emptyStats = (projectId = "", agentsTotal = 0): BrowserSessionStats => ({
  projectId,
  active: false,
  tick: 0,
  tickRate: 0,
  agentsAwake: 0,
  agentsTotal,
  simTime: "--:--",
  phase: "",
  updatedAt: 0,
});

const tracker: InternalTracker = {
  stats: emptyStats(),
  lastTick: -1,
  lastLoop: -1,
  stamps: [],
};

const listeners = new Set<() => void>();

export function formatSimClock(minute: number): string {
  const total = ((Math.floor(minute) % 1440) + 1440) % 1440;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
}

function readMinute(frame: FrameLike, fallbackMinute: number): { minute: number; phase: string } {
  const dl = typeof frame.daylight === "object" && frame.daylight !== null
    ? (frame.daylight as { minute?: unknown; phase?: unknown })
    : null;
  const phase = typeof dl?.phase === "string" ? dl.phase : "";
  if (typeof dl?.minute === "number" && Number.isFinite(dl.minute)) {
    return { minute: dl.minute, phase };
  }
  if (typeof frame.localMinute === "number" && Number.isFinite(frame.localMinute)) {
    return { minute: frame.localMinute, phase };
  }
  if (typeof frame.simTime === "number" && Number.isFinite(frame.simTime)) {
    return { minute: fallbackMinute + frame.simTime / 60, phase };
  }
  return { minute: fallbackMinute, phase };
}

function countAwake(agents: unknown, fallbackTotal: number): { awake: number; total: number } {
  if (!Array.isArray(agents)) return { awake: 0, total: fallbackTotal };
  const total = Math.max(fallbackTotal, agents.length);
  let awake = 0;
  for (const item of agents) {
    if (typeof item !== "object" || item === null) continue;
    const rec = item as { stage?: unknown; offstage?: unknown };
    if (rec.offstage === true) continue;
    const stage = typeof rec.stage === "string" ? rec.stage.toLowerCase() : "";
    if (stage !== "asleep" && stage !== "sleeping") awake += 1;
  }
  return { awake, total };
}

export function recordSessionFrame(project: Pick<Society, "id" | "people" | "liveSession">, frame: object | null, now = performance.now()): void {
  if (!frame) {
    if (tracker.stats.projectId === project.id && tracker.stats.active) {
      tracker.stats = emptyStats(project.id, project.people.length);
      tracker.lastTick = -1;
      tracker.lastLoop = -1;
      tracker.stamps = [];
      for (const fn of listeners) fn();
    }
    return;
  }
  const f = frame as FrameLike;
  const tick = typeof f.tick === "number" ? f.tick : -1;
  const loop = typeof f.loop === "number" ? f.loop : 0;
  if (tick < 0) return;

  // Skip interpolated animation frames belonging to the same tick so we never re-render at 60 fps.
  if (tracker.stats.projectId === project.id && tracker.lastTick === tick && tracker.lastLoop === loop) return;

  if (tracker.stats.projectId !== project.id || loop !== tracker.lastLoop || tick < tracker.lastTick) {
    tracker.stamps = [now];
  } else {
    tracker.stamps.push(now);
    if (tracker.stamps.length > 8) tracker.stamps.shift();
  }

  let tickRate = 0;
  if (tracker.stamps.length >= 2) {
    const first = tracker.stamps[0] ?? now;
    const spanSec = (now - first) / 1000;
    if (spanSec > 0.05) {
      tickRate = Math.round(((tracker.stamps.length - 1) / spanSec) * 10) / 10;
    }
  }

  const startMin = project.liveSession?.startMinute ?? 540;
  const { minute, phase } = readMinute(f, startMin);
  const { awake, total } = countAwake(f.agents, project.people.length);

  tracker.lastTick = tick;
  tracker.lastLoop = loop;
  tracker.stats = {
    projectId: project.id,
    active: true,
    tick,
    tickRate,
    agentsAwake: awake,
    agentsTotal: total,
    simTime: formatSimClock(f.scene?.minute ?? minute),
    phase,
    updatedAt: now,
    ...(f.scene && { scene: f.scene }),
  };
  for (const fn of listeners) fn();
}

export function getSessionStats(project: Pick<Society, "id" | "people">): BrowserSessionStats {
  if (tracker.stats.projectId === project.id) return tracker.stats;
  return emptyStats(project.id, project.people.length);
}

export function subscribeSessionStats(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
