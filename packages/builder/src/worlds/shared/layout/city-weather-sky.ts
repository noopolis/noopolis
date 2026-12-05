import { clamp, type Random, type WeatherScene } from "./city-weather-geometry.ts";
import { landMask, skyShadow, type LandMask } from "./city-weather-shadow.ts";

// The weather as the sky reads it, eased so a tick's step in the simulation never pops a cloud.
export interface SkyWeather { cover: number; rain: number; wind: number; windX: number; windZ: number; light: number; wet: number; sun: number }

// Nine floats per puff, the first `count` active: x, y, z, radius, alpha, tone (0 a shaded base, 1 a sunlit crown),
// cut (where the puff's flat underside starts, -1 to 1 up its disc; below -1 none), aspect (height over width) and
// a seed in [0, 1) that shapes its billows.
export const puffFloats = 9;

// The clouds of one frame in world space, drawn as soft puffs, and the shadows they cast on the ground.
export interface SkyFrame {
  puffs: Float32Array;
  count: number;
  revision: number;
  // Sunlit and shaded cloud colours, straight RGB.
  top: Float32Array;
  base: Float32Array;
  // Clouds thin out while the view, in world units across, narrows from fadeFar to fadeNear: the camera drops under them.
  fadeNear: number;
  fadeFar: number;
  // Shadow cover, size x size bytes over [x, z, width, depth] on the ground, cast along slope (x, z per unit of height).
  shadow: Uint8Array;
  shadowSize: number;
  shadowFrame: Float32Array;
  shadowSlope: Float32Array;
  shadowStrength: number;
  ground: number;
  // Air between the camera and the ground: haze colour and its most (r, g, b, max), its density per world unit of
  // distance, and how dark wet ground and walls turn.
  haze: Float32Array;
  hazeDensity: number;
  wet: number;
}

// Where the sun stands for every cloud shadow and crown: high, a little to the east and south.
export const sunDirection = [.5, .78, .38] as const;

interface Cloud {
  threshold: number;
  radius: number;
  period: number;
  phase: number;
  // Puffs in cloud units: x, y, z, radius, tone, cut, aspect, alpha, seed.
  shape: Float32Array;
  cycle: number;
  anchorX: number;
  anchorZ: number;
}

