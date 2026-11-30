// @ts-nocheck
import { districtBoundary, districtLetters } from "./city-district-geometry.ts";
import { cityHome } from "@noopolis/model";
import { streetOccludes } from "./street-vehicle-picking.ts";

const dot = (a,b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const bias=-Math.PI/4-cityHome.yaw, cosine=Math.cos(bias), sine=Math.sin(bias);

function sameView(a,b) {
  return a === b || a && b && a.w === b.w && a.h === b.h && a.scale === b.scale &&
    a.fit === b.fit && a.ox === b.ox && a.oy === b.oy &&
    a.right.every((v,i) => v === b.right[i]) && a.down.every((v,i) => v === b.down[i]);
}

function orient(camera) {
  const [x,,z]=camera.right, right=[x*cosine+z*sine,0,z*cosine-x*sine];
  const tilt = Math.asin(Math.min(1,Math.max(-1,camera.front[1])));
  // Face the reader on every azimuth. A little visible return gives the
  // letters weight even from a high angle without flattening the cap faces.
  const pitch = Math.max(0,tilt-.49), sin = Math.sin(pitch), cos = Math.cos(pitch);
  return [right, [right[2]*sin,cos,-right[0]*sin], [-right[2]*cos,sin,right[0]*cos]];
}

function titlePose(area, type, camera, basis, size, physical) {
  const { mesh,half,center } = type;
  const axes = basis.map(axis => axis.map(v => v*size));
  const [x,z] = area.anchor;
  const at = [x,area.roofY+physical*(.5+half[1]),z];
  const origin = at.map((v,k) => v-axes[0][k]*center[0]-axes[1][k]*center[1]-axes[2][k]*center[2]);
  const p = camera.project(origin);
  const view = { right:axes.map(a => dot(a,camera.right)), down:axes.map(a => dot(a,camera.down)),
    front:axes.map(a => dot(a,camera.front)), x:p.x,y:p.y,depth:p.depth };
  const span=axis => 2*camera.scale*half.reduce((sum,v,i) => sum+v*Math.abs(axis[i]),0);
  const q = camera.project(at);
  // The projected box is a hexagon. Axis-aligned rectangles alone discard
  // adjacent words whose sloping baselines still leave wood, sky or road between.
  const hull=view.right.map((dx,i) => {
    const dy=view.down[i], length=Math.hypot(dx,dy);
    if (!length) return null;
    const x=-dy/length, y=dx/length;
    return { x,y,radius:span(view.right.map((v,j) => v*x+view.down[j]*y))*.5 };
  });
  // Column-major local-to-world matrix: the three scaled axes, then the origin.
  const matrix=[...axes.flatMap(a => [...a,0]),...origin,1];
  return { id:area.id,name:area.name,at,mesh,accent:type.accent,view,matrix,x:q.x,y:q.y,width:span(view.right),height:span(view.down),
    hull,
    worldPoint(local) { return origin.map((v,k) => v+axes[0][k]*local[0]+axes[1][k]*local[1]+axes[2][k]*local[2]); },
    project(local) {
      return { x:p.x+camera.scale*dot(view.right,local), y:p.y+camera.scale*dot(view.down,local),
        depth:p.depth+dot(view.front,local) };
    },
    depthAt(px,py) {
      // Ray-test the rotated word volume, including counters and word spaces.
      // The screen-aligned rectangle is only the inexpensive first rejection.
      const u=(px-q.x)/camera.scale, v=(py-q.y)/camera.scale;
      let near=-Infinity, far=Infinity;
      for (let i=0;i<3;i++) {
        const offset=(view.right[i]*u+view.down[i]*v)/(size*size), ray=view.front[i]/(size*size);
        if (Math.abs(ray)<1e-10) {
          if (Math.abs(offset)>half[i]) return -Infinity;
        } else {
          const a=(-half[i]-offset)/ray, b=(half[i]-offset)/ray;
          near=Math.max(near,Math.min(a,b)); far=Math.min(far,Math.max(a,b));
        }
      }
      return near<=far ? q.depth+far : -Infinity;
    },
  };
}

function onScreen(label,camera) {
  return label.x + label.width/2 > 2 && label.y + label.height/2 > 2 &&
    label.x-label.width/2 < camera.w-2 && label.y-label.height/2 < camera.h-2;
}
function overlap(a,b,gap) {
  const dx=a.x-b.x, dy=a.y-b.y;
  if (Math.abs(dx) > (a.width+b.width)/2+gap || Math.abs(dy) > (a.height+b.height)/2+gap) return false;
  return a.hull.every((axis,i) => !axis || Math.abs(dx*axis.x+dy*axis.y) <= axis.radius+b.hull[i].radius+gap);
}

export function createDistrictView(footprints = new Map()) {
  const letters=new Map(), boundaries=new Map();
  // Keep the shared depth range fixed when a hover changes. Requantizing the
  // city's depth buffer can otherwise flicker nearly coplanar roads or trim.
  let extent=1;
  for (const area of footprints.values()) {
    const [l,r,n,f]=area.bounds;
    const reach=Math.max(Math.abs(l),Math.abs(r))+Math.max(Math.abs(n),Math.abs(f));
    extent=Math.max(extent,reach+Math.max(Math.abs(area.roofY),Math.abs(area.groundY))+Math.max(r-l,f-n)*1.8);
  }
  let previous, cached, titles, cam, ids, focused, wasPlan, wasInside;
  function prepare(camera, { plan=false, interior=false, focusId=null, visibleIds=null, hoverId=null }={}) {
    const same = sameView(cam,camera) && focusId === focused && plan === wasPlan &&
      interior === wasInside && visibleIds === ids;
    if (same && cached && hoverId === previous) return cached;
    if (!same) {
      cam=camera; ids=visibleIds; focused=focusId; wasPlan=plan; wasInside=interior;
      titles=[];
      if (!plan && !interior) {
        const basis=orient(camera), choices=[];
        for (const area of footprints.values()) {
          if (area.id === focusId || visibleIds && !visibleIds.has(area.id)) continue;
          if (!letters.has(area.name)) letters.set(area.name,districtLetters(area.name));
          const type=letters.get(area.name);
          if (!type) continue;
          const [l,r,n,f] = area.labelBounds || area.bounds;
          const span=Math.max(.01,Math.min(r-l,f-n)), maxSpan=Math.max(r-l,f-n);
          const physical=Math.min(span*.13,maxSpan*.84/(2*type.half[0]));
          // Size depends on the local footprint. The limits soften the
          // transition from a city overview to a closer street or facade.
          const fit=physical*camera.scale;
          if (fit < 4 || (camera.fit && camera.scale/camera.fit > 2.8 && span*camera.scale > camera.w*1.25)) continue;
          const size=Math.min(physical*1.4, Math.max(10,Math.min(24,fit))/camera.scale);
          const first=titlePose(area,type,camera,basis,size,physical);
          if (onScreen(first,camera)) choices.push({ area,type,size,physical,first });
        }
        const distance = t => Math.hypot((t.x-camera.w/2)/camera.w,(t.y-camera.h/2)/camera.h);
        choices.sort((a,b) => distance(a.first)-distance(b.first));
        const gap=camera.w < 500 ? 1.5 : 3;
        for (const {area,type,size,physical,first} of choices) {
          let label = first;
          if (titles.some(t => overlap(t,first,gap))) {
            label=titlePose(area,type,camera,basis,size*.8,physical);
            if (size*camera.scale*.8 < 9 || titles.some(t => overlap(t,label,gap))) continue;
          }
          titles.push(label);
        }
      }
    }
    const area=!interior && (!visibleIds || visibleIds.has(hoverId)) && footprints.get(hoverId);
    if (area && !boundaries.has(area)) boundaries.set(area,districtBoundary(area));
    let highlight=area && boundaries.get(area) || null;
    const title=highlight && titles.find(item => item.id===hoverId);
    if (title) highlight={...highlight,title};
    previous=hoverId;
    return cached={camera,titles,highlight,extent};
  }

  function pickTitle(scene,x,y,mesh,overlay) {
    if (!scene) return null;
    let best=-Infinity, id=null;
    for (const title of scene.titles) {
      if (Math.abs(x-title.x)>title.width/2 || Math.abs(y-title.y)>title.height/2) continue;
      const depth=title.depthAt(x,y);
      if (depth>best && (!mesh || !streetOccludes(mesh,scene.camera,x,y,depth+.002,overlay))) {
        id=title.id; best=depth;
      }
    }
    return id;
  }
  return { prepare,pickTitle };
}
