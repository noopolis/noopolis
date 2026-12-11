import { orbitAbout, rayOccludesPrism, type SceneCamera, type Vec3 } from "../../../shared/layout/index.ts";
import type { Backdrop, BuildingPrism, BuildingSection, TrafficInstance } from "../../../shared/three/index.ts";
import type { StreetBuilding } from "../layout/street-scene.ts";
import { footprintOf } from "./street-occluders.ts";

const duration = 300;
const ease = (t: number): number => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };
type Angle = readonly [turn: number, rise: number];
const natural: Angle = [0, 0];
export const orbitDuration = (from: Angle, to: Angle): number =>
  Math.max(duration, 800 * Math.hypot(to[0] - from[0], to[1] - from[1]));
const angles: Angle[] = [];
for (const rise of [0, .28, .55, .81]) for (const turn of [0, .52, -.52, 1.05, -1.05, 1.57, -1.57, 2.09, -2.09])
  angles.push([turn, rise]);
angles.sort((a, b) => cost(a) - cost(b));
function cost([turn, rise]: Angle): number { return Math.abs(turn) + 1.8 * rise; }

function blocks(b: BuildingPrism, p: Vec3, view: SceneCamera, top: number, pad: number): boolean {
  const dist = (top - p[1]) / view.front[1], x = p[0] + view.front[0] * dist, z = p[2] + view.front[2] * dist;
  const [l, r, n, f] = b.box;
  return Math.max(p[0], x) >= l - pad && Math.min(p[0], x) <= r + pad &&
    Math.max(p[2], z) >= n - pad && Math.min(p[2], z) <= f + pad &&
    rayOccludesPrism(p, b.floor, top, b.ring, view, pad);
}

// Leave room for a neighbour's head and their next few steps as the camera turns.
export function groupZoom(view: SceneCamera, pivot: Vec3, people: readonly Vec3[]): number {
  const centre = view.project(pivot);
  let zoom = 1;
  for (const point of people) {
    const p = view.project(point), dx = p.x - centre.x, dy = p.y - centre.y;
    if (dx) zoom = Math.min(zoom, (dx < 0 ? centre.x - view.w * .08 : view.w * .92 - centre.x) / Math.abs(dx));
    if (dy) zoom = Math.min(zoom, (dy < 0 ? centre.y - view.h * .18 : view.h * .86 - centre.y) / Math.abs(dy));
  }
  return Math.max(.58, zoom);
}

// Keep the people in the original composition on screen. Prefer a clear shot, then a shot where
// cutting to the first ceiling clears everyone. Keep the current angle whenever it still works.
export function followAngle(view: SceneCamera, pivot: Vec3, people: readonly Vec3[], near: readonly BuildingPrism[], current: Angle, covered: (x: number, y: number) => boolean = () => false) {
  // An upward ray cannot reach a short house across the district at any candidate bearing.
  const slope = Math.hypot(view.front[0], view.front[2]) / view.front[1];
  const targets = people.map(p => ({ p, houses: near.filter(b => {
    const [l, r, n, f] = b.box, reach = (b.top - p[1]) * slope + .5;
    return reach > 0 && p[0] >= l - reach && p[0] <= r + reach && p[2] >= n - reach && p[2] <= f + reach;
  }) }));
  function shot(angle: Angle) {
    const orbit = orbitAbout(view, pivot, ...angle);
    const zoom = Math.min(angle[0] || angle[1] ? .78 : 1, groupZoom(orbit, pivot, people));
    const camera = zoom < 1 ? orbitAbout(view, pivot, ...angle, zoom) : orbit;
    const hits = new Set<BuildingPrism>();
    let obscured = 0, behindCap = 0, outside = 0, subjectHidden = 0;
    for (const { p, houses } of targets) {
      const { x, y } = camera.project(p);
      if (x < 0 || y < 0 || x >= view.w || y >= view.h || covered(x, y)) outside++;
      let hidden = false, low = false;
      for (const b of houses) {
        if (!blocks(b, p, camera, b.top, .21)) continue;
        hits.add(b);
        hidden = true;
        low ||= b.ceiling >= b.floor && blocks(b, p, camera, Math.min(b.top, b.ceiling), .18);
      }
      if (hidden) obscured += p === pivot ? 3 : 1;
      if (low) { behindCap++; if (p === pivot) subjectHidden++; }
    }
    return { angle, hits, zoom, score: subjectHidden * 100000 + behindCap * 1000 + outside * 200 + obscured * 50 + hits.size };
  }
  let best = shot(current);
  const candidates = current === natural || !best.score ? angles : [...angles].sort((a, b) =>
    cost([a[0] - current[0], Math.abs(a[1] - current[1])]) - cost([b[0] - current[0], Math.abs(b[1] - current[1])]));
  for (const angle of candidates) {
    if (!best.score) break;
    if (angle[1] && Math.asin(view.front[1]) + angle[1] > 1.03) continue;
    const trial = shot(angle);
    if (trial.score < best.score) best = trial;
  }
  return best;
}

