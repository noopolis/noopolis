// @ts-nocheck
import { clamp, fract, stream, vertex } from "./city-weather-geometry.ts";

// Surface nets give the whole bank one continuous, flat-shaded skin. The lower
// plane cuts through the joined rising columns at their condensation level.
function cloudSkin(random, size, yaw, profile) {
  const lobes = [[0, .14, 0, 1.04, .27, .53]];
  const lobe = (x, z, wide, tall, deep) => lobes.push([
    x + (random() - .5) * .07, tall * (.65 + random() * .15), z, wide, tall, deep,
  ]);
  lobe(-.97, .03, .26, .18 + random() * .10, .28);
  lobe(.94, -.1, .27, .18 + random() * .06, .31);
  lobe(-.74, -.08, .36, .32 + random() * .12, .37);
  lobe(.71, -.13, .36, .32 + random() * .13, .31);
  lobe(-.38, .18, .34, .46 + random() * .13, .32);
  lobe(.13, -.10, .38, .65 + random() * .14, .36);
  lobe(.48, .27, .32, .34 + random() * .11, .31);
  lobe(-.32, -.34, .28, .35 + random() * .13, .30);
  lobe(.02, .40, .26, .27 + random() * .09, .28);
  const field = (x, y, z) => {
    let f = -12;
    for (const [cx, cy, cz, a, b, c] of lobes) {
      const d = 1 - ((x - cx) / a) ** 2 - ((y - cy) / b) ** 2 - ((z - cz) / c) ** 2;
      f = Math.max(f, d) + Math.max(0, .25 - Math.abs(f - d)) ** 2;
    }
    return Math.min(f, y * 5);
  };
  const nx = 15, ny = 9, nz = 10, row = nx + 1, plane = row * (ny + 1);
  const fields = new Float32Array(plane * (nz + 1));
  const cells = new Array(fields.length);
  const left = -1.42, bottom = -.13, back = -.9, dx = 2.84 / nx, dy = 1.60 / ny, dz = 1.80 / nz;
  const bit = [0, 1, row, row + 1, plane, plane + 1, plane + row, plane + row + 1];
  const axes = [1, 2, 4], edges = [[1, row, plane], [row, plane, 1], [plane, 1, row]];
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++)
    fields[i + j * row + k * plane] = field(left + i * dx, bottom + j * dy, back + k * dz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const cell = i + j * row + k * plane;
    let x = 0, y = 0, z = 0, n = 0;
    for (let b = 0; b < 8; b++) for (const axis of axes) {
      if (b & axis) continue;
      const q = b | axis, a = fields[cell + bit[b]], v = fields[cell + bit[q]];
      if ((a > 0) === (v > 0)) continue;
      const t = a / (a - v);
      x += (b & 1) + (axis === 1 ? t : 0);
      y += ((b >> 1) & 1) + (axis === 2 ? t : 0);
      z += ((b >> 2) & 1) + (axis === 4 ? t : 0);
      n++;
    }
    if (n) {
      const along = left + (i + x / n) * dx, across = back + (k + z / n) * dz;
      const u = along * size * 1.13, v = across * size * .77;
      const h = bottom + (j + y / n) * dy;
      const edge = clamp((1.27 - Math.abs(along)) / .42) * clamp((.78 - Math.abs(across)) / .3);
      cells[cell] = [u * cos - v * sin, (h < .025 ? 0 : h) * size * profile, u * sin + v * cos,
        0, 0, 0, .30 + .57 * edge + .08 * clamp(h)];
    }
  }
  const faces = [], mesh = [];
  const shade = (x,y,z,h) => {
    const length = Math.hypot(x,y,z) || 1;
    return clamp(.24 + .33 * y / length + .27 * Math.max(0, (-.50 * x + .73 * y - .46 * z) / length) + .19 * h);
  };
  function triangle(a, b, c) {
    const ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2];
    const bx = c[0] - a[0], by = c[1] - a[1], bz = c[2] - a[2];
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx;
    const length = Math.hypot(x, y, z);
    if (length < 1e-6) return;
    for (const p of [a,b,c]) { p[3] += x; p[4] += y; p[5] += z; }
    faces.push({ a, b, c, direct: shade(x,y,z,(a[1]+b[1]+c[1])/(3*size*profile)) });
  }
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const cell = i + j * row + k * plane;
    if (!cells[cell]) continue;
    for (const [along, u, v] of edges) {
      if ((!i && along !== 1) || (!j && along !== row) || (!k && along !== plane)) continue;
      const positive = fields[cell] > 0;
      if (positive === (fields[cell + along] > 0)) continue;
      const a = cells[cell], b = cells[cell - u], c = cells[cell - u - v], d = cells[cell - v];
      if (positive) { triangle(a, b, c); triangle(a, c, d); }
      else { triangle(a, c, b); triangle(a, d, c); }
    }
  }
  for (const f of faces) for (const p of [f.a, f.b, f.c]) {
    const tone = shade(p[3],p[4],p[5],p[1]/(size*profile));
    mesh.push(p[0],p[1],p[2], .88 * tone + .12 * f.direct, p[6]);
  }
  return new Float32Array(mesh);
}

