// Building-site dressing for the unfinished Central Baths (IX.4.5). Mau 1899 ch. XXIX (pp. 208 to 211) attests the
// remains of the demolished houses in the palaestra, the mason's wall round the old impluvium with its feed pipe and the
// stylobate laid on one side. Everything else here (scaffolds, brick and tile stacks, mortar troughs, a lime pit, timber,
// column drums, a lifting frame, a workers' lean-to) is [reconstructed]: the kind of kit a Roman building site used, with
// no source naming it for this building.
import { inFootprint, type CitySolids, type FloorFixtures, type Point2 } from "../../../shared/layout/index.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { rectPoint, type OrientedRect, type Ring } from "./pompeii-bath-hall-kit.ts";
import { localAt, type WorkBridge } from "./pompeii-work-leisure-kit.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";

export interface SiteContext {
  readonly pit: { readonly at: Point2; readonly yaw: number; readonly longM: number; readonly shortM: number };
  readonly impluvium: Point2;
  readonly palaestra: Ring;
  readonly sundial: Point2;
  /** Centre of the bath suite, used to put the stylobate on the side of the palaestra farthest from it. */
  readonly suite: Point2;
}

/** Deterministic points inside `ring`, each at least `minGapM` from the others and from `avoid` (map units, metres). */
function scatter(ring: Ring, count: number, seed: number, minGapM: number, avoid: readonly (readonly [Point2, number])[]): Point2[] {
  let s = seed;
  const next = (): number => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const out: Point2[] = [];
  for (let tries = 0; tries < 4000 && out.length < count; tries++) {
    const p: Point2 = [x0 + next() * (x1 - x0), z0 + next() * (z1 - z0)];
    const inside = [[1.4, 0], [-1.4, 0], [0, 1.4], [0, -1.4]].every(([dx, dz]) => inFootprint([p[0] + dx! / M, p[1] + dz! / M], [ring]));
    if (!inside) continue;
    const far = (q: Point2, r: number): boolean => Math.hypot(p[0] - q[0], p[1] - q[1]) * M > r;
    if (out.every((q) => far(q, minGapM)) && avoid.every(([q, r]) => far(q, r))) out.push(p);
  }
  return out;
}

/** First stretch of the palaestra edge farthest from the suite, pulled 1.6 m inside the outline. */
export function stylobateLine(ring: Ring, suite: Point2): [Point2, Point2] {
  const c: Point2 = [ring.reduce((t, p) => t + p[0], 0) / ring.length, ring.reduce((t, p) => t + p[1], 0) / ring.length];
  let best: { p: Point2; q: Point2; d: number } | undefined;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!, q = ring[(i + 1) % ring.length]!;
    if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 8) continue;
    const d = Math.hypot((p[0] + q[0]) / 2 - suite[0], (p[1] + q[1]) / 2 - suite[1]);
    if (!best || d > best.d) best = { p, q, d };
  }
  const { p, q } = best!;
  const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
  let nx = -dz / len, nz = dx / len;
  if (((p[0] + q[0]) / 2 - c[0]) * nx + ((p[1] + q[1]) / 2 - c[1]) * nz > 0) { nx = -nx; nz = -nz; }
  const k = 1.6 / M;
  return [[p[0] + dx * 0.1 + nx * k, p[1] + dz * 0.1 + nz * k], [p[0] + dx * 0.5 + nx * k, p[1] + dz * 0.5 + nz * k]];
}

/** [reconstructed] Scaffold bays (pairs of poles, ledgers and a plank deck) along the palaestra face of a bath room. */
export function drawScaffold(br: WorkBridge, m: CitySolids, r: OrientedRect, palaestra: Ring): void {
  const sign = inFootprint(rectPoint(r, 0, (r.shortM / 2 + 1.6)), [palaestra]) ? 1 : -1;
  const bays = Math.max(2, Math.floor(r.longM / 2.8));
  for (let i = 0; i <= bays; i++) {
    const u = -r.longM / 2 + 0.6 + (i * (r.longM - 1.2)) / bays;
    for (const dv of [1.0, 1.9]) br.box(m, ...rectPoint(r, u, sign * (r.shortM / 2 + dv)), 0.12, 4.0, 0.12, r.yaw, C.timber, 0.02);
  }
  for (const [dv, y] of [[1.0, 1.4], [1.9, 1.4], [1.0, 2.8], [1.9, 2.8]] as const) {
    br.box(m, ...rectPoint(r, 0, sign * (r.shortM / 2 + dv)), r.longM - 1.0, 0.1, 0.12, r.yaw, C.timber, y);
  }
  br.box(m, ...rectPoint(r, 0, sign * (r.shortM / 2 + 1.45)), r.longM - 1.0, 0.06, 1.0, r.yaw, C.wood, 2.8);
}

