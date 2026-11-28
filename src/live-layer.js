import { agentPose, liveCounts, liveSummary, normalizeLiveFrame } from "./live-frame.js";
import { neutralFace } from "./robot-avatars.js";
import { robotEnamel, robotHardware } from "./robot-design.js";
import { cityLighting, neutralLight } from "./city-lighting.js";

// Building and graph views use these sprites for agents travelling between seats.
function paintAvatar(ctx, sprite) {
  const { x, y, size: s, id } = sprite;
  const enamel = robotEnamel(robotHardware(id));
  // Steps follow the distance travelled, so a paused frame holds its stride.
  const step = sprite.moving ? Math.sin(sprite.stride * 9) : 0;
  ctx.save();
  ctx.globalAlpha = sprite.alpha;
  ctx.fillStyle = "rgba(10,18,22,.5)";
  ctx.beginPath();
  ctx.ellipse(x, y, s * 0.42, s * 0.15, 0, 0, Math.PI * 2);
  ctx.fill();
  (sprite.trail || []).forEach((p, i) => {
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

export function liveLayer(canvas, project) {
  const space = canvas.parentElement,
    pane = space.closest(".orbit-pane") || space.parentElement;
  const names = new Map(project.people.map((p) => [p.id, p.name]));
  const stage = pane.closest(".map-stage");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let lighting = neutralLight;
  function updateLighting(daylight, weather) {
    const next = cityLighting(daylight, weather);
    if (lighting !== next && stage) {
      for (const tone of ["center", "edge"]) {
        const key = "--world-sky-" + tone;
        if (next[tone]) stage.style.setProperty(key, next[tone]);
        else stage.style.removeProperty(key);
      }
    }
    lighting = next;
    if (!daylight) delete pane.dataset.dayPhase;
    else if (pane.dataset.dayPhase !== daylight.phase) pane.dataset.dayPhase = daylight.phase;
  }
  let frame = null,
    surface,
    status,
    stats,
    font, hasInk = false;
  function clear() {
    updateLighting(null);
    surface?.remove();
    status?.remove();
    stats?.remove();
    surface = status = stats = null;
    hasInk = false;
    delete pane.dataset.live;
    delete pane.dataset.liveTick;
    delete pane.dataset.liveAgents;
  }
  function set(next) {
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
    if (pane.dataset.live !== kind) pane.dataset.live = kind;
    if (pane.dataset.liveTick !== String(frame.tick)) pane.dataset.liveTick = String(frame.tick);
    const summary = liveSummary(frame);
    if (status.textContent !== summary) status.textContent = summary;
    // The title card shows the same run at a glance.
    const card = pane.querySelector(".world-card");
    if (card) {
      if (!stats) {
        stats = document.createElement("div");
        stats.className = "world-stats";
        stats.setAttribute("aria-hidden", "true");
      }
      if (!stats.isConnected) card.append(stats);
      const { moving, staying } = liveCounts(frame);
      const line = moving + " travelling · " + staying + " in place";
      if (stats.textContent !== line) stats.textContent = line;
    }
  }
  // Poses for the current scene. Call before drawing so duplicate static figures can be left out.
  function poses(locate) {
    if (!frame) return [];
    return frame.agents.map((agent) => agentPose(agent, locate));
  }
  function paint(view, sprites) {
    if (!frame) return;
    if (!sprites.length) {
      if (hasInk) {
        const ctx = surface.getContext("2d");
        ctx.resetTransform();
        ctx.clearRect(0, 0, surface.width, surface.height);
      }
      hasInk = false;
      const count = String(view.worldAgents ?? 0);
      if (pane.dataset.liveAgents !== count) pane.dataset.liveAgents = count;
      return;
    }
    if (!surface) {
      surface = document.createElement("canvas");
      surface.className = "live-world-layer";
      surface.setAttribute("aria-hidden", "true");
      canvas.after(surface);
    }
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.round(view.w * ratio),
      height = Math.round(view.h * ratio);
    if (surface.width !== width || surface.height !== height) {
      surface.width = width;
      surface.height = height;
    }
    const ctx = surface.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, view.w, view.h);
    const drawn = [],
      place = view.project;
    for (const sprite of sprites) {
      if (sprite.alpha <= 0.02) continue;
      const p = place(sprite.at);
      if (p.x < -40 || p.y < -20 || p.x > view.w + 40 || p.y > view.h + 70) continue;
      drawn.push({
        id: sprite.pose.id, x: p.x, y: p.y, depth: p.depth ?? p.y, alpha: Math.min(1, sprite.alpha),
        size: sprite.size ?? view.size, moving: sprite.pose.moving, font,
        stride: sprite.pose.stride ?? Math.hypot(sprite.at[0], sprite.at[2]),
        trail: sprite.pose.moving ? (sprite.pose.trail || []).map(place) : [],
      });
    }
    drawn.sort((a, b) => a.depth - b.depth);
    const labelled = drawn.length <= 8;
    for (const sprite of drawn) {
      if (labelled && sprite.size >= 20) sprite.name = names.get(sprite.id);
      paintAvatar(ctx, sprite);
    }
    hasInk = drawn.length > 0;
    const visible = String((view.worldAgents || 0) + drawn.length);
    if (pane.dataset.liveAgents !== visible) pane.dataset.liveAgents = visible;
  }
  return {
    set, poses, paint,
    get frame() { return frame; },
    get lighting() { return lighting; },
    get motion() { return frame && { tick: frame.renderTick, minute: frame.daylight?.minute ?? frame.localMinute, reducedMotion: reduced.matches }; },
    dispose: clear,
  };
}
