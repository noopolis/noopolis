// Reusable shop fittings in local metres. The shell carries the silhouette and street detail adds the fittings.
import { illuminated, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import type { Point3 } from "./street-path-types.ts";

const clay = "#b7653d", dark = "#3e261c", wood = "#885034", gold = "#ebb86b", marble = "#f4e3bf";
export function course(m: CitySolids,x: number,y: number,z: number,base: number,top: number,h: number,
  paint: Material,sides=12): void {
  const p = (i: number,r: number,height: number): Point3 => [x+r*Math.cos(i*2*Math.PI/sides),height,z+r*Math.sin(i*2*Math.PI/sides)];
  for (let i=0;i<sides;i++) m.face([p(i,base,y),p(i+1,base,y),p(i+1,top,y+h),p(i,top,y+h)],paint,.84+.15*Math.cos(i*2*Math.PI/sides));
}

export function jar(m: CitySolids,x: number,y: number,z: number,r: number,paint: string): void {
  course(m,x,y,z,r*.55,r,1.3*r,paint,8);
  course(m,x,y+r*1.3,z,r,r*.44,r*.69,paint,8);
  course(m,x,y+r*1.99,z,r*.44,r*.54,r*.55,paint,8);
  m.oval(x,y+r*2.54,z,r*.54,r*.54,dark,8);
}

export function shrine(m: CitySolids,x: number,y: number,z: number,w: number): void {
  m.box(x,y,z,w,.12,.43,marble);
  m.box(x,y+.12,z+.1,w*.89,.88,.08,"#773326");
  for (const sign of [-1,1]) {
    const u = x+sign*w*.39;
    course(m,u,y+.12,z-.1,.067,.053,.8,marble,8);
    m.box(u,y+.92,z-.1,.16,.08,.16,gold);
  }
  m.box(x,y+1,z,w,.11,.44,marble);
  for (const d of [-.21,.2]) m.face([[x-w*.5,y+1.11,z+d],[x+w*.5,y+1.11,z+d],[x,y+1.42,z+d]],clay);
  for (const d of [-1,1]) m.face([[x,y+1.42,z-.24],[x,y+1.42,z+.24],[x+w*.54*d,y+1.1,z+.24],[x+w*.54*d,y+1.1,z-.24]],marble);
  m.box(x,y+.13,z-.06,.24,.1,.19,"#bc8442");
  m.box(x,y+.23,z-.06,.08,.13,.08,illuminated("#ffbc53"));
}

// The street face lies at z. The return runs away from the visitor.
export function thermopolium(m: CitySolids,z: number,detail: boolean,fourSided=false): void {
  const stone = fourSided ? "#ddd4ba" : "#b44129";
  const run = (x: number,d: number,w: number,l: number,pad=0,lift=0): void => {
    m.box(x,0,z+d,w+pad,.89,l+pad,stone);
    m.box(x,.89,z+d,w+.025+pad,.105+lift,l+.025+pad,marble);
  };
  if (!detail) {
    run(.32,.33,3,.66);
    run(1.48,1.58,.68,1.84);
    if (fourSided) { run(.32,2.82,3,.64); run(-.84,1.2,.68,1.08); }
    return;
  }
  run(.32,.33,3,.66,.004,.004);
  run(1.48,1.58,.68,1.84,.003,.0035);
  if (fourSided) { run(.32,2.82,3,.64,.004,.004); run(-.84,1.2,.68,1.08,.003,.0035); }
  const holes = [[-.78,.33],[-.04,.33],[.68,.33],[1.49,.79],[1.49,1.65]];
  if (fourSided) holes.push([-.83,1.11],[.38,2.83]);
  for (const [x,d] of holes) {
    course(m,x!,1,z+d!,.24,.215,.045,clay,16);
    course(m,x!,1.045,z+d!,.215,.168,.006,"#d88654",16);
    course(m,x!,1.051,z+d!,.168,.15,-.045,"#713523",16);
    m.oval(x!,1.006,z+d!,.15,.15,"#311b15",16);
  }
  for (const y of [.08,.78]) m.box(.32,y,z-.009,3,.045,.02,fourSided ? "#755e59" : gold);
  for (let i=0;i<5;i++) {
    const x = -.88+.6*i;
    m.box(x,.17,z-.014,.54,.56,.02,fourSided ? ["#b29479","#807570","#ac6d4c"][i%3]! : "#812d23");
    m.face([[x-.22,.45,z-.03],[x,.68,z-.03],[x+.22,.45,z-.03],[x,.22,z-.03]],fourSided ? marble : gold);
    m.face([[x-.14,.45,z-.032],[x,.6,z-.032],[x+.14,.45,z-.032],[x,.3,z-.032]],stone);
  }
  for (let i=0;i<3;i++) {
    const y = 1+i*.23, d = z+1.94+i*.26;
    m.box(1.48,.995,d,.58,y-.77,.26,stone);
    m.box(1.48,y+.21,d,.62,.045,.27,marble);
    jar(m,1.36,y+.255,d,.095,clay);
    jar(m,1.62,y+.255,d,.1,i%2 ? "#704d32" : gold);
  }
  const rear = fourSided ? 4.99 : 4.61;
  m.box(.35,0,z+rear,1.19,1.13,.53,"#a19581");
  m.box(.35,.15,z+rear-.27,.98,.79,.023,stone);
  shrine(m,.35,1.13,z+rear,1.04);
}

export function bakery(m: CitySolids,x: number,z: number,detail: boolean,scale=1): void {
  if (!detail) {
    m.box(x,0,z+.87*scale,2.32*scale,1.45,1.3*scale,"#aa6340");
    m.box(x,.84,z+.2*scale,1.05*scale,.58,.07,dark);
    return;
  }
  course(m,x,1.45,z+.98*scale,1.12*scale,.78*scale,.51,"#ba6947");
  course(m,x,1.96,z+.98*scale,.78*scale,.3*scale,.28,"#c6784b");
  m.box(x,2.23,z+.98*scale,.58*scale,.42,.55*scale,"#96634e");
  for (const dx of [-.78,.78]) {
    const u = x+dx*scale, v = z-.9*scale, lava = "#716862";
    course(m,u,0,v,.56*scale,.51*scale,.28,"#958376");
    course(m,u,.28,v,.46*scale,.21*scale,.56,lava);
    course(m,u,.84,v,.21*scale,.48*scale,.56,lava);
    course(m,u,1.4,v,.48*scale,.32*scale,.01,"#a3988a");
    course(m,u,1.41,v,.32*scale,.17*scale,-.41,dark);
    m.box(u,.74,v,.19*scale,.16*scale,1.46*scale,wood);
  }
}

export function shopThreshold(m: CitySolids,x: number,z: number,width: number,yaw: number): void {
  const box = (u: number,y: number,v: number,w: number,h: number,d: number,c: string): void =>
    m.box(x+u*Math.cos(yaw)-v*Math.sin(yaw),y,z+v*Math.cos(yaw)+u*Math.sin(yaw),w,h,d,c,yaw);
  box(0,.01,0,width,.06,.42,"#a89a87");
  box(0,.071,0,width-.13,.008,.047,dark);
  box(0,2.56,0,width+.36,.24,.34,wood);
  for (const s of [-1,1]) {
    box(s*(width/2-.055),.07,0,.115,2.49,.23,wood);
    if (width > 2.4) for (let i=0;i<3;i++) box(s*(width/2-.17-i*.068),.08,.11,.063,2.45,.31,i===1 ? dark : wood);
  }
}

// A smaller sales bench for ordinary tabernae. Its return and dolium count follow the shop record.
export function salesBench(m: CitySolids,x: number,z: number,count: number,straight: boolean,detail: boolean): void {
  const block = (u: number,v: number,w: number,d: number): void => {
    m.box(u,0,v,w,.84,d,"#b44129");
    m.box(u,.84,v,w+.02,.08,d+.02,marble);
  };
  if (!detail) {
    block(x,z,1.66,.52);
    if (!straight) block(x+.57,z+.81,.52,1.1);
    return;
  }
  m.box(x,.12,z-.264,1.51,.59,.015,"#812d23");
  for (const y of [.17,.64]) m.box(x,y,z-.28,1.4,.03,.01,gold);
  const front = straight ? count : Math.min(count-1,4);
  for (let i=0;i<count;i++) {
    const a = i<front ? x+.4*(i-(front-1)*.5) : x+.57, b = i<front ? z : z+.56+.46*(i-front);
    course(m,a,.88,b,.181,.177,.054,clay,10);
    course(m,a,.934,b,.177,.134,.003,"#e9ad74",10);
    m.oval(a,.923,b,.135,.135,dark,10);
  }
}

// A single run against the side of a narrow street room. Keep the centre aisle clear.
export function sideBench(m: CitySolids,x: number,z: number,count: number,detail: boolean): void {
  if (!detail) {
    m.box(x,0,z,.42,.83,1.42,"#b44129");
    m.box(x,.83,z,.45,.08,1.45,marble);
    return;
  }
  for (let i=0;i<count;i++) {
    const v = z+1.35*((i+.5)/count-.5);
    course(m,x,.91,v,.18,.16,.03,clay,10);
    m.oval(x,.936,v,.16,.16,dark,10);
  }
}
