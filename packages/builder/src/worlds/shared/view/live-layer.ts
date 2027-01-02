import { openingDaylight, type Society } from "@noopolis/model";
import { liveCityLighting, crowdCounts, faceNow, liveSummary, liveWorn, normalizeLiveFrame, renderLook, speechAt, type SpeechPose } from "../../core/index.ts";
import {
  agentPose, robotEnamel, robotHardware, cityLighting, neutralLight, type CityLight, type SunContext, walkStepFromDistance,
} from "../layout/index.ts";
import type { FaceExpression, LiveDaylight, LiveWeather, NormalizedLiveFrame, WornNow } from "../../core/index.ts";
import type { AgentPose, Located, PhoneScreen, Point3 } from "../layout/index.ts";
import { idleSeconds, mindGesture, type Gesture } from "../layout/index.ts";
import { neutralFace } from "./robot-avatars.ts";
import { worldKpiPanel } from "./world-kpis.ts";
import { shownLines } from "./city-speech-lines.ts";
import { namesShown } from "./names-shown.ts";
import { qualityProfile, renderRatio } from "../three/index.ts";

// A figure the layer paints: where it stands on the canvas and how it moves.
interface Avatar {
  id: string;
  x: number;
  y: number;
  depth: number;
  alpha: number;
  size: number;
  moving: boolean;
  font: string;
  stride: number;
  trail: { x: number; y: number }[];
  name?: string | undefined;
}
// A pose to draw: where it is in the scene, how opaque, and optionally how big.
export interface LiveSprite { pose: AgentPose; at: Point3; alpha: number; size?: number | undefined }
// How the scene maps to the canvas. Only an empty paint may leave it out: the layer then reports its count.
export interface LiveView {
  w?: number;
  h?: number;
  size?: number;
  worldAgents?: number;
  project?(point: Point3): { x: number; y: number; depth?: number | undefined };
}
export interface LiveLayer {
  set(next: unknown): void;
  poses(locate: Located): AgentPose[];
  paint(view: LiveView, sprites: readonly LiveSprite[]): void;
  readonly frame: NormalizedLiveFrame | null;
  readonly lighting: CityLight;
  // The daylight the session opens with, which lights the world until its first frame.
  readonly opening: LiveDaylight | undefined;
  // How the frame moves, what its named agents wear (Clothing only) and the face each shows, for the detailed bodies.
  // `idle` is the idle bodies' clock in seconds (body-idle.ts idleSeconds).
  readonly motion: { tick: number; idle: number; minute: number | undefined; reducedMotion: boolean; worn?: WornNow | undefined;
    speech: ReadonlyMap<string, SpeechPose>; face(id: string): FaceExpression; gesture?(id: string): Gesture | undefined; phone?: ((id: string) => PhoneScreen | undefined) | undefined } | null;
  dispose(): void;
}

// Building and graph views use these sprites for agents travelling between seats.
function paintAvatar(ctx: CanvasRenderingContext2D, sprite: Avatar): void {
  const { x, y, size: s, id } = sprite;
  const enamel = robotEnamel(robotHardware(id));
  // Steps follow the distance travelled, so a paused frame holds its stride.
  const step = sprite.moving ? walkStepFromDistance(sprite.stride, 1) : 0;
  ctx.save();
  ctx.globalAlpha = sprite.alpha;
  ctx.fillStyle = "rgba(10,18,22,.5)";
  ctx.beginPath();
  ctx.ellipse(x, y, s * 0.42, s * 0.15, 0, 0, Math.PI * 2);
  ctx.fill();
  sprite.trail.forEach((p, i) => {
    ctx.fillStyle = "rgba(226,238,212," + (0.5 - i * 0.14) + ")";
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(1.4, s * (0.09 - i * 0.02)), 0, Math.PI * 2);
    ctx.fill();
  });
  const lift = Math.abs(step) * s * 0.05;
  ctx.lineWidth = Math.max(1, s * 0.045);
  ctx.strokeStyle = "#263432";
  for (const side of [-1, 1]) {
    ctx.fillStyle = "#677977";
    ctx.fillRect(x + side * s * 0.13 - s * 0.055, y - s * 0.3 - lift, s * 0.11, s * 0.28 + (side * step > 0 ? -s * 0.06 : 0));
  }
  ctx.beginPath();
  ctx.roundRect(x - s * 0.27, y - s * 0.66 - lift, s * 0.54, s * 0.42, s * 0.1);
  ctx.fillStyle = enamel;
  ctx.fill();
  ctx.stroke();
  const top = y - s * 1.52 - lift;
  ctx.beginPath();
  ctx.roundRect(x - s * 0.5, top, s, s, s * 0.3);
  ctx.fillStyle = "#526662";
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.drawImage(neutralFace(id, 144), x - s * 0.5, top, s, s);
  ctx.restore();
  ctx.strokeStyle = sprite.moving ? "#e4f1b4" : "#cbd6bc";
  ctx.stroke();
  if (sprite.name) {
    ctx.font = "600 " + Math.round(Math.max(10, Math.min(12, s * 0.42))) + "px " + sprite.font;
    const width = ctx.measureText(sprite.name).width + 8;
    ctx.fillStyle = "rgba(48,69,64,.92)";
    ctx.beginPath();
    ctx.roundRect(x - width / 2, y + 3, width, 15, 3);
    ctx.fill();
    ctx.fillStyle = "#f2f1df";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(sprite.name, x, y + 11);
  }
  ctx.restore();
}