export function drawSiteClutter(br: WorkBridge, m: CitySolids, labels: FloorFixtures["labels"], ctx: SiteContext): void {
  const avoid: (readonly [Point2, number])[] = [[ctx.pit.at, ctx.pit.longM / 2 + 1.5], [ctx.impluvium, 3]];
  // [attested] Walls and rubble of the houses pulled down for the palaestra, not yet carted away.
  const rubble = scatter(ctx.palaestra, 9, 17, 6, avoid);
  rubble.forEach(([x, z], i) => {
    br.lathe(m, x, z, [[1.7, 0.02], [1.2, 0.35], [0.6, 0.62], [0.0, 0.7]], 9, i % 3 === 0 ? C.tuffDark : C.tuff);
    if (i % 2 === 0) br.box(m, x, z, 2.6 + (i % 3) * 0.7, 0.8, 0.5, 0.6 * i, C.tuff, 0.02);
  });
  // [attested] The low wall the masons built round the old impluvium, with the feed pipe running into it.
  const [ix, iz] = ctx.impluvium;
  for (const [du, dv, len, yaw] of [[0, -1.3, 2.8, 0], [0, 1.3, 2.8, 0], [-1.4, 0, 2.6, Math.PI / 2], [1.4, 0, 2.6, Math.PI / 2]] as const) {
    const [x, z] = localAt(ix, iz, 0, du, dv);
    br.box(m, x, z, len, 0.9, 0.4, yaw, C.brick, 0.02);
  }
  br.box(m, ix, iz, 2.2, 0.05, 2.2, 0, C.water, 0.1);
  const [px, pz] = localAt(ix, iz, 0, -3.6, 0);
  br.box(m, px, pz, 4.4, 0.1, 0.12, 0, "#746756", 0.9);
  labels.push({ name: "Mason's Wall round the Old Impluvium (feed pipe)", at: br.pt([ix, iz], 1.6) });
  // [attested] The stylobate laid ready for the colonnade along the first stretch of one side (which side is reconstructed).
  const [sa, sb] = stylobateLine(ctx.palaestra, ctx.suite);
  br.wallRun(m, sa, sb, 0.4, 0.8, C.travertine, 0.02);
  labels.push({ name: "Stylobate Ready for the Colonnade", at: br.pt(sa, 1.2) });
  // [reconstructed] Material yard and equipment between the palaestra and the bath rooms.
  const yard = scatter(ctx.palaestra, 22, 91, 3.6, [...avoid, ...rubble.map((p): readonly [Point2, number] => [p, 3.4])]);
  yard.forEach(([x, z], i) => {
    switch (i % 7) {
      case 0: for (let k = 0; k < 3; k++) br.box(m, x, z, 1.3, 0.28, 0.6, 0.3, C.brick, 0.02 + k * 0.3); break;
      case 1: br.box(m, x, z, 1.5, 0.5, 0.8, 0.2, C.timber, 0.02); br.box(m, x, z, 1.3, 0.06, 0.6, 0.2, C.marble, 0.5); break;
      case 2: for (let k = 0; k < 3; k++) br.lathe(m, ...localAt(x, z, 0, k * 0.95, 0), [[0.4, 0.02], [0.4, 0.7], [0, 0.7]], 10, C.marble); break;
      case 3: for (let k = 0; k < 4; k++) br.box(m, x, z, 1.6, 0.14, 0.9, 0.1, C.terracotta, 0.02 + k * 0.14); break;
      case 4: for (let k = 0; k < 4; k++) br.box(m, ...localAt(x, z, 0, 0, (k - 1.5) * 0.3), 2.2, 0.26, 0.26, 0.4, C.wood, 0.02 + (k % 2) * 0.26); break;
      case 5: br.box(m, x, z, 2.4, 0.04, 1.4, 0.2, C.marble, 0.02); br.box(m, x, z, 2.1, 0.5, 1.1, 0.2, C.travertine, 0.06); break;
      default: for (const du of [-0.7, 0.7]) br.box(m, ...localAt(x, z, 0.4, du, 0), 0.12, 2.6, 0.12, 0.4, C.timber, 0.02);
        br.box(m, x, z, 1.6, 0.12, 0.12, 0.4, C.timber, 2.4);
    }
  });
  if (yard[0]) labels.push({ name: "Building Materials (reconstructed)", at: br.pt(yard[0], 1.4) });
  // [reconstructed] Scaffold bays along the palaestra face of the suite, and a timber lifting frame.
  const lift = yard.find(([x, z]) => Math.hypot(x - ix, z - iz) > 9);
  if (lift) {
    const [x, z] = lift;
    for (const dv of [-1.3, 1.3]) br.box(m, ...localAt(x, z, 0.3, 0, dv), 0.2, 4.2, 0.2, 0.3, C.timber, 0.02);
    br.box(m, x, z, 0.16, 0.16, 3.0, 0.3, C.timber, 4.1);
    br.box(m, x, z, 0.4, 0.5, 0.3, 0.3, C.bronze, 3.5);
    labels.push({ name: "Timber Lifting Frame (reconstructed)", at: br.pt([x, z], 4.6) });
  }
  br.box(m, ctx.sundial[0], ctx.sundial[1], 1.8, 0.7, 1.8, -0.6, C.travertine, 0.02);
  labels.push({ name: "Sundial Foundation", at: br.pt(ctx.sundial, 1.2) });
}
