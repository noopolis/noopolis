const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

// A cutaway and a standalone floor use the same walkable openings and stair footprint.
export function projectWalkFloor(local, index, base, sy, project) {
  const bounds = ([l, r, n, f]) => {
    const [left, , back] = project([l, 0, n]), [right, , front] = project([r, 0, f]);
    return [left, right, back, front];
  };
  return {
    index, base, sy, hallZ: project([0, 0, local.hallZ])[2],
    aisle: local.aisle && bounds(local.aisle),
    passages: local.passages.map(({ door, bounds: localBounds }) => {
      const [x, , z] = project(door);
      return { door: [x, base, z], bounds: bounds(localBounds) };
    }),
    stairs: local.stairs && { ...local.stairs, at: project(local.stairs.at),
      foot: project(local.stairs.foot), top: project(local.stairs.top) },
  };
}

function toHall(point, floor, outside) {
  const { at } = point, [x, , z] = at;
  const side = Math.sign(z - floor.hallZ);
  const room = floor.passages.find(({ door, bounds: [l, r, n, f] }) => x >= l - .00001 && x <= r + .00001 &&
    (outside ? side * (door[2] - floor.hallZ) > 0 : z >= n && z <= f));
  const nodes = [];
  const add = (at, surface, scale = floor.sy) => nodes.push({ at, floor: floor.index, scale, surface });
  add(at, outside ? "threshold" : "room", outside ? Infinity : floor.sy);
  let roomNodes = 1;
  if (room) {
    const [l, r, n, f] = room.bounds;
    if (outside) {
      // A facade door can straddle the end of a party wall. Enter through the clear side of that door.
      const clearance = Math.min(.22, (r - l) * .1, (f - n) * .1);
      add([clamp(x, l + clearance, r - clearance), floor.base, side > 0 ? f - clearance : n + clearance], "threshold");
    } else if (point.guestPath) {
      for (const waypoint of point.guestPath.slice(1, -1).reverse()) add(waypoint, "aisle");
    } else if (Number.isFinite(point.aisleX)) {
      // Leave the chair sideways, then follow its furniture aisle to the room opening.
      add([point.aisleX, floor.base, z], "aisle");
    }
    roomNodes = nodes.length;
    const apron = room.door[2] + side * Math.min((f - n) * .15, Math.abs(z - room.door[2]));
    if (!outside && Number.isFinite(point.aisleX))
      add([point.aisleX, floor.base, apron], "aisle");
    if (!point.guestPath) add([room.door[0], floor.base, apron], "doorway");
    add(room.door, "doorway");
    nodes.at(-1).opening = room.door;
  }
  const lane = floor.aisle ? floor.aisle[side < 0 ? 2 : 3] : floor.hallZ;
  add([room?.door[0] ?? x, floor.base, lane], "hall");
  return { nodes, room, roomNodes };
}

// Join two points along the shorter side of the clear aisle around a furnished hall.
function aroundHall(from, to, [left, right, back, front]) {
  const w = right - left, d = front - back, perimeter = 2 * (w + d), y = from[1];
  const corners = [[left, y, back], [right, y, back], [right, y, front], [left, y, front]];
  const lengths = [0, w, w + d, 2 * w + d];
  function closest(p) {
    const x = clamp(p[0], left, right), z = clamp(p[2], back, front);
    const projections = [[x, y, back], [right, y, z], [x, y, front], [left, y, z]];
    const steps = [x - left, z - back, right - x, front - z];
    const i = projections.reduce((best, q, i) => distance(q, p) < distance(projections[best], p) ? i : best, 0);
    return { at: projections[i], along: lengths[i] + steps[i] };
  }
  const a = closest(from), b = closest(to);
  const forward = (b.along - a.along + perimeter) % perimeter;
  const sign = forward <= perimeter / 2 ? 1 : -1, span = Math.min(forward, perimeter - forward);
  const turns = corners.map((at, i) => ({ at, offset: (sign * (lengths[i] - a.along) + perimeter) % perimeter }))
    .filter(c => c.offset > .00001 && c.offset < span - .00001).sort((l, r) => l.offset - r.offset);
  return [a.at, ...turns.map(c => c.at), b.at];
}

