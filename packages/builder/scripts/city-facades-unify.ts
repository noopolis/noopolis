// Unifies split 3D BAG building front segments (e.g. stepped bay windows and 1.0-2.5 m front jogs)
// into a single seamless street/canal front span so narrow steps never drop out as black slabs.
import { CITY_UNIT } from "@noopolis/model";
import { GROUND_Y } from "../src/worlds/engines/street/layout/city-map-levels.ts";
import { heightAt } from "../src/worlds/engines/street/three/city-backdrop-roof-line.ts";
import { dressedShells, type Shell } from "../src/worlds/engines/street/three/city-backdrop-buildings.ts";
import { ringArea } from "../src/worlds/shared/layout/index.ts";
import type { TargetFrontEdge } from "./city-facades-analyze.ts";

export interface MemberEdgeSlice {
  readonly edgeIndex: number;
  readonly flip: boolean;
  readonly uFrac0: number;
  readonly uFrac1: number;
  readonly isJog: boolean;
}

export interface UnifiedFrontTarget extends TargetFrontEdge {
  readonly members: readonly MemberEdgeSlice[];
}

export interface PanoSightPoint {
  readonly cx: number;
  readonly cz: number;
  readonly surface: "W" | "L";
}

interface RawExposedEdge {
  readonly edgeIndex: number;
  readonly a: readonly [number, number];
  readonly c: readonly [number, number];
  readonly outX: number;
  readonly outZ: number;
  readonly widthM: number;
  readonly mx: number;
  readonly mz: number;
  readonly bestCos: number;
}

