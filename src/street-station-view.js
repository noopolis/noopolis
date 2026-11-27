import { cityCamera } from "./city-painter.js";
import { framingPose } from "./camera-flight.js";

export function frameStation(stop, city, space, ui, from, flight, draw) {
  const [x,y,z] = stop.walk, span = 6.4 * (city.residentScale ?? 1);
  if (!ui.cityPlan) Object.assign(ui,{ yaw:Math.atan2(stop.ride[0]-x,stop.ride[2]-z)-.34, tilt:.55 });
  ui.cityAnchor = [(stop.at[0]+stop.ride[0])/2,y+.4,(stop.at[2]+stop.ride[2])/2];
  const end = cityCamera([x-span,x+span,z-span,z+span],span*.45,{...ui,zoom:1,orbitPan:{x:0,y:0}},
    space.clientWidth,space.clientHeight,ui.cityPlan,ui.cityAnchor);
  const normal = cityCamera(city.bounds,city.height,ui,end.w,end.h,ui.cityPlan);
  const pose = framingPose(ui,from,end,normal.fit);
  flight.start(t => { pose(t); draw(); });
}
