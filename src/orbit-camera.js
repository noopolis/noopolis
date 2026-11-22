export const clampTilt = (angle) => Math.max(-0.85, Math.min(1, angle));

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