interface MovingCut { building: BuildingPrism; from: number; to: number; start: number; lastHit: number }
const heightAt = (c: MovingCut, now: number): number => now - c.start >= duration ? c.to : c.from + (c.to - c.from) * ease((now - c.start) / duration);

export class FollowCuts {
  private active = new Map<string | number, MovingCut>();
  update(hits: ReadonlySet<BuildingPrism>, now: number) {
    for (const b of hits) {
      const top = b.whole?.top ?? b.top, key = b.whole?.key ?? b.key;
      if (top <= b.ceiling) continue;
      const cut = this.active.get(key);
      if (!cut || cut.to !== b.ceiling) {
        this.active.set(key, { building: b, from: cut ? heightAt(cut, now) : top, to: b.ceiling, start: now, lastHit: now });
      } else { cut.lastHit = now; cut.building = b; }
    }
    const sections: BuildingSection[] = [];
    let moving = false;
    for (const [key, c] of this.active) {
      const top = c.building.whole?.top ?? c.building.top;
      if (now - c.lastHit > 240 && c.to !== top) {
        c.from = heightAt(c, now); c.start = now; c.to = top;
      }
      const height = heightAt(c, now);
      if (height === top && c.to === height) this.active.delete(key);
      else {
        sections.push({ building: c.building, height });
        moving ||= now - c.start < duration || !hits.has(c.building);
      }
    }
    return { sections, moving };
  }
}

function societyPrisms(buildings: ReadonlyMap<string, StreetBuilding>): BuildingPrism[] {
  return [...buildings.values()].filter(b => b.kind !== "park" && b.shell.end > b.shell.first).map(b => {
    const ring = footprintOf(b), xs = ring.map(p => p[0]), zs = ring.map(p => p[1]);
    const { base, height, first, end } = b.shell, top = base + height;
    return { key: b.id, ring, floor: base, top, ceiling: Math.min(top, b.frame?.levels[1] ?? base + 1.25),
      span: [first, end], box: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] };
  });
}

