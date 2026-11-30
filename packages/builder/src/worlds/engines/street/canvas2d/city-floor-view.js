import { cutawayAmount, cutawayBuilder } from "../../../shared/canvas2d/city-cutaway.js";
import { floorNavigation } from "../../../shared/canvas2d/floor-navigation.js";
import { floorSection } from "../../../shared/canvas2d/floor-architecture.js";
import { cityWallContours } from "../../../shared/canvas2d/city-wall-contours.js";

export function cityFloorView(space, state, street, draw, signal, onChange) {
  const cut = cutawayBuilder(street),
    outlines = cityWallContours(space);
  const labels = space.querySelector(".orbit-nodes");
  let place, lift;
  const nav = floorNavigation(space.parentElement, {
    signal,
    draw,
    change(index) {
      state.cityTarget = place.id;
      state.cityFloorPlace = place.id;
      state.cityFloor = index;
      lift = state.cityAnchor && {
        anchor: state.cityAnchor,
        y: state.cityAnchor[1],
        from: nav.position,
        height: place.shell.height / place.plan.floors.length,
      };
      onChange?.(place, index);
    },
  });
  function cameraFloor(p, fallback) {
    if (lift && state.cityAnchor === lift.anchor)
      state.cityAnchor[1] = lift.y + (nav.position - lift.from) * lift.height;
    return p && place?.id === p.id ? nav.position : fallback;
  }
  function drawFloor(target, level, camera, streetScale) {
    if (place !== target) lift = null;
    place = target;
    const amount = cutawayAmount(target, camera, streetScale);
    nav.sync(target?.id, level, target?.plan.floors.length || 0, amount > 0.72);
    if (!amount) {
      outlines(camera, []);
      labels.style.opacity = "1";
      return null;
    }
    const read = (i) => cut(target, i, amount, state.yaw, state.cityPlan);
    const blend = floorSection(nav.position, read),
      closest = read(Math.round(nav.position));
    outlines(camera, blend.walls);
    labels.style.opacity = String(nav.labelOpacity);
    return { ...closest, layers: blend.layers, stairs: blend.stairs };
  }
  return { cameraFloor, drawFloor, landings: nav.landings, open: nav.open };
}
