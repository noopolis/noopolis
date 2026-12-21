import type { MapBuilding } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { CITY_UNIT } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { projectOnSegment } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import { RED_DOOR, redDoorHalf, takesRedDoor, wallBay } from "../src/worlds/engines/street/layout/facade-bays.ts";
import type { WindowRoom } from "../src/worlds/engines/street/layout/city-map-window-rooms.ts";
import { roofBreaks } from "../src/worlds/engines/street/layout/city-map-roof-model.ts";
import { heightAt, type Shell } from "../src/worlds/engines/street/three/city-backdrop-buildings.ts";
import type { PartyWalls } from "../src/worlds/engines/street/three/city-backdrop-party.ts";
import { FacadeStyle, unpackFacade, type FacadeCode } from "../src/worlds/shared/three/facade-shader.ts";
import type { Point2 } from "../src/worlds/shared/layout/index.ts";
import { ground, reach, vertex, verticalSlice, type Triangle } from "./city-drift-mesh.ts";

interface Panel { triangle: Triangle; code: FacadeCode; at: number }

// Whether every corner of a wall triangle lies on one edge of a real roof piece's region.
function onRoofStep({ model }: Shell, triangle: Triangle): boolean {
  return !!model?.pieces.some(({ region }) => region?.some((a, i) => {
    const b = region[(i + 1) % region.length]!;
    return triangle.every(p => projectOnSegment(ground(p), a, b).distance < 0.0002);
  }));
}
const height = (s: Shell, p: Point2) => heightAt(s, ...p);