export function followFraming(buildings: ReadonlyMap<string, StreetBuilding>, backdrop: Backdrop | undefined, pane: HTMLElement) {
  const society = societyPrisms(buildings);
  let neighborhood: BuildingPrism[] = [], origin: Vec3 | undefined, previousOpen: string | null | undefined;
  let from = natural, goal = natural, started = 0, travel = duration, checked = -Infinity, hits = new Set<BuildingPrism>(), goalHits = new Set<BuildingPrism>();
  const companions = new Map<string, { at: Vec3; ahead?: Vec3 | undefined; seen: number }>();
  let cuts = new FollowCuts(), zoom = 1, wantedZoom = 1, lastDraw = 0;
  return (base: SceneCamera, pivot: Vec3 | undefined, traffic: readonly TrafficInstance[], opened?: string | null) => {
    if (!pivot || base.perspective || base.front[1] > .99 || base.scale < 12) {
      if (origin) { origin = undefined; checked = -Infinity; from = goal = natural; hits.clear(); goalHits.clear(); companions.clear(); cuts = new FollowCuts(); zoom = wantedZoom = 1; }
      return { view: base, sections: [], moving: false };
    }
    const now = performance.now(), [x,,z] = pivot;
    if (!origin || opened !== previousOpen || Math.hypot(x - origin[0], z - origin[2]) > 8) {
      const reach = 120, box = [x - reach, x + reach, z - reach, z + reach] as const;
      const inside = new Set(opened ? backdrop?.buildingsOf(opened) : []);
      neighborhood = [...society.filter(b => b.key !== opened && b.box[0] <= box[1] && b.box[1] >= box[0] &&
        b.box[2] <= box[3] && b.box[3] >= box[2]), ...(backdrop?.nearbyBuildings?.(box) ?? []).filter(b => !inside.has(Number(b.key)))];
      origin = pivot; previousOpen = opened; checked = -Infinity;
    }
    const progress = ease((now - started) / travel);
    const angle: Angle = [from[0] + (goal[0] - from[0]) * progress, from[1] + (goal[1] - from[1]) * progress];
    const elapsed = now - lastDraw;
    lastDraw = now;
    zoom += (wantedZoom - zoom) * (1 - Math.exp(-elapsed / (wantedZoom < zoom ? 100 : 400)));
    const view = orbitAbout(base, pivot, ...angle, zoom);
    if (now - checked >= 100) {
      const bounds = pane.getBoundingClientRect();
      const hud = pane.closest(".map-panel")?.querySelector(".world-hud")?.getBoundingClientRect();
      const covered = (x: number, y: number): boolean => !!hud && x + bounds.left < hud.right + 8 &&
        x + bounds.left > hud.left - 8 && y + bounds.top > hud.top && y + bounds.top < hud.bottom + base.scale * .85;
      const inFrame = (p: { x: number; y: number }): boolean =>
        p.x >= 0 && p.x < base.w && p.y >= 0 && p.y < base.h && !covered(p.x, p.y);
      const people: Vec3[] = [pivot];
      const foreground = new Set(neighborhood.filter(b => blocks(b, pivot, base, b.top, 1)));
      for (const person of traffic) {
        if (person.underground || person.model !== "robot") continue;
        const [px = 0, py = 0, pz = 0] = person.at;
        const foot: Vec3 = [px, py + .12 * person.scale, pz];
        // An unrelated house can contain many off-camera residents. Only carry people already
        // visible or sharing the followed walker’s foreground obstruction into the composition.
        if (!inFrame(base.project(foot))) continue;
        const previous = companions.get(person.id);
        const visible = !!previous || !neighborhood.some(b => !foreground.has(b) && blocks(b, foot, base, b.top, .05));
        if (visible) {
          const dx = px - (previous?.at[0] ?? px), dz = pz - (previous?.at[2] ?? pz);
          const distance = Math.hypot(dx, dz);
          const lead = previous && distance > .005 ? Math.min(1.7 / distance, 350 / Math.max(1, now - previous.seen)) : 0;
          companions.set(person.id, { at: foot, ahead: lead ? [px + dx * lead, foot[1], pz + dz * lead] : undefined, seen: now });
        }
      }
      for (const [id, person] of companions) {
        if (now - person.seen > 750) companions.delete(id);
        else {
          people.push(person.at);
          if (person.ahead) people.push(person.ahead);
        }
      }
      if (progress === 1 || from === goal) {
        const shot = followAngle(base, pivot, people, neighborhood, goal, covered);
        goalHits = shot.hits;
        if (shot.angle !== goal) { from = angle; goal = shot.angle; started = now; travel = orbitDuration(from, goal); }
      }
      hits = new Set(goalHits);
      // The new bearing is chosen first. If a wall still crosses the glide, start lowering
      // it early enough to clear the walking group when they reach it.
      if (now - started > 100 && now - started < travel) for (const building of neighborhood) {
        if (people.some(p => blocks(building, p, view, building.top, .21))) hits.add(building);
      }
      wantedZoom = Math.min(goal[0] || goal[1] ? .78 : 1, groupZoom(orbitAbout(base, pivot, ...angle), pivot, people));
      checked = now;
    }
    const { sections, moving } = cuts.update(hits, now);
    return { view, sections, moving: moving || now - started < travel || Math.abs(zoom - wantedZoom) > .002 };
  };
}
