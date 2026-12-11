import type { Point2 } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import { WALK_Y } from "../layout/city-map-levels.ts";
import { cityStreetscape } from "../layout/city-streetscape.ts";
import { rgb, type BackdropSink, type Rgb } from "./city-backdrop-sink.ts";
import { beam, block, seedAt } from "./city-detail-parts.ts";
import { fileteado, frontFrame, type Front } from "./city-porteno-signs.ts";
import type { ExposedEdge } from "./city-backdrop-zakkyo.ts";
import type { DetailIndex } from "./city-detail-index.ts";

const timber = rgb("#6b3b25"), tar = rgb("#36271f"), moss = rgb("#14544a"), red = rgb("#a13228");
const indigo = rgb("#234b73"), chalk = rgb("#f2dfbe"), gold = rgb("#e3a23b"), sky = rgb("#7da5b7");
const laundry = [chalk, sky, red, chalk, indigo, gold], colors = [red, indigo, gold, moss];
const lamp: Rgb = [.98,.76,-3.39];

function distance([east,south]: Point2, points: readonly Point2[], nx = 0, nz = 0) {
  let nearest = Infinity;
  for (let index = 1; index < points.length; index++) {
    const [x,z] = points[index - 1]!, end = points[index]!;
    const dx = end[0] - x, dz = end[1] - z;
    const run = Math.min(1, Math.max(0, ((east - x) * dx + (south - z) * dz) / (dx * dx + dz * dz || 1)));
    const along = x + dx * run - east, across = z + dz * run - south;
    const gap = Math.hypot(along, across);
    if ((!nx && !nz) || along * nx + across * nz > .5 * gap) nearest = Math.min(gap, nearest);
  }
  return nearest;
}

const lanes = new WeakMap<CityMap, Point2[][]>();
function laneLines(map: CityMap) {
  let lines = lanes.get(map);
  if (!lines) {
    const name = cityStreetscape(map.city)?.paintedStreet;
    lines = map.ways.filter(way => name && way.name === name).map(way => way.points);
    lanes.set(map,lines);
  }
  return lines;
}

export function byCaminito(map: CityMap, point: Point2): boolean {
  return laneLines(map).some(line => distance(point,line) < 3.5);
}

export function caminitoLamp(sink: BackdropSink, index: DetailIndex, point: Point2): boolean {
  const [east, south] = point;
  if (!byCaminito(index.map, point)) return false;
  const iron = rgb("#26302d");
  block(sink,east,WALK_Y,south,.13,.32,.13,iron);
  block(sink,east,WALK_Y+.32,south,.066,1.5,.066,iron);
  for (const height of [.27,.38,1.49,1.67]) block(sink,east,WALK_Y+height,south,.102,.049,.102,iron);
  beam(sink,[east - .26,WALK_Y+1.6,south],[east + .26,WALK_Y+1.6,south],.033,iron);
  for (const arm of [-1,0,1]) {
    const x = east + arm * .26, level = WALK_Y + (arm ? 1.68 : 1.9);
    block(sink,x,level - .09,south,.032,.09,.032,iron);
    block(sink,x,level,south,.133,.22,.133,lamp);
    for (const side of [-.064,.064]) for (const depth of [-.064,.064]) block(sink,x+side,level,south+depth,.016,.22,.016,iron);
    block(sink,x,level+.22,south,.2,.04,.2,iron);
    block(sink,x,level+.26,south,.104,.055,.104,iron);
  }
  return true;
}

export function galleryEdges(index: DetailIndex, building: MapBuilding) {
  const lines = laneLines(index.map);
  const ring = building.rings[0]!, edges: (ExposedEdge & {gap:number})[] = [];
  for (const [slot,a] of ring.entries()) {
    const b = ring[(slot + 1) % ring.length]!, dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx,dz);
    if (length < 1.12) continue;
    const mid: Point2 = [a[0] + dx / 2,a[1] + dz / 2], nx = dz / length, nz = -dx / length;
    const gap = Math.min(...lines.map(line => distance(mid,line,nx,nz)));
    if (gap > 5 || index.inBuilding(mid[0] + nx * .24, mid[1] + nz * .24)) continue;
    edges.push({index:slot,a,b,length,gap});
  }
  return edges.sort((left,right) => right.length - left.length);
}