// The Amsterdam facade shader draws openings directly in the wall triangles. Check the actual UVs and
// packed codes, including bays straddling a party cut. An opening needs backing across its whole width.
export function inspectWalls(shell: Shell, walls: Float32Array, roof: (x: number, z: number) => number,
  party: PartyWalls<Shell>, rooms: readonly WindowRoom[]) {
  const b = shell.building;
  const panels = new Map<Point2, Panel[]>();
  let shortM = 0, throughM = 0, offWall = 0, clipped = 0, blocked = 0, missingRed = 0;
  let gapAt = "";
  const edges = b.rings.flatMap(ring => ring.map((a, i) => ({ a, end: ring[(i + 1) % ring.length]!, i, outer: ring === b.rings[0] })));
  for (let at = 0; at < walls.length; at += 30) {
    const triangle: Triangle = [vertex(walls, at), vertex(walls, at + 10), vertex(walls, at + 20)];
    const code = unpackFacade(walls[at + 9]!);
    // A very narrow panel can fit both edges at a corner. Use the closest edge
    // before comparing the shader coordinates, independent of the order of the ring.
    let edge: typeof edges[number] | undefined, nearest = 0.0002;
    // A retraced edge has two sides. The first two vertices of each facade
    // triangle advance along the edge the renderer used for this panel.
    const dx = triangle[1][0] - triangle[0][0], dz = triangle[1][2] - triangle[0][2];
    for (const candidate of edges) {
      const { a, end } = candidate;
      if ((end[0] - a[0]) * dx + (end[1] - a[1]) * dz < 0) continue;
      let error = 0;
      for (const p of triangle) {
        error = Math.max(error, projectOnSegment(ground(p), a, end).distance);
        if (error >= nearest) break;
      }
      if (error < nearest) { edge = candidate; nearest = error; }
      if (!nearest) break;
    }
    // A raised roof piece's side carries windows on its region edge, inside the footprint (raisedSide).
    if (!edge) { if (code.style && !onRoofStep(shell, triangle)) offWall++; continue; }
    const list = panels.get(edge.a) ?? [];
    list.push({ triangle, code, at });
    panels.set(edge.a, list);
    if (!code.style) continue;
    const length = Math.hypot(edge.end[0] - edge.a[0], edge.end[1] - edge.a[1]), bay = wallBay(code.style, length, shell.area);
    if (triangle.some((p, k) => {
      const along = walls[at + k * 10 + 6]!, up = walls[at + k * 10 + 7]!;
      return Math.abs(Math.hypot(p[0] - edge.a[0], p[2] - edge.a[1]) - along * bay) > 0.002 ||
        Math.abs(p[1] - shell.floor - up) > 0.002 || up > walls[at + k * 10 + 8]! + 0.002;
    })) offWall++;
  }

  for (const { a, end, outer, i } of edges) {
    const dx = end[0] - a[0], dz = end[1] - a[1], length = Math.hypot(dx, dz);
    if (length < 0.01) continue;
    const list = panels.get(a) ?? [], at = (t: number): Point2 => [a[0] + dx * t, a[1] + dz * t];
    const stretches = party.stretches(shell, a, end, height, shell.group);
    const spans = (p: Point2, accept?: (code: FacadeCode) => boolean) => {
      const out: [number, number][] = [];
      for (const panel of list) {
        if (accept && !accept(panel.code)) continue;
        const hit = verticalSlice(panel.triangle, p);
        if (hit) out.push(hit);
      }
      return out;
    };
    // Where the roof line steps along the wall. A sample right on a step reads the wall's upright end against the
    // lower roof: move it off the step, along the wall, toward the middle of its stretch.
    const steps = shell.model ? roofBreaks(shell.model, a, end).map(q => projectOnSegment(q, a, end).t) : [];
    const offStep = (t: number, middle: number): number => {
      const near = steps.find(s => Math.abs(s - t) * length < 0.003);
      return near === undefined ? t : near + Math.sign(middle - near || 1) * 0.004 / length;
    };
    for (const { from, to, neighbour, twin } of stretches) {
      // A twin is a coincident part of this same building. The other part may own the entire wall.
      if (twin) continue;
      const n = Math.ceil((to - from) * length / 0.16);
      for (let k = 0; k < n; k++) {
        const p = at(offStep(from + (to - from) * (k + 0.5) / n, (from + to) / 2));
        // The layout accepts a 0.001 unit margin at piece boundaries. A step within a few
        // millimetres of the edge is not a protruding wall. Check both sides of that margin.
        const inward = (d: number) => roof(p[0] - dz / length * d, p[1] + dx / length * d);
        const h = inward(0.0005);
        if (!Number.isFinite(h)) continue;
        const intervals = spans(p);
        const top = Math.max(-Infinity, ...intervals.map(span => span[1]));
        const poke = top - (top > h + 0.04 ? Math.max(h, inward(0.003)) : h);
        if (neighbour) intervals.push([neighbour.floor, height(neighbour, p)]);
        const gap = h - reach(intervals, shell.floor);
        if (Math.max(gap, poke) > Math.max(shortM, throughM)) gapAt = p.map(v => v.toFixed(3)).join(" ");
        shortM = Math.max(shortM, gap);
        throughM = Math.max(throughM, poke);
      }
    }
    const blockedAt = (t: number, y: number) => stretches.some(s => {
      if (t <= s.from || t >= s.to) return false;
      const peer = s.twin ?? s.neighbour;
      return peer && y > peer.floor && y < height(peer, at(t));
    });
    const seen = new Set<number>();
    for (const { code, at: start } of list) {
      if (!code.style || code.red) continue;
      const bay = wallBay(code.style, length, shell.area);
      const u = [6, 16, 26].map(n => walls[start + n]!);
      for (let col = Math.floor(Math.min(...u)); col < Math.max(...u) - 0.0001; col++) {
        if (seen.has(col)) continue;
        seen.add(col);
        const middle = (col + 0.5) * bay, shop = code.style === FacadeStyle.shop;
        // Test the common interior of a door and a house window, or the wider shopfront.
        const half = shop ? 0.42 * bay : Math.min(0.23, 0.28 * bay);
        const backing = (d: number) => spans(at(d / length), c => c.style === code.style);
        const centre = backing(middle);
        if (!centre.length) continue;
        const sides = [backing(middle - half), backing(middle + half)];
        if (blockedAt(middle / length, shell.floor + 0.8) && centre.some(([lo, hi]) => lo <= shell.floor + 0.8 && hi >= shell.floor + 0.8))
          blocked++;
        const max = reach(centre, shell.floor) - shell.floor;
        const step = code.style === FacadeStyle.works ? 1.6 : 1.3;
        for (let y = 0; y + 1.5 <= max; y = y ? y + step : 1.65) {
          const foot = shell.floor + y + (shop && !y ? 0.17 : 0.55), head = shell.floor + y + 1;
          // A shortened bay at a sloped roof is suppressed by the shader. Only count a missing
          // backing where the facade continues high enough to carry the opening.
          if (sides.some((s, j) => reach(s, foot) < head && height(shell, at((middle + (j ? half : -half)) / length)) > head + 0.5)) {
            clipped++;
            break;
          }
        }
      }
    }
    if (outer) for (const room of rooms) if (room.edge === i) {
      const valid = (code: FacadeCode) => code.red && takesRedDoor(code.style);
      const centre = (room.column + 0.5) * room.bay;
      const fits = [0, -1, 1].every(side => {
        const p = at((centre + side * redDoorHalf(room.bay) * 0.98) / length);
        return !blockedAt((centre + side * redDoorHalf(room.bay) * 0.98) / length, shell.floor + 0.8) &&
          reach(spans(p, valid), shell.floor + RED_DOOR.sill) >= shell.floor + RED_DOOR.head + 0.22;
      });
      if (!fits || projectOnSegment([room.x, room.z], a, end).distance > 0.002) missingRed++;
    }
  }
  return { shortM: shortM * CITY_UNIT, throughM: throughM * CITY_UNIT, gapAt, offWall, clipped, blocked, missingRed };
}

export const outline = (buildings: MapBuilding[], b: MapBuilding): MapBuilding | undefined =>
  b.partOf === undefined ? undefined : buildings[b.partOf];
