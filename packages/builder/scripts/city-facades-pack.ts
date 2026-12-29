// Packs restored house fronts into sheets, beside the fronts the city has already. The houses of one map tile share a sheet or
// two, so all their photo walls take as many draws.
// Near the camera a sheet shows 64 px/m, farther away and on phones the half size.
// Usage: node --conditions=noopolis-source scripts/city-facades-pack.ts <plan.json> <frontsDir> <accepted.json> [outDir]
// <plan.json>: [{ id, b, widthM, maxHM, pxW, pxH }]; <frontsDir>: <id>.webp with a clear sky and <id>.json; <accepted.json>: the ids that may be used, no other front is read.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { CITY_UNIT } from "@noopolis/model";
import { PNG } from "pngjs";
import { cityMap, type CityMap, type MapBuilding } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { cityById } from "../src/worlds/engines/street/layout/city-registry.ts";
import { dressedShells, skippedBuilding } from "../src/worlds/engines/street/three/city-backdrop-buildings.ts";
import { landmarkOwner } from "../src/worlds/engines/street/three/city-backdrop-landmarks.ts";
import { BackdropIndex, HOUSE_TILE } from "../src/worlds/engines/street/three/city-backdrop-index.ts";
import { inFootprint } from "../src/worlds/shared/layout/index.ts";
import type { PhotoFacadeAtlasEntry, PhotoFacadeEdge, PhotoFacadesManifest } from "../src/worlds/shared/three/photo-facade-types.ts";
import { GABLE_POINTS, loadRestoredPilotFacade, type PilotMetaEntry } from "./city-facades-pilot.ts";
import type { FacadePanoMeta, RectifiedFacade } from "./city-facades-rectify.ts";
import { collectUnifiedFronts, type PanoSightPoint, type UnifiedFrontTarget } from "./city-facades-unify.ts";

/** The largest sheet, in pixels: about twenty fronts. */
const WIDE = 4096, HIGH = 2048, PAD = 2, RECESS = 64;
const r1 = (n: number): number => Math.round(n * 10) / 10, r2 = (n: number): number => Math.round(n * 100) / 100, r4 = (n: number): number => Number(n.toFixed(4));

interface Placed { readonly target: UnifiedFrontTarget; readonly members: UnifiedFrontTarget["members"]; readonly fac: RectifiedFacade }
interface Sheet { readonly items: { readonly p: Placed; readonly x: number; readonly y: number }[]; width: number; height: number }

const blocks = (b: MapBuilding, self: number): boolean => b.index !== self && !b.hidden && !b.outline && b.use !== "houseboat";

/** The new fronts are drawn as in even daylight, white paint near 240. In the city the sun comes on top, so they go down to the light level of the photo fronts there. */
export function dayTone(rgba: Uint8Array | Uint8ClampedArray): [number, number, number] {
  const seen: number[] = [], light = (o: number): number => 0.299 * rgba[o]! + 0.587 * rgba[o + 1]! + 0.114 * rgba[o + 2]!;
  for (let o = 0; o < rgba.length; o += 4) {
    const l = light(o), k = l > 0 ? 205 * Math.pow(l / 242, 1.33) / l : 0;
    for (let c = 0; c < 3; c++) rgba[o + c] = Math.min(255, Math.round(rgba[o + c]! * k));
    if (o % 52 === 0 && rgba[o + 3] === 255) seen.push(o);
  }
  seen.sort((a, b) => light(a) - light(b));
  const wall = seen.slice(Math.floor(seen.length * 0.25), Math.ceil(seen.length * 0.6)), mean = (c: number): number => Math.round(wall.reduce((sum, o) => sum + rgba[o + c]!, 0) / Math.max(1, wall.length));
  return [mean(0), mean(1), mean(2)];
}

