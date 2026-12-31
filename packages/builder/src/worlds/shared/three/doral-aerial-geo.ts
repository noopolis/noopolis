// Pure geometry & directional shading builders for DoralAerialLayer (palms, broadleaf trees).
import {
  BufferGeometry, CanvasTexture, Color, Float32BufferAttribute,
  SRGBColorSpace, Vector3,
} from "three";
import { flatRing, gem, joined, post } from "./doral-shapes.ts";

export type AerialLod = "near" | "mid" | "far";

// Ground rectangle of the air picture, solved from 14 house roofs (scripts/doral_photo_fit.py holds the same numbers).
export const AX0 = -263.3, AX1 = -54.2, AZ0 = -36.6, AZ1 = 128.5;
export const TAU = Math.PI * 2;
/** The level of the land in the street engine (city-map-levels.ts), which this folder may not read. */
export const GROUND_Y = 0.30;
export const parkingSlotHash = (a: number, b: number): number => {
  const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return n - Math.floor(n);
};
const SUN_DIR = new Vector3(0.68, 0.66, 0.32).normalize();

/** Directional sun + soft sky-bounce vertex shading calibrated around 1.0 so instance colors never turn black. */
export function shadeGeoColors(g: BufferGeometry, baseHex: number, aoMin = 0.78, yLo = 0, yHi = 1): void {
  g.computeVertexNormals();
  const pos = g.getAttribute("position");
  const nrm = g.getAttribute("normal");
  const col = new Float32Array(pos.count * 3);
  const c = new Color(baseHex);
  const n = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    n.set(nrm.getX(i), nrm.getY(i), nrm.getZ(i)).normalize();
    const ndl = Math.max(0, n.dot(SUN_DIR));
    const up = 0.5 + 0.5 * n.y;
    const hT = Math.max(0, Math.min(1, (pos.getY(i) - yLo) / Math.max(0.01, yHi - yLo)));
    const shade = (0.62 + 0.42 * ndl + 0.22 * up) * (aoMin + (1 - aoMin) * hT);
    col[i * 3] = Math.min(1.25, c.r * shade);
    col[i * 3 + 1] = Math.min(1.25, c.g * shade);
    col[i * 3 + 2] = Math.min(1.25, c.b * shade);
  }
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
}

