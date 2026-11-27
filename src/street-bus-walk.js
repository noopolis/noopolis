const indoorPaths = new WeakMap();

// Reuse the exact corridor, door and stairs shown by the adjacent cutaway.
function indoorLeg(place, leaving) {
  if (!place.door) return null;
  let paths = indoorPaths.get(place);
  if (!paths) { paths = new Map(); indoorPaths.set(place, paths); }
  if (!paths.has(leaving)) {
    const from = leaving ? place.at : place.door, to = leaving ? place.door : place.at;
    const route = place.indoor?.(leaving ? place : undefined, leaving ? undefined : place);
    const length = route ? route(1).stride : Math.hypot(...to.map((n, i) => n - from[i]));
    const at = route || (p => ({ at: from.map((v, i) => v + (to[i] - v) * p), mode: "walk",
      heading: Math.atan2(to[2] - from[2], to[0] - from[0]), stride: length * p }));
    paths.set(leaving, { at, length });
  }
  return paths.get(leaving);
}

export function busFootDistance(place, path, leaving) {
  return path.length + (indoorLeg(place, leaving)?.length || 0);
}

export function busFootPose(place, path, leaving, progress, scale, queue) {
  const inside = indoorLeg(place, leaving), length = inside?.length || 0;
  const distance = Math.max(0, Math.min(1, progress)) * (path.length + length + (queue?.distance || 0));
  if (length && (leaving ? distance < length : distance >= path.length))
    return inside.at((leaving ? distance : distance - path.length) / length, scale);
  const metres = leaving ? distance - length : distance;
  if (queue?.distance && metres > path.length) return { ...queue.path.atDistance(metres - path.length), stride: metres };
  return { ...path.at(path.length ? metres / path.length : 0), stride: Math.max(0, metres) };
}