// One router per building. Every room opening, corridor and stair is read from its drawn floor.
export function indoorWalk(building, readFloor) {
  const street = { at: building.entrance }, paths = new WeakMap();
  function plan(start, end) {
    const first = start.inside?.floor || 0, last = end.inside?.floor || 0;
    const depart = toHall(start, readFloor(first), start === street);
    const arrive = toHall(end, readFloor(last), end === street);
    let nodes = [...depart.nodes];
    if (first === last && distance(start.at, end.at) < .00001) nodes = [depart.nodes[0]];
    else if (first === last && depart.room && depart.room === arrive.room) {
      nodes = [...depart.nodes.slice(0, depart.roomNodes), ...arrive.nodes.slice(0, arrive.roomNodes).reverse()];
    } else {
      function connect(next) {
        const prev = nodes.at(-1), aisle = readFloor(prev.floor).aisle;
        if (aisle) for (const at of aroundHall(prev.at, next.at, aisle))
          nodes.push({ at, floor: prev.floor, scale: prev.scale, surface: "hall" });
        nodes.push(next);
      }
      const direction = Math.sign(last - first);
      for (let f = first; f !== last; f += direction) {
        const lower = readFloor(Math.min(f, f + direction));
        const upper = readFloor(lower.index + 1);
        const base = (p, floor) => [p[0], floor.base, p[2]];
        // The displayed treads mark the stair footprint. The actual rise is the distance between decks.
        const up = [
          { at: base(lower.stairs.foot, lower), floor: lower.index, scale: lower.sy, surface: "stairs" },
          { at: base(upper.stairs.top, upper), floor: upper.index, scale: upper.sy, surface: "landing" },
        ];
        const [enter, leave] = first < last ? up : up.reverse();
        connect(enter);
        nodes.push(leave);
      }
      const [entrance, ...room] = arrive.nodes.reverse();
      connect(entrance);
      nodes.push(...room);
    }
    let length = 0;
    const legs = [];
    for (let i = 1; i < nodes.length; i++) {
      const a = nodes[i - 1], b = nodes[i], span = distance(a.at, b.at);
      if (span < .00001) continue;
      const heading = Math.atan2(b.at[2] - a.at[2], b.at[0] - a.at[0]);
      legs.push({ a, b, span, heading, start: length });
      length += span;
    }
    const along = (progress, streetScale = 1) => {
      const stride = clamp(progress, 0, 1) * length;
      const leg = legs.find(l => stride < l.start + l.span) || legs.at(-1);
      if (!leg) return { at: start.at, inside: { id: building.id, floor: first },
        scale: Math.min(streetScale, depart.nodes[0].scale), stride, heading: 0, mode: "walk" };
      const { a, b, span, heading } = leg;
      const t = clamp((stride - leg.start) / span, 0, 1), near = t < .5 ? a : b;
      const fromScale = Math.min(streetScale, a.scale), toScale = Math.min(streetScale, b.scale);
      return { at: a.at.map((v, i) => v + (b.at[i] - v) * t), mode: "walk", heading, stride,
        scale: fromScale + (toScale - fromScale) * t, surface: near.surface, inside: { id: building.id, floor: near.floor } };
    };
    // The compiler and the visualizer share the physical stair and aisle coordinates.
    along.legs = legs;
    along.observed = (at, streetScale = 1) => {
      let closest, gap = (.62 * streetScale) ** 2;
      for (const leg of legs) {
        const { a, b, span } = leg;
        const dx = b.at[0] - a.at[0], dy = b.at[1] - a.at[1], dz = b.at[2] - a.at[2];
        const x = at[0] - a.at[0], y = at[1] - a.at[1], z = at[2] - a.at[2];
        const t = clamp((x * dx + y * dy + z * dz) / (span * span), 0, 1);
        const d = (x - t * dx) ** 2 + (y - t * dy) ** 2 + (z - t * dz) ** 2;
        if (d <= gap) { closest = (leg.start + span * t) / length; gap = d; }
      }
      if (closest === undefined) return;
      return { ...along(closest, streetScale), at: at.slice(0, 3), heading: at[3] };
    };
    return along;
  }
  return (from = street, to = street) => {
    if (!paths.has(from)) paths.set(from, new WeakMap());
    const onward = paths.get(from);
    if (!onward.has(to)) onward.set(to, plan(from, to));
    return onward.get(to);
  };
}