export function liveLayer(canvas: HTMLCanvasElement, project: Society, sun?: SunContext | null, mapped = false): LiveLayer {
  const space = canvas.parentElement ?? (() => { throw Error("The live layer needs a canvas inside its world pane"); })();
  const pane = space.closest<HTMLElement>(".orbit-pane") || space.parentElement || space;
  const names = new Map(project.people.map((p) => [p.id, p.name]));
  const stage = pane.closest<HTMLElement>(".map-stage");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)"), dressed = liveWorn(project);
  let lighting = neutralLight;
  // Before the first live frame the world is lit as the session will open: its frame then changes nothing.
  const opening = openingDaylight(project);
  // The display quality can change while the world is open, so each look at the light asks for its mode again.
  const lightingMode = (): ReturnType<typeof liveCityLighting> | undefined => mapped ? liveCityLighting(qualityProfile().tier) : undefined;
  let lit: { daylight: LiveDaylight | null | undefined; weather: LiveWeather | null | undefined; mode: ReturnType<typeof lightingMode>; detailed: boolean };
  function updateLighting(daylight: LiveDaylight | null | undefined, weather?: LiveWeather | null): void {
    const detailed = renderLook() === "detailed";
    lit = { daylight, weather, mode: lightingMode(), detailed };
    const next = cityLighting(daylight, weather, sun, lit.mode, detailed);
    if (lighting !== next && stage) {
      for (const tone of ["center", "edge"] as const) {
        const key = "--world-sky-" + tone;
        const color = next[tone];
        if (color) stage.style.setProperty(key, color);
        else stage.style.removeProperty(key);
      }
    }
    lighting = next;
    if (!daylight) delete pane.dataset["dayPhase"];
    else if (pane.dataset["dayPhase"] !== String(daylight.phase)) pane.dataset["dayPhase"] = String(daylight.phase);
  }
  let frame: NormalizedLiveFrame | null = null,
    surface: HTMLCanvasElement | null = null,
    status: HTMLParagraphElement | null = null,
    kpis: ReturnType<typeof worldKpiPanel> | null = null,
    font = "", hasInk = false;
  function setCount(name: string, value: number | undefined): void {
    const next = value === undefined ? undefined : String(value);
    if (pane.dataset[name] === next) return;
    if (next === undefined) delete pane.dataset[name];
    else pane.dataset[name] = next;
  }
  function updateCrowd(crowd: ReturnType<typeof crowdCounts>): void {
    setCount("crowdTotal", crowd?.total);
    setCount("crowdMoving", crowd?.moving);
    setCount("crowdRiding", crowd?.riding);
    setCount("crowdGroups", crowd?.groups);
    setCount("crowdDriving", crowd?.driving);
  }
  function clear(): void {
    updateLighting(opening);
    surface?.remove();
    status?.remove();
    kpis?.element.remove();
    surface = status = kpis = null;
    hasInk = false;
    delete pane.dataset["live"];
    delete pane.dataset["liveTick"];
    delete pane.dataset["liveAgents"];
    updateCrowd(null);
  }
  function set(next: unknown): void {
    frame = normalizeLiveFrame(next);
    if (!frame) return clear();
    updateLighting(frame.daylight, frame.weather);
    if (!status) {
      status = document.createElement("p");
      status.className = "live-world-status";
      status.setAttribute("role", "status");
      pane.append(status);
      font = getComputedStyle(space).fontFamily || "sans-serif";
    }
    const kind = frame.weather ? "weather" : "agents";
    if (pane.dataset["live"] !== kind) pane.dataset["live"] = kind;
    if (pane.dataset["liveTick"] !== String(frame.tick)) pane.dataset["liveTick"] = String(frame.tick);
    updateCrowd(crowdCounts(frame));
    const summary = liveSummary(frame);
    if (status.textContent !== summary) status.textContent = summary;
    // The world toolbox shows the same run at a glance, with each figure's hourly trend.
    const card = pane.querySelector(".world-card");
    if (card) {
      kpis ??= worldKpiPanel(!!card.querySelector('[data-pending-hud="kpis"] .world-kpis-crowd'));
      if (!kpis.element.isConnected) {
        // The figures replace their stand-in (workbench/world-pane) in the same frame, at the same size.
        const pending = card.querySelector<HTMLElement>('[data-pending-hud="kpis"]');
        const wantExpanded = pending?.querySelector<HTMLElement>(".world-kpis-expand")?.dataset["wantExpanded"] === "true";
        pending?.remove();
        card.append(kpis.element);
        if (wantExpanded) kpis.element.querySelector<HTMLButtonElement>(".world-kpis-expand")?.click();
      }
      kpis.update(frame);
    }
  }
  // Poses for the current scene. Call before drawing so duplicate static figures can be left out.
  function poses(locate: Located): AgentPose[] {
    if (!frame) return [];
    return frame.agents.map((agent) => agentPose(agent, locate));
  }
  function paint(view: LiveView, sprites: readonly LiveSprite[]): void {
    if (!frame) return;
    if (!sprites.length) {
      if (hasInk && surface) {
        const ctx = surface.getContext("2d");
        ctx?.resetTransform();
        ctx?.clearRect(0, 0, surface.width, surface.height);
      }
      hasInk = false;
      const count = String(view.worldAgents ?? 0);
      if (pane.dataset["liveAgents"] !== count) pane.dataset["liveAgents"] = count;
      return;
    }
    const { w, h, project: place } = view;
    if (w === undefined || h === undefined || !place) return;
    if (!surface) {
      surface = document.createElement("canvas");
      surface.className = "live-world-layer";
      surface.setAttribute("aria-hidden", "true");
      canvas.after(surface);
    }
    const ratio = renderRatio();
    const width = Math.round(w * ratio),
      height = Math.round(h * ratio);
    if (surface.width !== width || surface.height !== height) {
      surface.width = width;
      surface.height = height;
    }
    const ctx = surface.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const drawn: Avatar[] = [];
    for (const sprite of sprites) {
      if (sprite.alpha <= 0.02) continue;
      const p = place(sprite.at);
      if (p.x < -40 || p.y < -20 || p.x > w + 40 || p.y > h + 70) continue;
      const moving = !!sprite.pose.moving;
      drawn.push({
        id: sprite.pose.id, x: p.x, y: p.y, depth: p.depth ?? p.y, alpha: Math.min(1, sprite.alpha),
        size: sprite.size ?? view.size ?? 0, moving, font,
        stride: sprite.pose.stride ?? Math.hypot(sprite.at[0], sprite.at[2]),
        trail: moving ? (sprite.pose.trail || []).map(place) : [],
      });
    }
    drawn.sort((a, b) => a.depth - b.depth);
    const labelled = drawn.length <= 8 && namesShown();
    for (const sprite of drawn) {
      if (labelled && sprite.size >= 20) sprite.name = names.get(sprite.id);
      paintAvatar(ctx, sprite);
    }
    hasInk = drawn.length > 0;
    const visible = String((view.worldAgents || 0) + drawn.length);
    if (pane.dataset["liveAgents"] !== visible) pane.dataset["liveAgents"] = visible;
  }
  updateLighting(opening);
  return {
    set, poses, paint,
    get frame() { return frame; },
    get lighting() {
      if (lit.mode !== lightingMode() || lit.detailed !== (renderLook() === "detailed")) updateLighting(lit.daylight, lit.weather);
      return lighting;
    },
    opening,
    get motion() {
      if (!frame) return null;
      const worn = dressed(frame), now = performance.now(), sentiments = frame.sentiments;
      // A speaker's mouth moves while their line is up (still, with reduced motion); otherwise the face shows the mood.
      const speech = new Map<string, SpeechPose>();
      if (!reduced.matches) for (const line of shownLines(now)) {
        if (!line.note && line.until > now) speech.set(line.agent, speechAt(line, now));
      }
      const face = (id: string): FaceExpression => faceNow(id, sentiments?.[id]?.sentiment, speech.has(id), now);
      const { renderTick, tickSeconds, playbackSecondsPerTick } = frame, idle = idleSeconds(renderTick, tickSeconds, playbackSecondsPerTick);
      const gesture = (id: string): Gesture | undefined => reduced.matches ? undefined : mindGesture(id, renderTick, tickSeconds, playbackSecondsPerTick);
      return { tick: frame.renderTick, idle, minute: frame.daylight?.minute ?? frame.localMinute, reducedMotion: reduced.matches, ...(worn && { worn }), face, speech, gesture };
    },
    dispose() {
      clear();
      updateLighting(null);
    },
  };
}
