// Shared GPU-instanced prototypes (TileProp) for classical street furniture and Roman/Attic insula details.
// Every instance of a prototype shares the exact same near/far Float32Array references so TileProps draws all
// visible instances across tiles in one InstancedBufferGeometry call (itemRoom = 16, rigid masonry shader path).
import { citySolids } from "../../../shared/layout/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import type { TileProp } from "../../../shared/three/index.ts";
import { solidTriangles } from "./city-backdrop-landmarks.ts";
import { BackdropSink, rgb, type Rgb } from "./city-backdrop-sink.ts";
import { block, post } from "./city-detail-parts.ts";
import { cityPalette, type DetailPalette } from "./city-palettes.ts";

interface ModelPair { readonly near: Float32Array; readonly far: Float32Array }

/** The paint of balconies and hoods: beams, then rails and leaves. The Detailed look of Rome knows wood by it. */
export const TIMBER = rgb("#6e4b30"), SHUTTER = rgb("#563822");
const MARBLE = rgb("#ebe3d3");
const TRAVERTINE = rgb("#d9ceb8");
const STONE = rgb("#b9ae98");
const SOCLE = rgb("#aba08b");
const DARK_HOLE = rgb("#2b231c");
const BRONZE = rgb("#5d5847");
const FLAME: Rgb = [0.98, 0.72, -1 - 0.32];
const VAULT_BRICK = rgb("#a8714c");
const HOOD_TILE = rgb("#a8583c");
const LANTERN_SCALE = 0.56;

const cache = new Map<string, ModelPair>();

function cachedSingle(key: string, build: (sink: BackdropSink) => void): ModelPair {
  let pair = cache.get(key);
  if (!pair) {
    const sink = new BackdropSink(512);
    build(sink);
    const verts = sink.result();
    pair = { near: verts, far: verts };
    cache.set(key, pair);
  }
  return pair;
}

/** Whether a city lights its streets with the lamps of ancient-night.ts in the Detailed look, and has no lamp posts there. */
export const hasAncientNight = (city: string): boolean => city === "rome" || city === "pompeii";

/** Outward yaw aligning local +Z to outward normal n and local +X along the wall edge. */
export const outwardYaw = (n: Point2): number => Math.atan2(-n[0], n[1]);

function buildClassicalLamp(city: string): ModelPair {
  const key = "classical-lamp:" + city;
  let pair = cache.get(key);
  if (pair) return pair;
  const solids = citySolids();
  const customLamp = cityPalette(city).lamp;
  if (customLamp) customLamp(solids, [0, 0, 0], LANTERN_SCALE);
  else {
    solids.box(0, 0, 0, 0.09, 1.35, 0.09, "#5d5847");
    solids.box(0, 1.35, 0, 0.16, 0.16, 0.16, { hex: "#f5b852", emissive: true });
  }
  const near = solidTriangles(solids, false, false);
  const farSink = new BackdropSink(128);
  post(farSink, 0, 0, 0, 0.045, 1.35 * LANTERN_SCALE, BRONZE);
  post(farSink, 0, 1.35 * LANTERN_SCALE, 0, 0.075, 0.14 * LANTERN_SCALE, FLAME);
  pair = { near, far: farSink.result() };
  cache.set(key, pair);
  return pair;
}

const rgbKey = (c: Rgb): string => `${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)}`;

/** Emits a GPU-instanced classical street fixture (lamp, bollard, bench, dolium). Returns true when handled. */
export function classicalStreetProp(
  sink: BackdropSink,
  kind: "lamp" | "bollard" | "bench" | "bin",
  x: number,
  y: number,
  z: number,
  yaw: number,
  city: string,
  d: DetailPalette,
): boolean {
  if (d.style !== "classical") return false;
  if (kind === "lamp") {
    const pair = buildClassicalLamp(city);
    sink.props.push({
      ...pair, at: [x, y, z], scale: 1, yaw: 0, ...(hasAncientNight(city) && { look: "plain" as const }),
      masonry: { length: 1, riseX: 0, riseZ: 0, heightScale: 1, keepFar: true },
    });
    return true;
  }
  if (kind === "bollard") {
    const pair = cachedSingle("classical-bollard:" + rgbKey(d.bollard), (s) => {
      post(s, 0, 0, 0, 0.11, 0.06, d.bollard);
      post(s, 0, 0.06, 0, 0.085, 0.30, d.bollard);
      post(s, 0, 0.36, 0, 0.095, 0.04, d.bollardCap);
    });
    sink.props.push({ ...pair, at: [x, y, z], scale: 1, yaw: 0, masonry: { length: 1, riseX: 0, riseZ: 0, heightScale: 1 } });
    return true;
  }
  if (kind === "bench") {
    const pair = cachedSingle("classical-bench:" + rgbKey(d.bollard), (s) => {
      for (const u of [-0.28, 0.28]) block(s, u, 0, 0, 0.09, 0.19, 0.22, d.bollard, 0);
      block(s, 0, 0.19, 0, 0.78, 0.055, 0.26, d.bollardCap, 0);
    });
    sink.props.push({ ...pair, at: [x, y, z], scale: 1, yaw, masonry: { length: 1, riseX: 0, riseZ: 0, heightScale: 1 } });
    return true;
  }
  const pair = cachedSingle("classical-dolium:" + rgbKey(d.bin), (s) => {
    post(s, 0, 0, 0, 0.17, 0.10, d.binLid);
    post(s, 0, 0.10, 0, 0.22, 0.24, d.bin);
    post(s, 0, 0.34, 0, 0.16, 0.05, d.binLid);
  });
  sink.props.push({ ...pair, at: [x, y, z], scale: 1, yaw, masonry: { length: 1, riseX: 0, riseZ: 0, heightScale: 1 } });
  return true;
}