/** Collects unified street/canal front targets for all dressed shells, closing stepped-bay gaps across the canal belt. */
export function collectUnifiedFronts(
  drawn: readonly Shell[],
  party: ReturnType<typeof dressedShells>["party"],
  panos: readonly PanoSightPoint[],
  hasLineOfSight: (mx: number, mz: number, outX: number, outZ: number, px: number, pz: number, selfIdx: number) => boolean,
): UnifiedFrontTarget[] {
  const targets: UnifiedFrontTarget[] = [];

  for (const s of drawn) {
    const ring = s.building.rings[0] ?? [];
    if (ring.length < 3) continue;
    const ccw = ringArea(ring) > 0;

    // 1. Gather ALL exposed edges >= 0.45 m (including narrow 1.0-2.5 m stepped bay segments and jogs)
    const exposed: RawExposedEdge[] = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!, c = ring[(i + 1) % ring.length]!;
      const dx = c[0] - a[0], dz = c[1] - a[1], lenU = Math.hypot(dx, dz);
      const widthM = lenU * CITY_UNIT;
      if (widthM < 0.45) continue;
      let exposedFrac = 0;
      for (const st of party.stretches(s, a, c, (nb, at) => heightAt(nb, at[0], at[1]), s.group)) {
        if (!st.neighbour && !st.twin) exposedFrac += st.to - st.from;
      }
      if (exposedFrac < 0.50) continue;
      const outX = (ccw ? dz : -dz) / lenU, outZ = (ccw ? -dx : dx) / lenU;
      const mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2;

      let bestCos = -1;
      for (const p of panos) {
        const vx = (p.cx - mx) * CITY_UNIT, vz = (p.cz - mz) * CITY_UNIT;
        const dist = Math.hypot(vx, vz);
        if (dist < 2.2 || dist > (p.surface === "W" ? 42 : 18)) continue;
        const cos = (vx * outX + vz * outZ) / dist;
        if (cos > bestCos && cos > 0.55 && hasLineOfSight(mx, mz, outX, outZ, p.cx, p.cz, s.building.index)) {
          bestCos = cos;
        }
      }
      exposed.push({ edgeIndex: i, a, c, outX, outZ, widthM, mx, mz, bestCos });
    }

    // 2. Cluster co-facing front edges (within 32 deg & within 2.4 m depth) into unified front planes
    const used = new Set<number>();
    const byWidth = [...exposed].filter((e) => e.bestCos >= 0.60).sort((x, y) => y.widthM - x.widthM);

    for (const seed of byWidth) {
      if (used.has(seed.edgeIndex)) continue;
      const nX = seed.outX, nZ = seed.outZ;
      const seedDepth = (seed.mx * nX + seed.mz * nZ) * CITY_UNIT;

      const group: RawExposedEdge[] = [seed];
      used.add(seed.edgeIndex);
      for (const cand of exposed) {
        if (used.has(cand.edgeIndex) || cand.bestCos < 0.55) continue;
        const dot = cand.outX * nX + cand.outZ * nZ;
        if (dot < 0.84) continue; // > 32 deg apart -> separate facade (e.g. corner house)
        const depthM = (cand.mx * nX + cand.mz * nZ) * CITY_UNIT;
        if (Math.abs(depthM - seedDepth) > 2.4) continue;
        group.push(cand);
        used.add(cand.edgeIndex);
      }

      // Compute weighted outward normal + unified [leftPt, rightPt] span across all front group vertices
      let wnX = 0, wnZ = 0;
      for (const g of group) { wnX += g.outX * g.widthM; wnZ += g.outZ * g.widthM; }
      const wnL = Math.hypot(wnX, wnZ) || 1;
      const outX = wnX / wnL, outZ = wnZ / wnL;
      const rx = outZ, rz = -outX;

      let minS = Infinity, maxS = -Infinity, maxD = -Infinity;
      for (const g of group) {
        for (const pt of [g.a, g.c]) {
          const sCoord = pt[0] * rx + pt[1] * rz;
          const dCoord = pt[0] * outX + pt[1] * outZ;
          if (sCoord < minS) minS = sCoord;
          if (sCoord > maxS) maxS = sCoord;
          if (dCoord > maxD) maxD = dCoord;
        }
      }
      const totalWidthM = (maxS - minS) * CITY_UNIT;
      if (totalWidthM < 2.6) continue;

      // Also capture short perpendicular bay-window return jogs (<= 2.2 m) connecting vertices inside this front span
      const jogs: RawExposedEdge[] = [];
      for (const cand of exposed) {
        if (used.has(cand.edgeIndex) || cand.widthM > 2.2) continue;
        const dot = Math.abs(cand.outX * outX + cand.outZ * outZ);
        if (dot > 0.45) continue; // must be roughly perpendicular return jog
        const sa = cand.a[0] * rx + cand.a[1] * rz, sc = cand.c[0] * rx + cand.c[1] * rz;
        const da = cand.a[0] * outX + cand.a[1] * outZ, dc = cand.c[0] * outX + cand.c[1] * outZ;
        const inSpan = Math.min(sa, sc) >= minS - 0.15 && Math.max(sa, sc) <= maxS + 0.15;
        const nearFront = Math.min(da, dc) >= maxD - 2.5 / CITY_UNIT;
        if (inSpan && nearFront) {
          jogs.push(cand);
          used.add(cand.edgeIndex);
        }
      }

      const leftPt: readonly [number, number] = [rx * minS + outX * maxD, rz * minS + outZ * maxD];
      const rightPt: readonly [number, number] = [rx * maxS + outX * maxD, rz * maxS + outZ * maxD];
      const spanU = Math.max(1e-4, maxS - minS);

      const members: MemberEdgeSlice[] = [];
      for (const g of group) {
        const sa = (g.a[0] * rx + g.a[1] * rz - minS) / spanU;
        const sc = (g.c[0] * rx + g.c[1] * rz - minS) / spanU;
        const flip = sc < sa;
        const uFrac0 = Math.max(0, Math.min(1, Math.min(sa, sc)));
        const uFrac1 = Math.max(0, Math.min(1, Math.max(sa, sc)));
        if (uFrac1 - uFrac0 < 0.01) continue;
        members.push({ edgeIndex: g.edgeIndex, flip, uFrac0, uFrac1, isJog: false });
      }
      for (const j of jogs) {
        const sm = ((j.mx * rx + j.mz * rz) - minS) / spanU;
        const half = Math.min(0.06, Math.max(0.015, (j.widthM / totalWidthM) * 0.4));
        const uFrac0 = Math.max(0, Math.min(1 - half * 2, sm - half));
        const uFrac1 = Math.min(1, uFrac0 + half * 2);
        const dx = j.c[0] - j.a[0], dz = j.c[1] - j.a[1];
        const flip = dx * j.outZ + dz * (-j.outX) < 0;
        members.push({ edgeIndex: j.edgeIndex, flip, uFrac0, uFrac1, isJog: true });
      }
      if (!members.length) continue;

      const primary = group.sort((x, y) => y.widthM - x.widthM)[0]!;
      targets.push({
        buildingIndex: s.building.index,
        edgeIndex: primary.edgeIndex,
        leftPt,
        rightPt,
        outNormal: [outX, outZ],
        flip: members[0]!.flip,
        widthM: totalWidthM,
        members,
        roofM: (t) => (heightAt(s, leftPt[0] + (rightPt[0] - leftPt[0]) * t, leftPt[1] + (rightPt[1] - leftPt[1]) * t) - GROUND_Y) * CITY_UNIT,
      });
    }
  }
  return targets;
}