export function cloudBanks(scene, random) {
  const { width, depth, span, bounds, ceiling } = scene;
  const sites = [[.30, .34], [.77, .58], [.45, .83]];
  const banks = sites.map(([x, z], index) => {
    const size = span * ([.18, .15, .11][index] + .022 * random());
    const yaw = [.46, .79, -.05][index] + (random() - .5) * .6;
    return {
      skin: cloudSkin(random, size, yaw, [.54, .39, .31][index]), size, yaw,
      x: bounds[0] + (x + (random() - .5) * .07) * width,
      z: bounds[2] + (z + (random() - .5) * .07) * depth,
      y: ceiling + span * (.014 + .032 * random()), threshold: [.11, .37, .69][index],
      phase: .13 + random() * .74, period: 30 + 24 * random(), alpha: 0,
    };
  });
  const out = stream(banks.reduce((sum, bank) => sum + bank.skin.length / 5, 0));
  out.closed = true;
  function draw(t, w, daylight, windX, windZ) {
    out.count = 0;
    const night = 1 - daylight, dusk = daylight * night * 4, storm = w.rain * .72 + w.cloud * .28;
    const lowR = .54 - .14 * storm - .26 * night, lowG = .62 - .12 * storm - .26 * night, lowB = .71 - .11 * storm - .24 * night;
    const highR = 1 - .12 * storm - .38 * night + .02 * dusk, highG = .99 - .12 * storm - .27 * night;
    const highB = .99 - .045 * w.sun - .10 * storm - .15 * night;
    for (const bank of banks) {
      const life = fract(t / bank.period + bank.phase);
      const cover = clamp((w.cloud - bank.threshold) / .15);
      bank.alpha = cover * clamp(life * 12) * clamp((1 - life) * 12);
      if (bank.alpha < .012) continue;
      const shift = (life - .5) * span * (.035 + .27 * w.wind);
      bank.cx = bank.x + windX * shift; bank.cz = bank.z + windZ * shift;
      const scale = .80 + .20 * cover, f = bank.skin;
      for (let i = 0; i < f.length; i += 5) {
        const shade = f[i+3], r = clamp(lowR + (highR - lowR) * shade);
        const g = clamp(lowG + (highG - lowG) * shade), b = clamp(lowB + (highB - lowB) * shade);
        vertex(out, bank.cx + f[i] * scale, bank.y + f[i+1] * scale, bank.cz + f[i+2] * scale,
          r, g, b, bank.alpha * f[i+4]);
      }
    }
    out.revision++;
    return out.count ? out : undefined;
  }
  return { banks, draw };
}