/** Instanced Roman maenianum balcony (unit X in [-0.5, 0.5], Z outward [0, 0.36], stretched by width). */
export function classicalMaenianum(
  sink: BackdropSink, cx: number, y: number, cz: number, width: number, yaw: number, building: number,
): void {
  const d = 0.36;
  const pair = cachedSingle("classical-maenianum", (s) => {
    s.quad([-0.5, 0.08, 0], [0.5, 0.08, 0], [0.5, 0.08, d], [-0.5, 0.08, d], TIMBER, 1);
    s.quad([-0.5, 0, d], [0.5, 0, d], [0.5, 0.08, d], [-0.5, 0.08, d], TIMBER, 0.94);
    s.quad([-0.5, 0.28, d], [0.5, 0.28, d], [0.5, 0.36, d], [-0.5, 0.36, d], SHUTTER, 0.94);
    for (const frac of [-0.42, 0, 0.42]) {
      s.quad([frac - 0.03, -0.14, 0], [frac + 0.03, -0.14, 0], [frac + 0.03, 0, d * 0.78], [frac - 0.03, 0, d * 0.78], TRAVERTINE, 0.92);
    }
  });
  const prop: TileProp = {
    ...pair, at: [cx, y, cz], scale: 1, yaw, building,
    masonry: { length: width, riseX: 0, riseZ: 0, heightScale: 1 },
  };
  sink.props.push(prop);
}

/** Rail posts of a balcony by its length (units), mostly 1.2 to 1.9 m apart. Every number is a model of its own, so there are few. */
const RAIL_POSTS = [[7.3, 10], [12, 14], [Infinity, 36]] as const;
/** How far the brick vaults under a balcony come down at its brackets, and how far they rise again between two. */
const VAULT_DROP = 0.21, VAULT_RISE = 0.17;
// Low brick vaults from bracket to bracket, as on the corner house at Ostia and in the Via Biberatica: the arch in front, its underside.
function balconyVaults(s: BackdropSink, d: number, spans: number): void {
  const pier = 0.10 / spans, steps = 6, out = d - 0.02;
  for (let k = 0; k <= spans; k++) {
    const x = Math.max(-0.5 + pier / 2, Math.min(0.5 - pier / 2, -0.5 + k / spans)), l = x - pier / 2, r = x + pier / 2;
    s.quad([l, -VAULT_DROP, out], [r, -VAULT_DROP, out], [r, 0, out], [l, 0, out], TRAVERTINE, 0.92);
    s.quad([l, -VAULT_DROP - 0.09, 0], [r, -VAULT_DROP - 0.09, 0], [r, -VAULT_DROP, out], [l, -VAULT_DROP, out], TRAVERTINE, 0.6);
    for (const side of [l, r]) s.quad([side, -VAULT_DROP - 0.09, 0], [side, -VAULT_DROP, out], [side, 0, out], [side, 0, 0], TRAVERTINE, 0.72);
    if (k === spans) break;
    const from = r, to = Math.min(0.5 - pier / 2, -0.5 + (k + 1) / spans) - pier / 2;
    const at = (i: number): [number, number] => [from + (to - from) * i / steps, -VAULT_DROP + VAULT_RISE * Math.sqrt(1 - (2 * i / steps - 1) ** 2)];
    for (let i = 0; i < steps; i++) {
      const [x0, y0] = at(i), [x1, y1] = at(i + 1);
      s.quad([x0, y0, out], [x1, y1, out], [x1, 0, out], [x0, 0, out], VAULT_BRICK, 0.94);
      s.quad([x0, y0 - 0.09, 0], [x1, y1 - 0.09, 0], [x1, y1, out], [x0, y0, out], VAULT_BRICK, 0.62);
    }
  }
}

/** What the plain balcony leaves out and the Detailed look of Rome shows: rail posts, closed ends, whole stone brackets, on
 *  some houses brick vaults in place of the brackets. */
