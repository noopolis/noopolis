// A live frame is the whole input of a preview picture. Nothing here keeps time or draws chance.
const unit = (n) => (Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0);
const text = (v) => (typeof v === "string" && v ? v : undefined);

export function normalizeLiveFrame(frame) {
  if (!frame || typeof frame !== "object") return null;
  const seen = new Set(),
    agents = [];
  for (const a of Array.isArray(frame.agents) ? frame.agents : []) {
    const id = text(a?.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    if (a.offstage || (a.awaitingPlace && !a.at)) {
      agents.push({ id, moving: !!a.awaitingPlace, offstage: true, ...(a.awaitingPlace && { awaitingPlace: true, navigation: "crowded" }) });
      continue;
    }
    const from = text(a.from),
      to = text(a.to),
      progress = unit(a.progress);
    // A trip that has not started or has ended is a stay at one of its ends.
    const stage = text(a.stage);
    const at = Array.isArray(a.at) && a.at.length === 4 && a.at.every(Number.isFinite) ? a.at : undefined;
    const moving = !!from && !!to && from !== to && (!!at || !!stage || !!a.awaitingEntry || (progress > 0 && progress < 1));
    const place = moving ? undefined : text(a.place) || (progress >= 1 ? to || from : from || to);
    const bend = Number.isFinite(a.bend) ? Math.max(-2, Math.min(2, a.bend)) : 0;
    agents.push(moving ? { id, from, to, progress, bend, moving, mode: text(a.mode) || "walk",
      ...(frame.physicalWalk && { physicalWalk: true }),
      ...(typeof a.footMoving === "boolean" && { footMoving: a.footMoving }),
      ...(at && { at }), ...(a.awaitingEntry && { awaitingEntry: true }),
      ...(a.navigation && { navigation: a.navigation }),
      ...(a.footStage && { footStage: a.footStage, footProgress: unit(a.footProgress) }),
      ...(text(a.route) && { route: a.route }), ...(Number.isFinite(a.departedAt) && { departedAt: a.departedAt }),
      ...(stage && { stage, stageProgress: unit(a.stageProgress), service: text(a.service), board: text(a.board), alight: text(a.alight) }),
      ...(text(a.vehicleId) && { vehicleId: a.vehicleId, driver: text(a.driver), fromParking: text(a.fromParking),
        toParking: text(a.toParking) }) } : { id, place, moving });
  }
  const w = frame.weather && typeof frame.weather === "object" ? frame.weather : null;
  return {
    tick: Number.isFinite(frame.tick) ? frame.tick : 0,
    ...(frame.physicalWalk && { physicalWalk: true }),
    ...(Number.isFinite(frame.localMinute) && { localMinute: ((frame.localMinute % 1440) + 1440) % 1440 }),
    renderTick: Number.isFinite(frame.renderTick) ? frame.renderTick : frame.tick || 0,
    loop: Number.isFinite(frame.loop) ? frame.loop : 0,
    trafficDistance: Number.isFinite(frame.trafficDistance) ? frame.trafficDistance : undefined,
    agents, ...(Array.isArray(frame.vehicles) && { vehicles: frame.vehicles }),
    ...(Number.isFinite(frame.daylight?.minute) && Number.isFinite(frame.daylight.light) &&
      { daylight: { minute: ((frame.daylight.minute % 1440) + 1440) % 1440, light: unit(frame.daylight.light), phase: frame.daylight.phase } }),
    weather: w && {
      cloud: unit(w.cloud),
      rain: unit(w.rain),
      wet: unit(w.wet),
      sun: unit(w.sun),
      wind: unit(w.wind),
      direction: Number.isFinite(w.direction) ? ((w.direction % 360) + 360) % 360 : 0,
    },
  };
}

export const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// The waypoint sits beside the midpoint, on the ground plane, at bend times the trip length.
// A positive bend lies to the right of the direction of travel when seen from above.
export function routeWaypoint(a, b, bend = 0) {
  const dx = b[0] - a[0],
    dz = b[2] - a[2];
  return [(a[0] + b[0]) / 2 - dz * bend, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2 + dx * bend];
}

// A quadratic curve that starts at a, passes through the waypoint at one half and ends at b.
export function routePoint(a, b, progress, bend = 0) {
  const t = unit(progress),
    way = routeWaypoint(a, b, bend);
  const k = 2 * t * (1 - t);
  return a.map((v, i) => {
    const control = 2 * way[i] - (v + b[i]) / 2;
    return (1 - t) * (1 - t) * v + k * control + t * t * b[i];
  });
}

// Stable scatter for rain, puddles and visitors. The same inputs always give the same picture.
export function liveNoise(...keys) {
  let hash = 2166136261;
  for (const key of keys)
    for (const ch of String(key)) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  hash = Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d);
  hash = Math.imul(hash ^ (hash >>> 12), 0x297a2d39);
  return ((hash ^ (hash >>> 15)) >>> 0) / 4294967296;
}

