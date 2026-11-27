import { liveNoise } from "./live-frame.js";

// Outdoor weather for one picture. A view is { w, h, project, ground, bounds, masks, outdoor }.
// Wind direction is the compass bearing the air moves toward: 0 is north (-Z), 90 is east (+X).
const frac = (n) => n - Math.floor(n);

function groundBasis(view) {
  const g = view.ground || 0;
  const o = view.project([0, g, 0]),
    px = view.project([1, g, 0]),
    pz = view.project([0, g, 1]);
  const ex = { x: px.x - o.x, y: px.y - o.y },
    ez = { x: pz.x - o.x, y: pz.y - o.y };
  const det = ex.x * ez.y - ex.y * ez.x;
  return { o, ex, ez, det, scale: Math.sqrt(Math.abs(det)) };
}

// Ground cells that cover the viewport. Their size follows the zoom in whole octaves,
// so puddles and cloud shadows stay attached to the street while the camera moves.
// Drift is measured in cells, so a shadow crosses the view at the same pace at any zoom.
function groundCells(view, basis, pixels, limit, glide) {
  const { o, ex, ez, det, scale } = basis;
  if (scale < 1e-4) return [];
  const cell = 2 ** Math.round(Math.log2(pixels / scale)),
    drift = glide ? [glide[0] * cell, glide[1] * cell] : [0, 0];
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity;
  for (const [sx, sy] of [[0, 0], [view.w, 0], [0, view.h], [view.w, view.h]]) {
    const x = ((sx - o.x) * ez.y - (sy - o.y) * ez.x) / det - drift[0],
      z = (ex.x * (sy - o.y) - ex.y * (sx - o.x)) / det - drift[1];
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  const cells = [],
    [left, right, back, front] = (!glide && view.bounds) || [-Infinity, Infinity, -Infinity, Infinity];
  const [i0, i1, j0, j1] = [x0, x1, z0, z1].map((v, k) => (k % 2 ? Math.ceil(v / cell) : Math.floor(v / cell) - 1));
  if ((i1 - i0 + 1) * (j1 - j0 + 1) > limit) return [];
  for (let i = i0; i <= i1; i++)
    for (let j = j0; j <= j1; j++) {
      const a = liveNoise(cell, i, j, "a"),
        b = liveNoise(cell, i, j, "b");
      const x = (i + 0.2 + 0.6 * a) * cell + drift[0],
        z = (j + 0.2 + 0.6 * b) * cell + drift[1];
      // Puddles belong to the ground of the scene. Drifting clouds may pass beyond its edge.
      if (x < left || x > right || z < back || z > front) continue;
      cells.push({ x, z, cell, a, b, pick: liveNoise(cell, i, j, "pick") });
    }
  return cells;
}

// Everything the painter needs, as plain numbers. The picture is a function of these alone.
export function weatherPlan(weather, view, tick = 0) {
  const { cloud, rain, wet, sun, wind, direction } = weather;
  const basis = groundBasis(view),
    turn = (direction * Math.PI) / 180;
  const heading = [Math.sin(turn), -Math.cos(turn)];
  const sx = heading[0] * basis.ex.x + heading[1] * basis.ez.x,
    sy = heading[0] * basis.ex.y + heading[1] * basis.ez.y;
  const size = Math.hypot(sx, sy) || 1;
  const lean = { x: sx / size, y: sy / size };
  const length = 9 + 15 * rain;
  const streak = { dx: lean.x * wind * length * 0.95, dy: length * (1 + 0.25 * lean.y * wind) };
  const count = rain < 0.02 ? 0 : Math.min(460, Math.round((rain * view.w * view.h) / 3400));
  const slope = streak.dx / streak.dy,
    reach = view.w + Math.abs(slope) * view.h;
  const streaks = [];
  for (let i = 0; i < count; i++) {
    const fall = frac(liveNoise("fall", i) + tick * (0.31 + 0.2 * liveNoise("speed", i)));
    const y = -length + fall * (view.h + 2 * length);
    streaks.push({ x: liveNoise("rain", i) * reach - (slope > 0 ? slope * view.h : 0) + slope * y, y });
  }
  const glide = tick * wind * 0.22;
  const leaves = (wind < 0.3 ? [] : groundCells(view, basis, 95, 800))
    .filter(c => c.pick < (wind - 0.25) * (1 - rain * 0.7) * 0.65)
    .map(c => {
      const phase = frac(c.b + tick * (0.12 + 0.18 * wind)), drift = (phase - 0.5) * c.cell;
      return { x: c.x + heading[0] * drift, z: c.z + heading[1] * drift, lift: Math.sin(Math.PI * phase), turn: c.a };
    });
  const clouds = (cloud < 0.04 ? [] : groundCells(view, basis, 300, 320, [heading[0] * glide, heading[1] * glide]))
    .filter((c) => c.pick < 0.12 + cloud * 0.8)
    .map((c) => ({ x: c.x, z: c.z, radius: c.cell * (0.36 + 0.3 * c.a) * (0.6 + 0.4 * cloud) }));
  const puddles = (wet < 0.04 ? [] : groundCells(view, basis, 52, 1500))
    .filter((c) => c.pick < wet * 0.72 && (!view.visibleGround || view.visibleGround(c.x, c.z)))
    .map((c) => ({ x: c.x, z: c.z, radius: c.cell * (0.06 + 0.12 * c.a) * (0.45 + 0.55 * wet),
      ripple: rain > 0.05 ? frac(c.b + tick * 0.45) : 0 }));
  const light = Math.min(sun, view.daylight?.light ?? 1) * (1 - 0.78 * cloud);
  return {
    basis, lean, streak, streaks, clouds, puddles, leaves, light,
    veil: Math.min(0.42, 0.3 * cloud + 0.1 * rain),
    sheen: 0.2 * wet,
    cloudAlpha: 0.1 + 0.2 * cloud,
  };
}

function hull(points) {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list) => {
    const out = [];
    for (const p of list) {
      while (out.length > 1 && cross(out.at(-2), out.at(-1), p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return sorted.length < 3 ? sorted : [...half(sorted), ...half(sorted.reverse())];
}
export const screenHull = hull;

function onGround(ctx, basis, at, draw) {
  ctx.save();
  ctx.transform(basis.ex.x, basis.ex.y, basis.ez.x, basis.ez.y, at.x, at.y);
  draw();
  ctx.restore();
}
function disc(ctx, radius, fill) {
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

export function paintWeather(ctx, view, weather, tick) {
  const outdoor = view.outdoor ?? 1;
  if (outdoor <= 0.01) return null;
  const plan = weatherPlan(weather, view, tick),
    { w, h } = view,
    g = view.ground || 0;
  ctx.save();
  ctx.globalAlpha = outdoor;
  if (plan.sheen > 0.005) {
    ctx.fillStyle = "rgba(38,62,84," + plan.sheen.toFixed(3) + ")";
    ctx.fillRect(0, 0, w, h);
  }
  for (const p of plan.puddles) {
    onGround(ctx, plan.basis, view.project([p.x, g, p.z]), () => {
      ctx.scale(1, .68);
      disc(ctx, p.radius, "rgba(128,170,196,.32)");
      ctx.translate(-p.radius * 0.18, -p.radius * 0.18);
      disc(ctx, p.radius * 0.52, "rgba(226,240,246,.2)");
    });
    if (p.ripple) {
      onGround(ctx, plan.basis, view.project([p.x, g, p.z]), () => {
        ctx.scale(1, .68);
        ctx.beginPath();
        ctx.arc(0, 0, p.radius * (0.25 + 0.75 * p.ripple), 0, Math.PI * 2);
        ctx.lineWidth = p.radius * 0.07;
        ctx.strokeStyle = "rgba(238,247,250," + (0.55 * (1 - p.ripple)).toFixed(3) + ")";
        ctx.stroke();
      });
    }
  }
  for (const c of plan.clouds)
    onGround(ctx, plan.basis, view.project([c.x, g, c.z]), () => {
      const shade = ctx.createRadialGradient(0, 0, c.radius * 0.2, 0, 0, c.radius);
      shade.addColorStop(0, "rgba(20,30,40," + (plan.cloudAlpha * 1.25).toFixed(3) + ")");
      shade.addColorStop(1, "rgba(20,30,40,0)");
      disc(ctx, c.radius, shade);
    });
  if (plan.veil > 0.005) {
    ctx.fillStyle = "rgba(60,70,84," + plan.veil.toFixed(3) + ")";
    ctx.fillRect(0, 0, w, h);
  }
  // Rain clouds take on the cooler light of the same sky.
  const cloudTone = Math.round((225 - 57 * weather.rain) * (.5 + .5 * (view.daylight?.light ?? 1)));
  const cloudColor = [cloudTone, cloudTone + 6, cloudTone + 12].join(",");
  for (const c of plan.clouds) {
    const lift = c.radius * 0.9,
      at = view.project([c.x, g + lift, c.z]),
      r = c.radius * plan.basis.scale * 0.5;
    for (const [dx, dy, k] of [[-0.62, 0.1, 0.62], [0, -0.16, 0.86], [0.64, 0.12, 0.58]]) {
      const puff = ctx.createRadialGradient(at.x + dx * r, at.y + dy * r, r * k * 0.25, at.x + dx * r, at.y + dy * r, r * k);
      puff.addColorStop(0, "rgba(" + cloudColor + "," + (plan.cloudAlpha * 1.1).toFixed(3) + ")");
      puff.addColorStop(1, "rgba(" + cloudColor + ",0)");
      ctx.fillStyle = puff;
      ctx.fillRect(at.x + (dx - k) * r, at.y + (dy - k) * r, 2 * k * r, 2 * k * r);
    }
  }
  if (plan.light > 0.02) {
    const reach = Math.max(w, h) * 0.95;
    const arc = view.daylight ? Math.max(0, Math.min(1, (view.daylight.minute - 300) / 840)) : 0;
    const x = w * (.08 + .84 * arc), y = -h * (.06 + .2 * Math.sin(arc * Math.PI));
    const glow = ctx.createRadialGradient(x, y, reach * 0.04, x, y, reach);
    glow.addColorStop(0, "rgba(255,236,178," + (0.30 * plan.light).toFixed(3) + ")");
    glow.addColorStop(0.3, "rgba(255,214,140," + (0.13 * plan.light).toFixed(3) + ")");
    glow.addColorStop(1, "rgba(255,206,130,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(255,240,196," + (0.016 * plan.light).toFixed(3) + ")";
    for (let i = 0; i < 3; i++) {
      const a = 0.5 + i * 0.36 + arc * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * reach * 1.4, y + Math.sin(a) * reach * 1.4);
      ctx.lineTo(x + Math.cos(a + 0.12) * reach * 1.4, y + Math.sin(a + 0.12) * reach * 1.4);
      ctx.fill();
    }
  }
  for (const leaf of plan.leaves) {
    const at = view.project([leaf.x, g + 0.25 + leaf.lift * 0.8, leaf.z]);
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.rotate(Math.atan2(plan.lean.y, plan.lean.x) + (leaf.turn - 0.5) * leaf.lift);
    ctx.beginPath();
    ctx.moveTo(-3, 0);
    ctx.quadraticCurveTo(0, -2.7 * leaf.lift, 3.5, 0);
    ctx.quadraticCurveTo(0, 2, -3, 0);
    ctx.fillStyle = leaf.turn < 0.5 ? "rgba(209,181,118,.8)" : "rgba(170,190,137,.8)";
    ctx.fill();
    ctx.restore();
  }
  if (plan.streaks.length) {
    ctx.beginPath();
    for (const s of plan.streaks) {
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x + plan.streak.dx, s.y + plan.streak.dy);
    }
    ctx.lineWidth = 1.15;
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(208,228,240,.58)";
    ctx.stroke();
  }
  ctx.restore();
  // An opened interior keeps the weather outside its walls.
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  for (const mask of view.masks || []) {
    const edge = hull(mask.points.map(view.project));
    if (edge.length < 3 || mask.alpha <= 0) continue;
    ctx.beginPath();
    edge.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = "rgba(0,0,0," + Math.min(1, mask.alpha).toFixed(3) + ")";
    ctx.fill();
  }
  ctx.restore();
  return plan;
}
