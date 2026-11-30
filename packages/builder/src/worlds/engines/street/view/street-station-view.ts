// @ts-nocheck
import { sceneCamera as cityCamera } from "../../../shared/layout/scene-camera.ts";
import { framingPose } from "../../../shared/view/camera-flight.ts";
import { streetOccludes } from "../three/street-vehicle-picking.ts";

// Start facing the track. In a street canyon, look further along it or from
// higher up until the waiting area and the stopped vehicle clear the roofs.
function platformView(place, city, cameraFor) {
  const [x, y, z] = place.walk, scale = city.residentScale ?? 1;
  const facing = Math.atan2(place.ride[0] - x, place.ride[2] - z);
  const points = [-2, 0, 2].flatMap(offset => {
    const step = offset * scale;
    return [.3, .85].map(height => [x + Math.cos(facing) * step, y + height * scale, z - Math.sin(facing) * step]);
  });
  points.push([place.ride[0], place.ride[1] + .8 * scale, place.ride[2]]);
  let best, mostVisible = -1;
  for (const [turn, tilt] of [[-.34, .55], [-.34, .82], [.34, .82], [-.85, .95], [.85, .95],
    [-1.25, 1], [1.25, 1], [-1.7, .85], [1.7, .85], [Math.PI, 1]]) {
    const view = { yaw: facing + turn, tilt }, camera = cameraFor(view);
    const visible = points.filter(point => {
      const { x, y, depth } = camera.project(point);
      return !streetOccludes(city.mesh, camera, x, y, depth);
    }).length;
    if (visible > mostVisible) { mostVisible = visible; best = view; }
    if (visible === points.length) break;
  }
  return best;
}

export function frameStreetLandmark(place, city, space, ui, from, flight, draw) {
  const [x,y,z] = place.walk || place.at, span = place.span ?? 6.4 * (city.residentScale ?? 1);
  ui.cityAnchor = place.anchor || (place.ride ? [(place.at[0]+place.ride[0])/2,y+.4,(place.at[2]+place.ride[2])/2] : [x,y+.4,z]);
  const cameraFor = view => cityCamera([x-span,x+span,z-span,z+span],span*.45,{...ui,...view,zoom:1,orbitPan:{x:0,y:0}},
    space.clientWidth,space.clientHeight,ui.cityPlan,ui.cityAnchor);
  if (place.ride && !ui.cityPlan) Object.assign(ui, platformView(place, city, cameraFor));
  const end = cameraFor();
  const normal = cityCamera(city.bounds,city.height,ui,end.w,end.h,ui.cityPlan);
  const pose = framingPose(ui,from,end,normal.fit);
  flight.start(t => { pose(t); draw(); });
}

export function visitFoundPlace(entry, city, { open, go, inspect, showLandmark, agentPose }) {
  if (entry.type !== "agent") return open(entry.id);
  const pose = agentPose(entry.id);
  const building = pose?.inside && city.buildings.get(pose.inside.id);
  const unit = building?.unitSites.find(site => site.floor === pose.inside.floor && site.members.some(p => p.id === entry.id))
    || building?.unitSites[0];
  const siteId = pose ? unit?.id : entry.siteId;
  if (siteId) go(siteId, entry.id, undefined, false);
  else if (pose?.at && !pose.offstage) showLandmark({ id: entry.id, name: entry.name, at: pose.at });
  inspect(entry.id, true, true, true);
}
