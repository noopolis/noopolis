import { at, clamp, fract, stream, vertex, type Random, type WeatherScene, type WeatherState, type WeatherStream } from "./city-weather-geometry.ts";

type Lobe = readonly [number, number, number, number, number, number];
// A skin vertex: position, accumulated normal, then coverage.
type SkinVertex = [number, number, number, number, number, number, number];
interface SkinFace { a: SkinVertex; b: SkinVertex; c: SkinVertex; direct: number }

export interface CloudBank {
  skin: Float32Array;
  size: number;
  yaw: number;
  x: number;
  z: number;
  y: number;
  threshold: number;
  phase: number;
  period: number;
  alpha: number;
  // Where the bank drifted to; set whenever it is visible.
  cx: number;
  cz: number;
}

// Surface nets give the whole bank one continuous, flat-shaded skin. The lower
// plane cuts through the joined rising columns at their condensation level.
function cloudSkin(random: Random, size: number, yaw: number, profile: number): Float32Array {
  const lobes: Lobe[] = [[0, .14, 0, 1.04, .27, .53]];
  const lobe = (x: number, z: number, wide: number, tall: number, deep: number): void => {
    lobes.push([x + (random() - .5) * .07, tall * (.65 + random() * .15), z, wide, tall, deep]);
  };
  lobe(-.97, .03, .26, .18 + random() * .10, .28);
  lobe(.94, -.1, .27, .18 + random() * .06, .31);
  lobe(-.74, -.08, .36, .32 + random() * .12, .37);
  lobe(.71, -.13, .36, .32 + random() * .13, .31);
  lobe(-.38, .18, .34, .46 + random() * .13, .32);
  lobe(.13, -.10, .38, .65 + random() * .14, .36);
  lobe(.48, .27, .32, .34 + random() * .11, .31);
  lobe(-.32, -.34, .28, .35 + random() * .13, .30);
  lobe(.02, .40, .26, .27 + random() * .09, .28);
  const field = (x: number, y: number, z: number): number => {
    let f = -12;
    for (const [cx, cy, cz, a, b, c] of lobes) {
      const d = 1 - ((x - cx) / a) ** 2 - ((y - cy) / b) ** 2 - ((z - cz) / c) ** 2;
      f = Math.max(f, d) + Math.max(0, .25 - Math.abs(f - d)) ** 2;
    }
    return Math.min(f, y * 5);
  };
  const nx = 15, ny = 9, nz = 10, row = nx + 1, plane = row * (ny + 1);
  const fields = new Float32Array(plane * (nz + 1));
  const cells = new Array<SkinVertex | undefined>(fields.length);
  const left = -1.42, bottom = -.13, back = -.9, dx = 2.84 / nx, dy = 1.60 / ny, dz = 1.80 / nz;
  const bit = [0, 1, row, row + 1, plane, plane + 1, plane + row, plane + row + 1];
  const axes = [1, 2, 4];
  const edges: [number, number, number][] = [[1, row, plane], [row, plane, 1], [plane, 1, row]];
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++)
    fields[i + j * row + k * plane] = field(left + i * dx, bottom + j * dy, back + k * dz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const cell = i + j * row + k * plane;
    let x = 0, y = 0, z = 0, n = 0;
    for (let b = 0; b < 8; b++) for (const axis of axes) {
      if (b & axis) continue;
      const q = b | axis, a = at(fields, cell + (bit[b] ?? 0)), v = at(fields, cell + (bit[q] ?? 0));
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
  const faces: SkinFace[] = [], mesh: number[] = [];
  const shade = (x: number, y: number, z: number, h: number): number => {
    const length = Math.hypot(x,y,z) || 1;
    return clamp(.24 + .33 * y / length + .27 * Math.max(0, (-.50 * x + .73 * y - .46 * z) / length) + .19 * h);
  };
  function triangle(a: SkinVertex, b: SkinVertex, c: SkinVertex): void {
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
    const a = cells[cell];
    if (!a) continue;
    for (const [along, u, v] of edges) {
      if ((!i && along !== 1) || (!j && along !== row) || (!k && along !== plane)) continue;
      const positive = at(fields, cell) > 0;
      if (positive === (at(fields, cell + along) > 0)) continue;
      const b = cells[cell - u], c = cells[cell - u - v], d = cells[cell - v];
      if (!b || !c || !d) continue;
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

export interface CloudBanks {
  banks: CloudBank[];
  draw(t: number, w: WeatherState, daylight: number, windX: number, windZ: number): WeatherStream | undefined;
}

export function cloudBanks(scene: WeatherScene, random: Random): CloudBanks {
  const { width, depth, span, bounds, ceiling } = scene;
  // Per bank: map position, size, yaw, profile height and the cloud cover that raises it.
  const sites: readonly (readonly [number, number, number, number, number, number])[] = [
    [.30, .34, .18, .46, .54, .11], [.77, .58, .15, .79, .39, .37], [.45, .83, .11, -.05, .31, .69],
  ];
  const banks = sites.map(([x, z, wide, turn, profile, threshold]): CloudBank => {
    const size = span * (wide + .022 * random());
    const yaw = turn + (random() - .5) * .6;
    const bank: CloudBank = {
      skin: cloudSkin(random, size, yaw, profile), size, yaw,
      x: bounds[0] + (x + (random() - .5) * .07) * width,
      z: bounds[2] + (z + (random() - .5) * .07) * depth,
      y: ceiling + span * (.014 + .032 * random()), threshold,
      phase: .13 + random() * .74, period: 30 + 24 * random(), alpha: 0, cx: 0, cz: 0,
    };
    bank.cx = bank.x;
    bank.cz = bank.z;
    return bank;
  });
  const out = stream(banks.reduce((sum, bank) => sum + bank.skin.length / 5, 0));
  out.closed = true;
  function draw(t: number, w: WeatherState, daylight: number, windX: number, windZ: number): WeatherStream | undefined {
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
        const shade = at(f, i + 3), r = clamp(lowR + (highR - lowR) * shade);
        const g = clamp(lowG + (highG - lowG) * shade), b = clamp(lowB + (highB - lowB) * shade);
        vertex(out, bank.cx + at(f, i) * scale, bank.y + at(f, i + 1) * scale, bank.cz + at(f, i + 2) * scale,
          r, g, b, bank.alpha * at(f, i + 4));
      }
    }
    out.revision++;
    return out.count ? out : undefined;
  }
  return { banks, draw };
}