/** One frond: a tapered blade of two halves that fold up from the rib, bending down along its length. */
function makeFrond(x0: number, y0: number, turn: number, lift: number, len: number, width: number, bends: number, hex: number): BufferGeometry {
  const pos: number[] = [], sa = Math.sin(turn), ca = Math.cos(turn);
  const rows: [number, number, number][][] = [];
  let out = 0, y = y0, pitch = lift;
  for (let i = 0; i <= bends; i++) {
    const t = i / bends, w = width * Math.sin(Math.PI * (0.16 + 0.80 * t)) * 0.5, fold = w * 0.35;
    rows.push([-1, 0, 1].map(s => [x0 + sa * out + ca * s * w, y + (s ? fold : 0), ca * out - sa * s * w]));
    out += Math.cos(pitch) * len / bends; y += Math.sin(pitch) * len / bends;
    pitch -= 1.25 / bends;
  }
  for (let i = 0; i < bends; i++) for (let k = 0; k < 2; k++) {
    const a = rows[i]![k]!, b = rows[i]![k + 1]!, c = rows[i + 1]![k + 1]!, d = rows[i + 1]![k]!;
    pos.push(...a, ...d, ...c, ...a, ...c, ...b);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  shadeGeoColors(g, hex, 0.80, y0 - len * 0.5, y0 + len * 0.3);
  return g;
}

/** One round length of a trunk, narrower at the top. */
function makeTrunk(rTop: number, rFoot: number, h: number, cx: number, cy: number, hex: number, sides: number, lean = 0): BufferGeometry {
  const g = post(rTop, rFoot, h, sides).toNonIndexed();
  g.rotateZ(lean).translate(cx, cy, 0);
  g.deleteAttribute("uv");
  shadeGeoColors(g, hex, 0.80, cy - h / 2, cy + h / 2);
  return g;
}

/** The trunk of a palm in one piece from the foot to the crown: it bends, and no length stands beside the next. */
function makePalmTrunk(r: number, high: number, lean: number, hex: number, segs: number, sides: number): BufferGeometry {
  const pos: number[] = [];
  const at = (s: number, k: number): readonly [number, number, number] => {
    const t = s / segs, a = k / sides * TAU, wide = r * (1.15 - 0.35 * t);
    return [lean * t * t + Math.sin(a) * wide, t * high, Math.cos(a) * wide];
  };
  for (let s = 0; s < segs; s++) for (let k = 0; k < sides; k++) {
    pos.push(...at(s, k), ...at(s, k + 1), ...at(s + 1, k + 1), ...at(s, k), ...at(s + 1, k + 1), ...at(s + 1, k));
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  shadeGeoColors(g, hex, 0.80, 0, high * 0.35);
  return g;
}

/** Neutral-white crown shading (tinted per-tree by its exact NAIP orthophoto crown RGB) + warm grey trunk. */
export function buildPalmProto(kind: number, lod: AerialLod): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const isDate = kind === 2, isFan = kind === 3;
  const trunkR = isDate ? 0.036 : (isFan ? 0.022 : 0.024);
  const trunkHex = isDate ? 0xb4a48e : 0xc8c4ba;
  const crownY = isDate ? 0.72 : 0.84, segs = lod === "far" ? 1 : 3, sides = lod === "near" ? 9 : lod === "mid" ? 5 : 3;
  const leanX = isFan ? 0.08 : (kind === 1 ? 0.035 : 0.02);
  parts.push(makePalmTrunk(trunkR, crownY, leanX, trunkHex, segs, sides));
  if (!isDate) parts.push(makeTrunk(trunkR * 0.7, trunkR * 0.95, 0.14, leanX, crownY + 0.04, 0xc8d4b8, sides));
  const nFronds = lod === "near" ? (isDate ? 34 : 27) : (lod === "mid" ? 18 : 9);
  const crownTop = crownY + (isDate ? 0.05 : 0.11), bends = lod === "far" ? 1 : (lod === "mid" ? 2 : 4);
  for (let i = 0; i < nFronds; i++) {
    const tier = i % 3, turn = i * 2.39996; // the golden angle spreads the fronds evenly
    const lift = tier === 0 ? 0.85 : (tier === 1 ? 0.45 : 0.05);
    const hex = tier === 0 ? 0xf6faf2 : (tier === 1 ? 0xdde5d8 : 0xb8c4b2);
    // Height is scaled by the tree and width by its crown, so the blade is short in y.
    const blade = makeFrond(0, 0, turn, lift, 0.56, isDate ? 0.11 : 0.12, bends, hex);
    blade.scale(1, 0.42, 1).translate(leanX, crownTop, 0);
    parts.push(blade);
  }
  return joined(parts);
}

function makeColoredIco(r: number, sx: number, sy: number, sz: number, cx: number, cy: number, cz: number, hex: number, detail = 1): BufferGeometry {
  const g = gem(r, detail > 0);
  g.scale(sx, sy, sz);
  const at = g.getAttribute("position");
  for (let i = 0; i < at.count; i++) {
    // The same corner of two faces gets the same push, so the crown stays closed.
    const n = Math.sin(at.getX(i) * 91.7 + at.getY(i) * 47.3 + at.getZ(i) * 73.1 + cx * 19) * 43758.55, k = 0.80 + 0.38 * (n - Math.floor(n));
    at.setXYZ(i, at.getX(i) * k, at.getY(i) * k, at.getZ(i) * k);
  }
  g.translate(cx, cy, cz);
  shadeGeoColors(g, hex, 0.72, cy - r * sy, cy + r * sy);
  return g;
}

/** Tapered lengths share endpoints at each fork. Negative leaf markers keep wood and soil out of the crown tint. */
function limb(from: Vector3, to: Vector3, base: number, tip: number, sides: number): BufferGeometry {
  const d = to.clone().sub(from), length = d.length();
  const g = makeTrunk(tip, base, length, 0, length / 2, 0xb09e88, sides);
  g.rotateZ(-Math.acos(d.y / length)).rotateY(-Math.atan2(d.z, d.x)).translate(from.x, from.y, from.z);
  return g;
}

function treeBed(): BufferGeometry {
  const soil = flatRing(0.016, 0.112, 16).toNonIndexed().rotateX(-Math.PI / 2);
  soil.deleteAttribute("uv");
  soil.deleteAttribute("normal");
  const p = soil.getAttribute("position"), marks = new Float32BufferAttribute(new Float32Array(p.count * 3), 3);
  const c = marks.clone();
  for (let i = 0; i < p.count; i++) {
    const radius = Math.hypot(p.getX(i), p.getZ(i));
    marks.setXYZ(i, radius, 0, -2);
    c.setXYZ(i, 1, 1, 1);
  }
  soil.setAttribute("color", c);
  return soil.setAttribute("leafAt", marks);
}

/** A broad crown: a dark open core with cards of scanned leaves on every bough. leafAt holds the card's u and v, and how far out it
 * hangs (0 for the core). Colours take the light by the side of the crown they hang on, not by the card. */
export function buildBroadleafProto(lod: AerialLod): BufferGeometry {
  const hash = (n: number): number => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
  const close = lod === "near", fork = new Vector3(.016, .33, -.012), foot = new Vector3(0, .073, 0);
  const solid = [limb(new Vector3(), foot, .052, .034, close ? 9 : 5), limb(foot, fork, .034, .024, close ? 9 : 5)];
  if (close) for (let i = 0; i < 6; i++) {
    const a = i * TAU / 6 + hash(i) * .34, r = .074 + .03 * hash(i + 8);
    solid.push(limb(foot, new Vector3(Math.cos(a) * r, .007, Math.sin(a) * r), .022, .004, 5));
  }
  const lobes: readonly (readonly [number, number, number, number, number])[] = lod === "far"
    ? [[0, 0.66, 0, 0.44, 0.28]]
    : [[0.06, 0.78, -0.04, 0.27, 0.19], [-0.30, 0.60, 0.17, 0.25, 0.16], [0.31, 0.65, -0.17, 0.24, 0.18], [0.20, 0.53, 0.30, 0.21, 0.13], [-0.20, 0.68, -0.27, 0.23, 0.17], [-0.09, 0.56, 0.08, 0.23, 0.13]];
  for (const [x, y, z] of lobes) {
    const end = new Vector3(x, y, z);
    if (!close) solid.push(limb(fork, end, .019, .006, 3));
    else {
      const knee = fork.clone().lerp(end, .47).add(new Vector3(z * .19, -.04, -x * .19));
      solid.push(limb(fork, knee, .022, .013, 5), limb(knee, end, .013, .005, 4));
    }
  }
  const wood = solid.reduce((sum, g) => sum + g.getAttribute("position").count, 0);
  if (!close) for (const [x, y, z, rw, rh] of lobes) solid.push(makeColoredIco(.46, rw, rh, rw, x, y, z, 0x59644f, 0));
  const core = joined(solid), cards = close ? 46 : lod === "mid" ? 9 : 12, size = close ? 0.095 : lod === "mid" ? 0.21 : 0.28;
  const pos: number[] = [], col: number[] = [], at: number[] = [], n = new Vector3(), a = new Vector3(), b = new Vector3(), up = new Vector3();
  lobes.forEach(([lx, ly, lz, rw, rh], k) => {
    for (let i = 0; i < cards; i++) {
      const s = k * 97 + i, y = 1 - 1.72 * (i + 0.5) / cards, turn = i * 2.39996 + k, flat = Math.sqrt(1 - y * y);
      const r = close ? 0.14 + 0.86 * hash(s) : 0.36 + 0.71 * hash(s);
      const cx = lx + Math.cos(turn) * flat * rw * r, cy = ly + y * rh * r, cz = lz + Math.sin(turn) * flat * rw * r;
      // Boughs hang out and a little down, so the cards lie like shingles and never edge on from the side or from above.
      n.set(Math.cos(turn) * flat + 0.7 * (hash(s + 7) - 0.5), y + 0.45, Math.sin(turn) * flat + 0.7 * (hash(s + 13) - 0.5)).normalize();
      a.set(-n.z, 0.2 * (hash(s + 3) - 0.5), n.x).normalize(); b.crossVectors(n, a).normalize();
      const spin = hash(s + 21) * TAU, half = size * (close ? 0.85 + 0.30 * hash(s + 5) : (0.8 + 0.5 * hash(s + 5)) * 1.1), ca = Math.cos(spin) * half, sa = Math.sin(spin) * half;
      up.set(cx, (cy - 0.45) * 1.5, cz).normalize();
      const out = Math.min(1, Math.hypot(cx, (cy - 0.55) * 1.6, cz) / 0.46);
      const shade = (0.42 + 0.62 * Math.max(0, up.dot(SUN_DIR)) + 0.22 * Math.max(0, up.y)) * (0.45 + 0.55 * out) * (0.72 + 0.46 * hash(s + 31));
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const) {
        const p = u * ca - v * sa, q = u * sa + v * ca;
        pos.push(cx + a.x * p + b.x * q, cy + (a.y * p + b.y * q) * 0.8, cz + a.z * p + b.z * q);
        const warm = hash(s + 43) - .5;
        col.push(shade * (1 + .32 * warm), shade, shade * (1 - .41 * warm));
        at.push(u * 0.5 + 0.5, v * 0.5 + 0.5, Math.max(0.05, out));
      }
    }
  });
  const leaves = new BufferGeometry();
  leaves.setAttribute("position", new Float32BufferAttribute(pos, 3));
  leaves.setAttribute("color", new Float32BufferAttribute(col, 3));
  leaves.setAttribute("leafAt", new Float32BufferAttribute(at, 3));
  core.setAttribute("leafAt", new Float32BufferAttribute(new Float32Array(core.getAttribute("position").count * 3), 3));
  for (let i = 0; i < wood; i++) core.getAttribute("leafAt").setZ(i, -1);
  core.deleteAttribute("normal");
  return joined(close ? [core, leaves, treeBed()] : [core, leaves]);
}

export function makeShadowDiscTexture(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64; c.height = 64;
  const ctx = c.getContext("2d")!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 31);
  grad.addColorStop(0, "rgba(18, 28, 16, 0.42)");
  grad.addColorStop(0.55, "rgba(20, 30, 18, 0.22)");
  grad.addColorStop(1, "rgba(20, 30, 18, 0.0)");
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 64, 64);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace; tex.needsUpdate = true;
  return tex;
}