function washing(sink: BackdropSink, {at,length}: Front, rail: number, seed: number) {
  const width = Math.min(3.1, length - .26), start = (length - width) / 2;
  const cord = (t: number) => at(start + width * t,.48,rail + .97 - .12 * Math.sin(Math.PI * t));
  for (let item = 0; item < 6; item++) {
    const left = item / 6, right = (item + 1) / 6;
    beam(sink,cord(left),cord(right),.011,tar);
    if ((seed + item) % 4 === 0) continue;
    const color = laundry[(seed + item) % laundry.length]!;
    const bottom = (fraction: number) => at(start + width * fraction,.53 + .06 * Math.sin(item),rail + .51 + .065 * Math.cos(item));
    sink.quad(cord(left + .015),cord(right - .012),bottom(right - .014),bottom(left + .018),color);
  }
}

function balcony(sink: BackdropSink, front: Front, seed: number, stair: boolean, top: number) {
  const {at,yaw,length} = front, level = WALK_Y + 1.07, depth = .57, paint = colors[seed % 4]!;
  const end = stair ? length - 1.98 : length - .08;
  block(sink,...at(end / 2,depth / 2,level - .075),end,.09,depth,timber,yaw);
  for (const y of [.045,.32,.41]) beam(sink,at(.06,depth,level + y),at(end,depth,level + y),.038,paint);
  for (let run = .08; run < end; run += .084)
    beam(sink,at(run,depth,level + .035),at(run,depth,level + .4),.02,seed % 3 ? chalk : moss);
  for (let run = .07; run <= end; run += 1.16) {
    const height = Math.min(level + .99,top - .067);
    beam(sink,at(run,depth,WALK_Y),at(run,depth,height),.052,timber);
    beam(sink,at(run,.02,level - .46),at(run,depth,level - .075),.052,tar);
    beam(sink,at(run,depth,height),at(run,.015,height + .08),.035,tar);
  }
  if (top > level + .94) {
    sink.quad(at(.03,.01,level+.98),at(end,.01,level+.98),at(end,.69,level+.91),at(.03,.69,level+.91),moss);
    if (!stair && length > 2.4 && seed % 3) washing(sink,front,level,seed);
  }
  if (!stair) return;
  for (let step = 0; step < 15; step++) {
    const run = end + .126 * (step + .5), y = level - (step + 1) * 1.07 / 15;
    block(sink,...at(run,.32,y),.135,.038,.5,timber,yaw);
    if (step % 2 === 0) beam(sink,at(run,.56,y),at(run,.56,y + .42),.023,moss);
  }
  for (const out of [.08,.56]) {
    beam(sink,at(end,out,level - .08),at(end + 1.89,out,WALK_Y),.063,tar);
    beam(sink,at(end,out,level + .4),at(end + 1.89,out,WALK_Y + .4),.044,moss);
  }
}

function mural(sink: BackdropSink, {at}: Front, centre: number, base: number) {
  const point = (x: number,y: number,depth = .055) => at(centre + x,depth,base + y);
  sink.quad(point(-.52,0),point(.52,0),point(.52,.98),point(-.52,.98),gold);
  const shape = (paint: Rgb, depth: number, ...pairs: Point2[]) => {
    const points = pairs.map(([x,y]) => point(x,y,.055 + (depth - .055) * 5));
    for (let index = 2; index < points.length; index++)
      sink.triangle(points[0]!, points[index - 1]!, points[index]!, paint);
  };
  shape(tar,.059,[-.11,.82],[-.29,.71],[-.18,.39],[-.03,.43],[.06,.7]);
  shape(tar,.06,[-.18,.42],[-.37,.05],[-.29,.05],[-.06,.33],[.22,.04],[.32,.04],[-.03,.47]);
  shape(tar,.06,[-.19,.88],[-.11,.73],[.01,.79],[-.07,.92]);
  shape(tar,.061,[-.26,.84],[.05,.86],[.02,.9]);
  shape(red,.063,[.12,.74],[-.05,.45],[-.23,.17],[.4,.32],[.19,.5],[.23,.7]);
  shape(tar,.064,[.11,.84],[.04,.76],[.17,.68],[.28,.75],[.23,.83]);
  shape(tar,.064,[.12,.58],[.45,.81],[.4,.84],[.16,.65],[-.11,.7]);
  shape(red,.065,[.25,.42],[.46,.17],[.43,.13],[.16,.31]);
}

