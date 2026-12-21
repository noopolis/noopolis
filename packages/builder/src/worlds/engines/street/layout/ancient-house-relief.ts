// Small-scale relief in metres. Only the nearby house tile pays for joints, shutters and exposed masonry.
import { illuminated, type CitySolids, type Point2 } from "../../../shared/layout/index.ts";
import { course } from "./ancient-shop-kit.ts";
import type { HousePlan } from "./ancient-house-plan.ts";
import { nearestOnRing } from "./city-map-plane.ts";

const tuff = ["#928374","#958778","#837765"];
const yellowTuff = ["#aa8f73","#aa8f73","#958778","#aa8f73"];
const brick = ["#995641","#ae6650","#c47855"];
export function entryPiers(m: CitySolids,plan: HousePlan,mixed: boolean,doorHeight = 2.63): void {
  const pierStone = mixed ? yellowTuff : tuff;
  for (const [from,id,x,z,w] of plan.doors) {
    if (from !== "street") continue;
    const {at,normal} = nearestOnRing([x,z],plan.plot);
    const yaw = Math.atan2(normal[0],-normal[1]), c = Math.cos(yaw), s = Math.sin(yaw);
    const local = (u: number,v: number): Point2 => [at[0]+c*u-s*v,at[1]+s*u+c*v];
    const block = (u: number,y: number,v: number,width: number,h: number,d: number,paint: string): void => {
      const [a,b] = local(u,v);
      m.box(a,y,b,width,h,d,paint,yaw);
    };
    m.tag(plan.id+"/"+id+"/jambs");
    block(0,doorHeight,0,w+.68,.21,.36,"#774529");
    block(0,doorHeight+.21,0,w+.81,.095,.46,pierStone[0]!);
    const courses = Math.max(4,Math.round(doorHeight/.33)), leafH = Math.max(1.8,doorHeight-.14);
    for (const side of [-1,1]) {
      const u = (w/2+.24)*side;
      block(u,0,0,.32,doorHeight+.01,.32,mixed ? "#aa8f73" : "#746756");
      for (let i=0;i<courses;i++) {
        const y = i*(doorHeight/courses), stepH = doorHeight/courses;
        if (mixed && i%2) {
          for (let j=0;j<4;j++) block(u,y+(stepH/4)*j,0,.39,stepH/4-.013,.37,brick[(j+i)%3]!);
        } else block(u,y,0,.38,stepH-.011,.36,pierStone[(i+side+pierStone.length*2)%pierStone.length]!);
      }
      if (w>2.3) continue;
      // Open leaves sit along the passage. Dark studs hold two rails against vertical planks.
      for (let j=0;j<5;j++) block(side*(w*.5-.035),.05,.23+j*w*.095,.074,leafH,w*.09,"#885034");
      for (const h of [.31,leafH*.5,leafH-.28]) {
        block(side*(w*.5-.089),h,.21+w*.2,.04,.125,w*.45,"#73432d");
        for (const d of [.27,.21+w*.37]) block(side*(w*.5-.12),h+.032,d,.03,.067,.067,"#bc8442");
      }
    }
    block(w*.5+.25,2.15,-.24,.22,.07,.29,"#774529");
    const [a,b] = local(w*.5+.25,-.28);
    course(m,a,2.22,b,.095,.123,.066,"#bc8442",8);
    course(m,a,2.286,b,.046,.006,.12,illuminated("#ffb35a"),7);
  }
}

// A shallow barrel vault over the passage, springing from an impost strip at either side.
export function vault(m: CitySolids,l: number,r: number,n: number,f: number,spring: number,rise: number): void {
  for (let i=0;i<12;i++) {
    const a = i*Math.PI/12, b = (i+1)*Math.PI/12;
    const z0 = (n+f+(f-n)*Math.cos(a))/2, z1 = (n+f+(f-n)*Math.cos(b))/2;
    const y0 = spring+Math.sin(a)*rise, y1 = spring+Math.sin(b)*rise;
    m.face([[l,y0,z0],[r,y0,z0],[r,y1,z1],[l,y1,z1]],"#e5c290",.68+.21*Math.sin(a));
  }
}