const shapeFloats = 9;
const hash = (a: number, b: number, c: number): number => {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const smooth = (lo: number, hi: number, v: number): number => {
  const x = clamp((v - lo) / (hi - lo));
  return x * x * (3 - 2 * x);
};

// A cumulus: a flat-based row of puffs, a middle and a crown. Tones and cuts give it a dark flat base.
function cumulus(random: Random): Float32Array {
  const out: number[] = [];
  const puff = (x: number, y: number, z: number, r: number, tone: number, cut: number, aspect = 1): void => {
    out.push(x, y, z, r, tone, cut, aspect, .78 + .2 * random(), random());
  };
  const row = 4 + Math.floor(random() * 3);
  for (let i = 0; i < row; i++) {
    const along = row === 1 ? 0 : -.78 + 1.56 * i / (row - 1);
    puff(along + (random() - .5) * .16, .22, (random() - .5) * .6, .34 + .14 * random(), .18, -.25, .92);
  }
  const middle = 2 + Math.floor(random() * 3);
  for (let i = 0; i < middle; i++)
    puff((random() - .5) * 1.0, .5 + .14 * random(), (random() - .5) * .45, .32 + .12 * random(), .56, -2);
  const crown = 1 + Math.floor(random() * 2);
  for (let i = 0; i < crown; i++) puff((random() - .5) * .55, .8 + .14 * random(), (random() - .5) * .3, .24 + .1 * random(), .9, -2);
  return new Float32Array(out);
}

// How much of the clouds a view shows that is `across` world units wide: none once the camera is under them.
export function skyFade(sky: SkyFrame, across: number): number {
  return smooth(sky.fadeNear, sky.fadeFar, across);
}

export interface Sky {
  frame: SkyFrame;
  // Rewrites the frame for render time t (in ticks); a jump back or far ahead places every cloud afresh.
  update(t: number, weather: SkyWeather): SkyFrame;
}

// Cumulus sit about a kilometre up and span a few hundred metres; over a world too small for that, they keep to a
// height and size the world can frame. `unit` is metres per world unit.
export function createSky(scene: WeatherScene, random: Random, unit: number): Sky {
  const { bounds, span, width, depth, ceiling } = scene;
  const ground = scene.groundAt((bounds[0] + bounds[1]) / 2, (bounds[2] + bounds[3]) / 2);
  const altitude = Math.max(ceiling + span * .03, Math.min(700 / unit, span * .15));
  const meanRadius = Math.max(span * .045, Math.min(260 / unit, span * .085));
  const margin = .22 * span;
  const domain = [bounds[0] - margin, bounds[2] - margin, width + 2 * margin, depth + 2 * margin] as const;
  const clouds: Cloud[] = [];
  const total = Math.round(clamp(domain[2] * domain[3] / (Math.PI * meanRadius * meanRadius) * .8, 8, 48));
  for (let i = 0; i < total; i++) clouds.push({
    threshold: (i + random()) / total, radius: meanRadius * (.7 + .6 * random()), period: 34 + 40 * random(), phase: random(),
    shape: cumulus(random), cycle: NaN, anchorX: 0, anchorZ: 0,
  });
  const deckSide = 7, deck = deckSide * deckSide;
  const capacity = clouds.reduce((sum, cloud) => sum + cloud.shape.length / shapeFloats, 0) + deck;
  const mask: LandMask = landMask(scene, domain);
  const frame: SkyFrame = {
    puffs: new Float32Array(capacity * puffFloats), count: 0, revision: 0, top: new Float32Array(3), base: new Float32Array(3),
    fadeNear: Math.max(altitude * .6, meanRadius * 3), fadeFar: 0, shadow: new Uint8Array(96 * 96), shadowSize: 96,
    shadowFrame: new Float32Array([bounds[0], bounds[2], width, depth]),
    shadowSlope: new Float32Array([sunDirection[0] / sunDirection[1], sunDirection[2] / sunDirection[1]]), shadowStrength: 0, ground,
    haze: new Float32Array(4), hazeDensity: 0, wet: 0,
  };
  frame.fadeFar = frame.fadeNear * 2.2;
  const shadows = skyShadow(frame);
  const seed = Math.floor(random() * 1e9);
  // The field's drift since the last placement: clouds move with it between ticks.
  let driftX = 0, driftZ = 0, last = NaN, n = 0;
  const p = frame.puffs;
  function put(x: number, y: number, z: number, r: number, alpha: number, tone: number, cut: number, aspect: number, billow: number): void {
    const k = n++ * puffFloats;
    p[k] = x; p[k + 1] = y; p[k + 2] = z; p[k + 3] = r; p[k + 4] = alpha; p[k + 5] = tone; p[k + 6] = cut; p[k + 7] = aspect;
    p[k + 8] = billow;
  }
  // Visibility runs from tens of kilometres on a clear day to a kilometre or two in heavy rain or mist after it.
  function air(w: SkyWeather, storm: number): void {
    const mist = clamp(w.wet * 1.25 - .25) * (1 - w.wind) * (1 - .7 * w.sun);
    const metres = Math.max(1200, 40000 * (1 - .5 * w.cover) * (1 - .88 * w.rain) * (1 - .8 * mist));
    frame.hazeDensity = 3 * unit / metres;
    const day = w.light, h = frame.haze;
    h[0] = .06 + day * (.62 - .16 * storm); h[1] = .08 + day * (.64 - .15 * storm); h[2] = .13 + day * (.66 - .13 * storm);
    // At night the haze is dark and veils less, so lit windows still carry through it.
    h[3] = Math.min(.66, .12 + .3 * w.rain + .3 * mist) * (.6 + .4 * w.light);
    frame.wet = .22 * clamp(w.wet);
  }

  function place(cloud: Cloud, i: number, cycle: number, age: number, vx: number, vz: number): void {
    const u = hash(seed, i, cycle), v = hash(seed + 7, i, cycle);
    cloud.cycle = cycle;
    cloud.anchorX = domain[0] + u * domain[2] - vx * cloud.period * .5 + vx * age - driftX;
    cloud.anchorZ = domain[1] + v * domain[3] - vz * cloud.period * .5 + vz * age - driftZ;
  }

  function update(t: number, w: SkyWeather): SkyFrame {
    const speed = span * (.004 + .016 * w.wind), vx = w.windX * speed, vz = w.windZ * speed;
    const step = t - last, seek = !(step >= 0 && step <= 3);
    if (seek) { driftX = 0; driftZ = 0; } else { driftX += vx * step; driftZ += vz * step; }
    last = t;
    const storm = clamp(w.rain * .72 + w.cover * .28), night = 1 - w.light, dusk = 4 * w.light * night;
    frame.top[0] = clamp(1 - .16 * storm - .7 * night + .05 * dusk); frame.top[1] = clamp(.99 - .16 * storm - .64 * night - .02 * dusk);
    frame.top[2] = clamp(.98 - .12 * storm - .55 * night - .06 * dusk);
    frame.base[0] = clamp(.58 - .3 * storm - .44 * night + .04 * dusk); frame.base[1] = clamp(.63 - .3 * storm - .47 * night);
    frame.base[2] = clamp(.72 - .28 * storm - .5 * night);
    // At night the city's lights catch the cloud bases.
    frame.base[0] += .07 * night * w.cover; frame.base[1] += .035 * night * w.cover;
    air(w, storm);
    n = 0;
    // An overcast deck: wide flat sheets, lower and greyer than the cumulus, that wrap around the field as it drifts.
    const sheet = smooth(.52, .95, w.cover) * (.16 + .14 * w.rain);
    if (sheet > .01) {
      const cellX = domain[2] / deckSide, cellZ = domain[3] / deckSide;
      for (let j = 0; j < deck; j++) {
        const jx = hash(seed + 3, j, 0), jz = hash(seed + 5, j, 0);
        let x = (j % deckSide + .2 + .6 * jx) * cellX + driftX, z = (Math.floor(j / deckSide) + .2 + .6 * jz) * cellZ + driftZ;
        x = domain[0] + x - Math.floor(x / domain[2]) * domain[2];
        z = domain[1] + z - Math.floor(z / domain[3]) * domain[3];
        const alpha = sheet * mask.at(x, z) * (.75 + .25 * hash(seed + 9, j, 0));
        if (alpha > .01) put(x, ground + altitude * (.72 + .08 * jx), z, Math.max(cellX, cellZ) * .95, alpha, .72, -2, .42, jx);
      }
    }
    // Sharp cloud shadows need a sun between the clouds; an overcast or rainy sky lights the ground evenly.
    shadows.begin(w.light * (1 - smooth(.75, .95, w.cover)) * (1 - smooth(.05, .4, w.rain)));
    // Heavy cover thins each cumulus, so an overcast or rainy map still reads through its clouds.
    const scale = (.55 + .5 * w.cover) * (1 + .12 * w.rain), flat = 1 - .25 * w.rain, thin = 1 - .45 * smooth(.55, 1, w.cover);
    for (let i = 0; i < clouds.length; i++) {
      const cloud = clouds[i];
      if (!cloud) continue;
      const shown = smooth(cloud.threshold - .16, cloud.threshold + .16, Math.min(w.cover, .8) * 1.12 + .03);
      const clock = t / cloud.period + cloud.phase, cycle = Math.floor(clock), life = clock - cycle;
      if (seek || cycle !== cloud.cycle) place(cloud, i, cycle, life * cloud.period, vx, vz);
      if (shown < .01) continue;
      const x = cloud.anchorX + driftX, z = cloud.anchorZ + driftZ;
      const alpha = thin * shown * smooth(0, .3, life) * smooth(1, .7, life) * mask.at(x, z);
      if (alpha < .01) continue;
      const r = cloud.radius * scale * (.8 + .2 * smooth(0, .5, life)), base = ground + altitude * (1 - .12 * w.rain);
      const f = cloud.shape;
      for (let k = 0; k < f.length; k += shapeFloats) {
        const px = x + (f[k] ?? 0) * r * 1.5, py = base + (f[k + 1] ?? 0) * r * flat, pz = z + (f[k + 2] ?? 0) * r;
        const pr = (f[k + 3] ?? 0) * r * 1.3, pa = alpha * (f[k + 7] ?? 1);
        put(px, py, pz, pr, pa, f[k + 4] ?? .5, f[k + 5] ?? -2, (f[k + 6] ?? 1) * flat, f[k + 8] ?? 0);
        shadows.splat(px, py, pz, pr, pa);
      }
    }
    frame.count = n;
    frame.shadowStrength = shadows.end();
    frame.revision++;
    return frame;
  }
  return { frame, update };
}
