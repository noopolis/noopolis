export const clampTilt = (angle) => Math.max(-0.85, Math.min(1, angle));
export const homeOrbit = { yaw: -0.56, tilt: 0.56 };

export function dragOrbit(camera, start, dx, dy) {
  camera.yaw = start.yaw + dx * 0.009;
  camera.tilt = clampTilt(start.tilt + dy * 0.008);
}

export function projectOrbit({ x, y, z }, yaw, tilt) {
  const horizontal = x * Math.cos(yaw) - z * Math.sin(yaw);
  const forward = x * Math.sin(yaw) + z * Math.cos(yaw);
  const depth = y * Math.sin(tilt) + forward * Math.cos(tilt);
  const k = 440 / (480 - depth);
  return { x: horizontal * k, y: (forward * Math.sin(tilt) - y * Math.cos(tilt)) * k, z: depth, k };
}

// Inverse of the home projection on the ground plane, for a layout fitted to the viewport.
export function floorPoint(x, y) {
  const { yaw, tilt } = homeOrbit;
  const forward = (480 * y) / (440 * Math.sin(tilt) + y * Math.cos(tilt));
  const across = (x * (480 - forward * Math.cos(tilt))) / 440;
  return {
    x: across * Math.cos(yaw) + forward * Math.sin(yaw),
    y: 0,
    z: -across * Math.sin(yaw) + forward * Math.cos(yaw),
  };
}
