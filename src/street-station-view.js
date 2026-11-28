import { cityCamera } from "./city-painter.js";
import { framingPose } from "./camera-flight.js";

export function frameStreetLandmark(place, city, space, ui, from, flight, draw) {
  const [x,y,z] = place.walk || place.at, span = place.span ?? 6.4 * (city.residentScale ?? 1);
  if (place.ride && !ui.cityPlan) Object.assign(ui,{ yaw:Math.atan2(place.ride[0]-x,place.ride[2]-z)-.34, tilt:.55 });
  ui.cityAnchor = place.anchor || (place.ride ? [(place.at[0]+place.ride[0])/2,y+.4,(place.at[2]+place.ride[2])/2] : [x,y+.4,z]);
  const end = cityCamera([x-span,x+span,z-span,z+span],span*.45,{...ui,zoom:1,orbitPan:{x:0,y:0}},
    space.clientWidth,space.clientHeight,ui.cityPlan,ui.cityAnchor);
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