/** The wall edges of each house that a street or canal can see, one flat front per house. */
function frontTargets(map: CityMap, wanted: ReadonlySet<number>, sight: readonly PanoSightPoint[]): (meta: PilotMetaEntry) => Omit<Placed, "fac"> | null {
  const none = new Set<number>(), outlineOf = (part: MapBuilding): MapBuilding | undefined => (part.partOf === undefined ? undefined : map.buildings[part.partOf]);
  const houses = [...wanted].map((id) => map.buildings[id]!).filter((b) => b && !skippedBuilding(b, none) && !landmarkOwner(map, b, outlineOf(b)));
  const around = new Set(houses);
  for (const b of houses) for (const n of map.buildingsNear(b.centre[0], b.centre[1], 18)) if (!skippedBuilding(n, none) && n.use !== "houseboat") around.add(n);
  const { drawn, party } = dressedShells(houses, [...around], outlineOf, map), shells = new Map(drawn.map((s) => [s.building.index, s]));
  const yards = map.yards?.patches ?? [];
  const inYard = (x: number, z: number): boolean => yards.some((p) => x >= p.box[0] && x <= p.box[1] && z >= p.box[2] && z <= p.box[3] && inFootprint([x, z], p.rings));

  const closed = (id: number, edge: number, flip: boolean): boolean => {
    const ring = map.buildings[id]!.rings[0] ?? [];
    if (edge >= ring.length) return true;
    const a = ring[edge]!, c = ring[(edge + 1) % ring.length]!, [l, r] = flip ? [c, a] : [a, c];
    const dx = r[0] - l[0], dz = r[1] - l[1], length = Math.hypot(dx, dz);
    if (length * CITY_UNIT < 0.8) return true;
    const at = (m: number): [number, number] => [(l[0] + r[0]) / 2 - dz / length * m / CITY_UNIT, (l[1] + r[1]) / 2 + dx / length * m / CITY_UNIT];
    const near = at(0.5);
    if (map.buildingsNear(near[0], near[1], 4).some((n) => blocks(n, id) && inFootprint(near, n.rings))) return true;
    // One probe in green is a front garden or a tree bed; two are a yard behind the houses.
    if ([1, 2.5, 4.5].filter((m) => inYard(...at(m))).length > 1) return true;
    const shell = shells.get(id);
    let shared = 0;
    if (shell) for (const s of party.stretches(shell, a, c, () => 10, shell.group)) if (s.twin || s.neighbour) shared += s.to - s.from;
    return shared > 0.35;
  };
  const sees = (mx: number, mz: number, ox: number, oz: number, px: number, pz: number, self: number): boolean => {
    const sx = mx + ox * 0.35, sz = mz + oz * 0.35, near = map.buildingsNear((sx + px) / 2, (sz + pz) / 2, Math.hypot(px - sx, pz - sz) / 2 + 1);
    for (let k = 1; k <= 6; k++) {
      const x = sx + (px - sx) * k / 7, z = sz + (pz - sz) * k / 7;
      if (near.some((n) => blocks(n, self) && x >= n.box[0] && x <= n.box[1] && z >= n.box[2] && z <= n.box[3] && inFootprint([x, z], n.rings))) return false;
    }
    return true;
  };

  const byHouse = new Map<number, UnifiedFrontTarget[]>();
  for (const t of collectUnifiedFronts(drawn, party, sight, sees)) byHouse.set(t.buildingIndex, [...(byHouse.get(t.buildingIndex) ?? []), t]);
  return (meta) => {
    // Only the wall the photo was taken of: a corner house has one as wide on its other street.
    const faces = ({ outNormal: [x, z] }: UnifiedFrontTarget): boolean => !meta.outNormal || x * meta.outNormal[0] + z * meta.outNormal[1] > 0.9;
    const best = (byHouse.get(meta.b) ?? []).filter(faces).map((target) => {
      const members = target.members.filter((m) => !m.isJog && !closed(meta.b, m.edgeIndex, m.flip));
      return { target, members, open: members.reduce((sum, m) => sum + (m.uFrac1 - m.uFrac0) * target.widthM, 0), off: Math.abs(target.widthM - meta.widthM) / Math.max(1, meta.widthM) };
    }).filter((x) => x.members.length > 0 && x.open >= meta.widthM * 0.65).sort((a, b) => a.off - b.off)[0];
    return best && best.off <= 0.12 ? { target: best.target, members: best.members } : null;
  };
}

/** Row of the packed picture (fine below the split, coarse above) at a height on the wall. */
function rowAt(fac: RectifiedFacade, yM: number): number {
  if (!fac.splitH) return fac.height * (1 - yM / fac.maxHM);
  const [split, share] = fac.splitH;
  return yM <= split ? fac.height * (1 - share * yM / split) : fac.height * (1 - share) * (1 - (yM - split) / (fac.maxHM - split));
}