// Low tessellated borders leave the centre clear for a separately assigned panel.
export function floorBorder(m: CitySolids,x: number,z: number,w: number,d: number): void {
  for (const side of [-1,1]) {
    const u = x+w*.5*side, v = z+d*.5*side;
    m.box(u,.015,z,.055,.006,d,"#392e26");
    m.box(x,.015,v,w,.006,.055,"#392e26");
    for (const shift of [.11,.24]) {
      m.box(u-side*shift,.015,z,.024,.006,d-2*shift,"#453c32");
      m.box(x,.015,v-side*shift,w-2*shift,.006,.024,"#453c32");
    }
    for (const axis of [0,1]) {
      const len = axis ? w : d, count = Math.floor((len-.4)/.22);
      for (let i=0;i<count;i++) {
        const t = (i-(count-1)/2)*.22;
        m.box(axis ? x+t : u-side*.176,.016,axis ? v-side*.176 : z+t,.086,.005,.086,"#574335",Math.PI/4);
      }
    }
  }
}

// The terrain seats a level house on the highest point of its plot. Bridge the drop at each entrance
// with stacked non-overlapping tuff slabs capped to leave the sidewalk clear.
export function entranceSteps(m: CitySolids,plan: HousePlan,drop: (x: number,z: number) => number): void {
  for (const [from,id,x,z,w] of plan.doors) {
    if (from !== "street") continue;
    const {at,normal:[u,v]} = nearestOnRing([x,z],plan.plot);
    const fall = drop(at[0]+u*.28,at[1]+v*.28);
    if (fall < .1) continue;
    const count = Math.min(12,Math.max(1,Math.ceil(fall/.2)));
    const tread = Math.min(.26,.78/count);
    const half = (w+.12)/2;
    // Along-wall tangent paired with outward normal (u, v).
    const tx = v, tz = -u;
    const p = (s: number,d: number,y: number): [number,number,number] => [at[0]+tx*s+u*d,y,at[1]+tz*s+v*d];
    m.tag(plan.id+"/"+id+"/steps");
    for (let i=0;i<count;i++) {
      const yTop = -fall*i/count;
      const yBot = i === count-1 ? -fall-.25 : -fall*(i+1)/count;
      const dFront = (i+1)*tread;
      const paint = tuff[i%tuff.length]!;
      // Open-back slab (+0 face against wall omitted) avoids z-fighting against the opus incertum plinth.
      m.face([p(-half,0,yTop),p(half,0,yTop),p(half,dFront,yTop),p(-half,dFront,yTop)],paint,1);
      m.face([p(-half,dFront,yBot),p(half,dFront,yBot),p(half,dFront,yTop),p(-half,dFront,yTop)],paint,.85);
      m.face([p(-half,0,yBot),p(-half,dFront,yBot),p(-half,dFront,yTop),p(-half,0,yTop)],paint,.73);
      m.face([p(half,dFront,yBot),p(half,0,yBot),p(half,0,yTop),p(half,dFront,yTop)],paint,.9);
    }
  }
}

// Small high lights with timber grilles, drip courses and eaves on exposed walls. Party walls stay plain.
export function streetRelief(m: CitySolids,plan: HousePlan,h: number,exposed: (x: number,z: number) => boolean): void {
  for (const [i,[x,z]] of plan.plot.entries()) {
    const [a,b] = plan.plot[(i+1)%plan.plot.length]!, len = Math.hypot(a-x,b-z);
    if (len < 1.8) continue;
    const c = (a-x)/len, s = (b-z)/len, yaw = Math.atan2(s,c);
    const at = (u: number,v: number): Point2 => [x+c*u+s*v,z+s*u-c*v];
    if (!exposed(...at(len/2,.67))) continue;
    const beam = (u: number,y: number,v: number,w: number,height: number,d: number,color: string): void => {
      const [px,pz] = at(u,v);
      m.box(px,y,pz,w,height,d,color,yaw);
    };
    m.tag(plan.id+"/eaves/"+i);
    beam(len/2,h+.19,.075,len,.13,.24,"#774529");
    beam(len/2,h+.32,.1,len+.02,.08,.31,"#a65238");
    const bays = Math.max(1,Math.round(len/3.7)), y = h-1.31;
    for (let j=0;j<bays;j++) {
      const centre = len*(j+.5)/bays;
      if (!exposed(...at(centre,.36))) continue;
      for (const dx of [-.54,.54]) beam(centre+dx,h+.02,.074,.13,.17,.22,"#885034");
      if (y<2.85 || h>6) continue;
      m.tag(plan.id+"/grille/"+i+"/"+j);
      beam(centre,y-.08,.018,1.12,.87,.062,"#d7c09c");
      beam(centre,y,.059,.92,.72,.045,"#382723");
      beam(centre,y-.13,.101,1.22,.13,.27,"#928374");
      beam(centre,y+.72,.06,1.15,.12,.17,"#774529");
      for (const t of [-.35,-.18,0,.18,.35]) beam(centre+t,y,.103,.041,.72,.05,"#885034");
      beam(centre,y+.33,.122,.94,.055,.04,"#774529");
    }
  }
}