export const smooth = (lo, hi, n) => {
  const t = unit((n - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};

// Where an agent is now. A trip between buildings leaves by one door and enters by the other.
export function agentPose(agent, locate) {
  if (agent.offstage) return { id: agent.id, offstage: true, moving: false };
  if (!agent.moving) {
    const here = locate(agent.place, agent.id);
    return { ...here, id: agent.id, moving: false };
  }
  const a = locate(agent.from, agent.id),
    b = locate(agent.to, agent.id);
  const t = agent.progress,
    id = agent.id;
  if (agent.awaitingEntry && !agent.at)
    return { ...a, id, moving: false, trail: [] };
  if (a.indoor && a.inside.id === b.inside?.id) {
    const route = a.indoor(a, b);
    const native = agent.physicalWalk && agent.at && route.observed?.(agent.at, 1, true);
    return { ...(native || route(t)), id, door: a.door, moving: true, seated: false, trail: [] };
  }
  const along = (u) => {
    if (a.inside && b.inside && a.inside.id === b.inside.id)
      return { at: routePoint(a.at, b.at, u, agent.bend), inside: u < 0.5 ? a.inside : b.inside, door: a.door };
    const lead = a.inside ? 0.14 : 0,
      tail = b.inside ? 0.14 : 0;
    const start = a.door || a.at,
      end = b.door || b.at;
    if (u < lead) return a.indoor ? { ...a.indoor(a)(u / lead), door: a.door } :
      { at: mix(a.at, start, u / lead), inside: a.inside, door: a.door };
    if (u > 1 - tail) return b.indoor ? { ...b.indoor(undefined, b)((u - 1 + tail) / tail), door: b.door } :
      { at: mix(end, b.at, (u - 1 + tail) / tail), inside: b.inside, door: b.door };
    return { at: routePoint(start, end, (u - lead) / (1 - lead - tail), agent.bend) };
  };
  const trail = [0.045, 0.09, 0.135].map((back) => along(Math.max(0, t - back))).filter((p) => !p.inside);
  return { ...along(t), id, moving: true, seated: false, trail: trail.map((p) => p.at) };
}

function level(n, words) {
  for (const [limit, word] of words) if (n >= limit) return word;
  return "";
}

export function liveCounts(frame) {
  const moving = frame.agents.filter((a) => a.moving).length;
  return { moving, staying: frame.agents.length - moving };
}

export function liveSummary(frame) {
  const { moving, staying } = liveCounts(frame);
  const count = (n, word) => n + " " + (n === 1 ? "agent" : "agents") + " " + word;
  const parts = ["Live preview", count(moving, "travelling"), count(staying, "in place")];
  if (frame.daylight?.phase) parts.push(frame.daylight.phase);
  const w = frame.weather;
  if (w) {
    const sky = [
      level(w.cloud, [[0.6, "overcast"], [0.2, "partly cloudy"], [0, w.sun >= 0.4 && frame.daylight?.phase !== "night" ? "sunny" : "clear"]]),
      level(w.rain, [[0.7, "heavy rain"], [0.35, "rain"], [0.05, "light rain"]]),
      w.rain < 0.05 && w.wet >= 0.3 ? "wet ground" : "",
      level(w.wind, [[0.6, "strong wind"], [0.25, "breeze"]]),
    ];
    parts.push(sky.filter(Boolean).join(", "));
  }
  return parts.join(". ") + ".";
}