/** An opening that lies across two wall edges has no glass of its own: it closes and the photo stays whole there. */
function wholeWindows({ target, members, fac }: Placed): RectifiedFacade["windows"] {
  const perM = fac.width / target.widthM;
  return fac.windows.filter((win) => {
    if (!(win[4] & RECESS) || members.some((m) => win[0] >= m.uFrac0 * target.widthM - 0.01 && win[1] <= m.uFrac1 * target.widthM + 0.01)) return true;
    const y0 = Math.max(0, Math.floor(rowAt(fac, win[3] + 0.08))), y1 = Math.min(fac.height, rowAt(fac, win[2] - 0.08));
    for (let y = y0; y < y1; y++) for (let x = Math.max(0, Math.floor((win[0] - 0.08) * perM)); x < Math.min(fac.width, (win[1] + 0.08) * perM); x++) {
      const o = (y * fac.width + x) * 4 + 3;
      if (fac.rgba[o] === 96 || fac.rgba[o] === 128) fac.rgba[o] = 255;
    }
    return false;
  });
}

const middle = (p: Placed): [number, number] => [(p.target.leftPt[0] + p.target.rightPt[0]) / 2, (p.target.leftPt[1] + p.target.rightPt[1]) / 2];

/** Rows of pictures, highest first, on one sheet only as large as its pictures; null when they do not fit. */
function sheetOf(placed: readonly Placed[]): Sheet | null {
  const items: { p: Placed; x: number; y: number }[] = [];
  let x = PAD, y = PAD, row = 0, width = 0, height = 0;
  for (const p of [...placed].sort((a, b) => b.fac.height - a.fac.height || a.target.buildingIndex - b.target.buildingIndex)) {
    const { width: w, height: h } = p.fac;
    if (x + w + PAD > WIDE) { x = PAD; y += row + PAD; row = 0; }
    if (x + w + PAD > WIDE || y + h + PAD > HIGH) return null;
    items.push({ p, x, y });
    x += w + PAD; row = Math.max(row, h);
    width = Math.max(width, x); height = Math.max(height, y + h + PAD);
  }
  // Whole mip levels down to the phone size and below.
  return { items, width: Math.min(WIDE, Math.ceil(width / 64) * 64), height: Math.min(HIGH, Math.ceil(height / 64) * 64) };
}

/** The sheets of one tile: each grows from the house at the west end of those left by its nearest neighbours, until it is full. */
function sheetsOf(placed: readonly Placed[]): Sheet[] {
  const left = [...placed].sort((a, b) => middle(a)[0] - middle(b)[0] || middle(a)[1] - middle(b)[1]), sheets: Sheet[] = [];
  while (left.length) {
    const group = left.splice(0, 1), [x, z] = middle(group[0]!), away = (p: Placed): number => Math.hypot(middle(p)[0] - x, middle(p)[1] - z);
    let sheet = sheetOf(group);
    if (!sheet) throw new Error(`${group[0]!.target.buildingIndex} is larger than a sheet`);
    for (const p of [...left].sort((a, b) => away(a) - away(b))) {
      const more = sheetOf([...group, p]);
      if (!more) break;
      group.push(...left.splice(left.indexOf(p), 1));
      sheet = more;
    }
    sheets.push(sheet);
  }
  return sheets;
}

/** The houses by the map tile that draws them, as city-photo-facades.ts sorts them. */
function byTile(map: CityMap, placed: readonly Placed[]): Placed[][] {
  const { left, near } = new BackdropIndex(map, new Set()), tiles = new Map<string, Placed[]>();
  for (const p of placed) {
    const [x, z] = map.buildings[p.target.buildingIndex]!.centre, key = `${Math.floor((x - left) / HOUSE_TILE)}:${Math.floor((z - near) / HOUSE_TILE)}`;
    tiles.set(key, [...(tiles.get(key) ?? []), p]);
  }
  return [...tiles.values()];
}