export function romanBalconyParts(
  sink: BackdropSink, cx: number, y: number, cz: number, width: number, yaw: number, building: number, vaults = false,
): void {
  const d = 0.36, posts = RAIL_POSTS.find(([upTo]) => width < upTo)![1], arched = vaults && posts === RAIL_POSTS[0][1];
  const pair = cachedSingle(`roman-balcony-${posts}${arched ? "-vaults" : ""}`, (s) => {
    const thin = 0.032 / (posts - 1), bracket = 0.03;
    for (let k = 0; k < posts; k++) {
      const x = -0.5 + thin + (1 - 2 * thin) * k / (posts - 1);
      s.quad([x - thin, 0.08, d - 0.005], [x + thin, 0.08, d - 0.005], [x + thin, 0.3, d - 0.005], [x - thin, 0.3, d - 0.005], TIMBER, 0.9);
      s.quad([x, 0.08, d - 0.045], [x, 0.08, d], [x, 0.3, d], [x, 0.3, d - 0.045], TIMBER, 0.72);
    }
    for (const x of [-0.5, 0.5]) {
      s.quad([x, 0, 0], [x, 0, d], [x, 0.08, d], [x, 0.08, 0], TIMBER, 0.74);
      s.quad([x, 0.28, 0], [x, 0.28, d], [x, 0.36, d], [x, 0.36, 0], SHUTTER, 0.74);
    }
    s.quad([-0.5, 0, 0], [0.5, 0, 0], [0.5, 0, d], [-0.5, 0, d], TIMBER, 0.52);
    if (arched) balconyVaults(s, d, 3);
    else for (const at of [-0.42, 0, 0.42]) for (const side of [-bracket, bracket]) {
      const x = at + side;
      s.quad([x, -0.14, 0], [x, 0, d * 0.78], [x, 0, d * 0.39], [x, 0, 0], TRAVERTINE, 0.74);
    }
  });
  sink.props.push({
    ...pair, at: [cx, y, cz], scale: 1, yaw, building, look: "detailed",
    masonry: { length: width, riseX: 0, riseZ: 0, heightScale: 1 },
  });
}

/** Instanced terracotta taberna hood (unit X in [-0.5, 0.5], Z outward [0, 0.36]). */
export function classicalTabernaHood(
  sink: BackdropSink, cx: number, y: number, cz: number, width: number, yaw: number, _roof: Rgb, building: number,
): void {
  const d = 0.36;
  const pair = cachedSingle("classical-hood", (s) => {
    s.quad([-0.5, 0.12, 0], [0.5, 0.12, 0], [0.5, 0, d], [-0.5, 0, d], HOOD_TILE, 0.94);
    s.quad([-0.5, -0.06, d], [0.5, -0.06, d], [0.5, 0, d], [-0.5, 0, d], TIMBER, 0.92);
  });
  sink.props.push({
    ...pair, at: [cx, y, cz], scale: 1, yaw, building,
    masonry: { length: width, riseX: 0, riseZ: 0, heightScale: 1 },
  });
}

/** Instanced travertine marcapiano stringcourse or Attic limestone socle band along a facade edge. */
export function classicalWallBand(
  sink: BackdropSink, cx: number, y: number, cz: number, length: number, height: number, out: number, yaw: number,
  tone: "travertine" | "socle", building: number,
): void {
  const color = tone === "travertine" ? TRAVERTINE : SOCLE;
  const pair = cachedSingle("classical-band:" + tone, (s) => {
    s.quad([-0.5, 0, out], [0.5, 0, out], [0.5, 1, out], [-0.5, 1, out], color, 0.95);
    s.quad([-0.5, 1, 0], [0.5, 1, 0], [0.5, 1, out], [-0.5, 1, out], color, 1);
  });
  sink.props.push({
    ...pair, at: [cx, y, cz], scale: 1, yaw, building,
    masonry: { length, riseX: 0, riseZ: 0, heightScale: height },
  });
}

/** Instanced peristyle column, pastas timber post, stone altar/herm, or Attic wellhead. */
export function classicalPillarProp(
  sink: BackdropSink, x: number, y: number, z: number, hw: number, height: number,
  tone: "marble" | "timber" | "stone" | "well", building: number,
): void {
  const color = tone === "marble" ? MARBLE : tone === "timber" ? TIMBER : STONE;
  const pair = cachedSingle("classical-pillar:" + tone, (s) => {
    s.quad([-1, 0, 1], [1, 0, 1], [1, 1, 1], [-1, 1, 1], color, 0.96);
    s.quad([1, 0, -1], [-1, 0, -1], [-1, 1, -1], [1, 1, -1], color, 0.92);
    s.quad([1, 0, 1], [1, 0, -1], [1, 1, -1], [1, 1, 1], color, 0.94);
    s.quad([-1, 0, -1], [-1, 0, 1], [-1, 1, 1], [-1, 1, -1], color, 0.94);
    if (tone === "well") s.quad([-0.68, 1.02, -0.68], [0.68, 1.02, -0.68], [0.68, 1.02, 0.68], [-0.68, 1.02, 0.68], DARK_HOLE, 1);
    else s.quad([-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1], color, 1);
  });
  sink.props.push({
    ...pair, at: [x, y, z], scale: hw, yaw: 0, building,
    masonry: { length: 1, riseX: 0, riseZ: 0, heightScale: height / hw },
  });
}