function easel(sink: BackdropSink, {at,yaw}: Front, run: number, seed: number) {
  if (seed % 2) {
    // Sloping display racks of small mounted prints.
    const spot = (x: number,y: number,depth: number) => at(run+x,.8-y*.33+depth,WALK_Y+y);
    for (const x of [-.235,.235]) {
      beam(sink,spot(x,0,0),spot(x,.9,0),.03,timber);
      beam(sink,spot(x,0,-.55),spot(x,.9,0),.03,timber);
    }
    const print = (x: number, y: number, w: number, h: number, d: number, paint: Rgb) =>
      sink.quad(spot(x,y,d),spot(x+w,y,d),spot(x+w,y+h,d),spot(x,y+h,d),paint);
    print(-.23,.09,.46,.81,0,chalk);
    for (let row = 0; row < 5; row++) for (let col = 0; col < 3; col++) {
      const x = -.214 + col * .15, y = .117 + row * .155, sample = seedAt(run + col,row,seed);
      print(x,y,.13,.13,.008,sample % 2 ? sky : indigo);
      print(x,y,.13,.083,.012,colors[sample % 4]!);
      print(x+.06,y,.056,.052,.016,colors[(sample + 1) % 4]!);
    }
    return;
  }
  for (const side of [-1,1]) {
    beam(sink,at(run + side * .17,.72,WALK_Y),at(run + side * .09,.55,WALK_Y+.64),.024,timber);
  }
  beam(sink,at(run,.34,WALK_Y),at(run,.55,WALK_Y+.61),.025,timber);
  block(sink,...at(run,.66,WALK_Y + .18),.48,.38,.04,tar,yaw);
  block(sink,...at(run,.688,WALK_Y + .2),.44,.34,.02,sky,yaw);
  for (let panel=0; panel<4; panel++) {
    const x = run - .165 + panel * .11, height = .14 + ((seed + panel) % 3) * .05;
    block(sink,...at(x,.704,WALK_Y + .22),.108,height,.012,colors[(seed + panel) % 4]!,yaw);
    block(sink,...at(x,.714,WALK_Y + .26),.05,.065,.01,tar,yaw);
  }
}

export function drawCaminito(sink: BackdropSink, index: DetailIndex, building: MapBuilding, eave: number) {
  for (const [part,edge] of galleryEdges(index,building).slice(0,2).entries()) {
    const front = frontFrame(edge), {at,yaw,length} = front;
    const seed = seedAt(...edge.a), top = eave - .045;
    if (top < WALK_Y + .5) continue;
    const storey = top - WALK_Y > 2.02 && edge.gap > 1.1 && length > 1.9;
    const stair = storey && length > 4.1 && seed % 3 !== 2;
    if (storey) balcony(sink,front,seed,stair,top);
    block(sink,...at(length / 2,.055,top),length,.049,.12,tar,yaw);
    block(sink,...at(.07,.041,WALK_Y),.067,top - WALK_Y,.067,moss,yaw);
    if (!part && length > 2.5) {
      const out = storey ? .603 : .11, height = Math.min(WALK_Y + .81,top - .32);
      const text = building.name?.includes("Cachafaz") ? "CACHAFAZ" : ["TANGO","LA BOCA","ARTE","CAMINITO"][(seed >>> 4) % 4]!;
      const width = Math.min(length - (stair ? 2 : 0),2.48);
      fileteado(sink,front,text,height,width,[moss,indigo,red][seed % 3],(length - (stair ? 2 : 0)) / 2,out);
      if (edge.gap > 1.68) {
        easel(sink,front,.66,seed);
        if (length > 3.2) easel(sink,front,1.21,seed + 1);
      }
    }
    if (length > 1.35 && top > WALK_Y + 1.1 && (length < 2.5 || seed % 3 === 0))
      mural(sink,front,Math.min(1.05,length / 2),WALK_Y + .07);
    if (top > WALK_Y + 1.14) {
      const level = Math.min(top - .08,WALK_Y + 1.32);
      beam(sink,at(.24,0,level), at(.24,.35,level),.026,tar);
      block(sink,...at(.24,.35,level - .17),.095,.14,.095,lamp,yaw);
      block(sink,...at(.24,.35,level - .04),.17,.045,.17,tar,yaw);
    }
  }
}