function drawSheet(s: Sheet): Buffer {
  const out = Buffer.alloc(s.width * s.height * 4);
  for (const { p: { fac }, x: left, y: top } of s.items) for (let y = -1; y <= fac.height; y++) {
    const from = Math.max(0, Math.min(fac.height - 1, y)) * fac.width * 4, to = ((top + y) * s.width + left) * 4, row = fac.rgba.subarray(from, from + fac.width * 4);
    out.set(row, to); out.set(row.subarray(0, 4), to - 4); out.set(row.subarray(-4), to + row.length);
  }
  return out;
}

function saveSheet(rgba: Buffer, w: number, h: number, file: string, quality: number, half: boolean): number {
  const png = new PNG({ width: w, height: h }), raw = `${file}.tmp.png`, small = `${file}.half.png`;
  png.data = rgba; writeFileSync(raw, PNG.sync.write(png));
  if (half) execFileSync("ffmpeg", ["-v", "error", "-y", "-i", raw, "-vf", `scale=${w / 2}:${h / 2}:flags=area`, small]);
  execFileSync("avifenc", ["-q", String(quality), "--qalpha", "80", "-s", "4", "-y", "420", half ? small : raw, file], { stdio: "ignore" });
  for (const f of [raw, small]) rmSync(f, { force: true });
  return statSync(file).size;
}

function gablePart(gable: readonly number[], from: number, to: number): number[] {
  const n = gable.length - 1;
  return Array.from({ length: GABLE_POINTS }, (_, i) => {
    const f = Math.max(0, Math.min(n, (from + (to - from) * i / (GABLE_POINTS - 1)) * n)), k = Math.min(n - 1, Math.floor(f));
    return r1(gable[k]! * (1 - (f - k)) + gable[k + 1]! * (f - k));
  });
}

function edgesOf(s: Sheet, id: string): PhotoFacadeEdge[] {
  return s.items.flatMap(({ p, x, y }) => {
    const { target, members, fac } = p, windows = wholeWindows(p), u0 = (x + 0.5) / s.width, du = (fac.width - 1) / s.width;
    return members.map((m): PhotoFacadeEdge => {
      const from = m.uFrac0 * target.widthM, widthM = (m.uFrac1 - m.uFrac0) * target.widthM;
      const wins = windows.filter((w) => (w[0] + w[1]) / 2 >= from && (w[0] + w[1]) / 2 <= from + widthM)
        .map((w): [number, number, number, number, number] => [r2(Math.max(0.02, w[0] - from)), r2(Math.min(widthM - 0.02, w[1] - from)), w[4] & 1 && w[2] < 0.35 ? 0.072 : r2(w[2]), r2(w[3]), w[4]])
        .filter((w) => w[1] - w[0] >= 0.34);
      return {
        b: target.buildingIndex, e: m.edgeIndex, z: id, h: fac.maxHM, flip: m.flip,
        uv: [r4(u0 + du * m.uFrac0), r4(1 - (y + fac.height - 0.5) / s.height), r4(u0 + du * m.uFrac1), r4(1 - (y + 0.5) / s.height)],
        rgb: fac.wallRgb, trim: fac.trimRgb, gable: gablePart(fac.gableTopM, m.uFrac0, m.uFrac1), wins, ...(fac.splitH && { splitH: fac.splitH }),
      };
    });
  });
}

function main(): void {
  const [planPath, fronts, acceptedPath, outArg] = process.argv.slice(2);
  if (!planPath || !fronts || !acceptedPath) throw new Error("usage: city-facades-pack.ts <plan.json> <frontsDir> <accepted.json> [outDir]");
  const home = path.resolve("../registry/cities/amsterdam/facades"), out = path.resolve(outArg ?? home);
  mkdirSync(out, { recursive: true });
  if (out !== home) cpSync(home, out, { recursive: true });
  const accepted = new Set(JSON.parse(readFileSync(acceptedPath, "utf8")) as string[]), plan = (JSON.parse(readFileSync(planPath, "utf8")) as PilotMetaEntry[]).filter((m) => accepted.has(m.id));
  const city = cityById("amsterdam"), map = cityMap("amsterdam"), panos = [process.env.PANOS, process.env.PANOS_MORE].filter((f): f is string => !!f);
  const sight = panos.flatMap((f) => JSON.parse(readFileSync(f, "utf8")) as FacadePanoMeta[]).map((m) => { const [cx, cz] = city.projection.project(m.lat, m.lon); return { cx, cz, surface: m.surface }; });
  const targetOf = frontTargets(map, new Set(plan.map((m) => m.b)), sight), placed: Placed[] = [], left: string[] = [], tmp = mkdtempSync(path.join(tmpdir(), "fronts-"));
  for (const m of plan) {
    const target = targetOf(m);
    if (!target) { left.push(`${m.id}: no wall to a street or canal`); continue; }
    execFileSync("dwebp", ["-quiet", path.join(fronts, `${m.id}.webp`), "-o", path.join(tmp, `${m.id}.png`)]);
    const mask = path.join(fronts, `${m.id}.glass.webp`), { lights } = JSON.parse(readFileSync(path.join(fronts, `${m.id}.json`), "utf8")) as Pick<PilotMetaEntry, "lights">;
    if (existsSync(mask)) execFileSync("dwebp", ["-quiet", mask, "-o", path.join(tmp, `${m.id}.glass.png`)]);
    const loaded = loadRestoredPilotFacade(target.target, tmp, new Map([[m.b, { ...m, ownColours: true, ...(lights && { lights }) }]]));
    for (const f of [`${m.id}.png`, `${m.id}.glass.png`]) rmSync(path.join(tmp, f), { force: true });
    if (!loaded) { left.push(`${m.id}: refused by the picture check`); continue; }
    placed.push({ ...target, fac: { ...loaded.fac, wallRgb: dayTone(loaded.fac.rgba), trimRgb: loaded.fac.trimRgb.map((v) => Math.round(v * 0.85)) as [number, number, number] } });
  }
  rmSync(tmp, { recursive: true });

  const before = JSON.parse(readFileSync(path.join(out, "manifest.json"), "utf8")) as PhotoFacadesManifest, fresh = new Set(placed.map((p) => p.target.buildingIndex));
  const kept = before.edges.filter((e) => !fresh.has(e.b) && !/^s\d/.test(e.z)), keptZones = new Set(kept.map((e) => e.z));
  for (const a of before.atlases) if (!keptZones.has(a.id)) for (const f of [a.file, a.phoneFile]) rmSync(path.join(out, f), { force: true });
  const atlases: PhotoFacadeAtlasEntry[] = before.atlases.filter((a) => keptZones.has(a.id)), edges = [...kept], colors: Record<string, readonly [number, number, number]> = {};
  for (const e of kept) colors[String(e.b)] = before.colors[String(e.b)]!;
  const weight = [0, 0, 0] as [number, number, number], tiles = byTile(map, placed).map(sheetsOf), sheets = tiles.flat();
  sheets.forEach((s, i) => {
    const id = `s${i + 1}`, mine = edgesOf(s, id), rgba = drawSheet(s), pts = s.items.flatMap(({ p }) => [p.target.leftPt, p.target.rightPt]), xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
    weight[0] += s.items.length;
    weight[1] += saveSheet(rgba, s.width, s.height, path.join(out, `${id}.avif`), 65, false);
    weight[2] += saveSheet(rgba, s.width, s.height, path.join(out, `${id}_sm.avif`), 60, true);
    atlases.push({ id, box: [r1(Math.min(...xs)), r1(Math.max(...xs)), r1(Math.min(...zs)), r1(Math.max(...zs))], file: `${id}.avif`, phoneFile: `${id}_sm.avif`, width: s.width, height: s.height });
    edges.push(...mine);
    for (const { p } of s.items) colors[String(p.target.buildingIndex)] = p.fac.wallRgb;
  });
  writeFileSync(path.join(out, "manifest.json"), JSON.stringify({ ...before, atlases, edges, colors } satisfies PhotoFacadesManifest));
  console.log(`${weight[0]} new houses on ${sheets.length} sheets for ${tiles.length} tiles (at most ${Math.max(0, ...tiles.map((t) => t.length))} a tile), near ${(weight[1] / 2 ** 20).toFixed(1)} MB, far ${(weight[2] / 2 ** 20).toFixed(1)} MB; ${Object.keys(colors).length} houses in all; left out ${left.length}`);
  for (const l of left) console.log(`  ${l}`);
}

if (process.argv[1]?.endsWith("city-facades-pack.ts")) main();
