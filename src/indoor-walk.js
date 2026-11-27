const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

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
    } else if (Number.isFinite(point.aisleX)) {
      // Leave the chair sideways, then follow its furniture aisle to the room opening.
      add([point.aisleX, floor.base, z], "aisle");
    }
    roomNodes = nodes.length;
    const apron = room.door[2] + side * Math.min((f - n) * .15, Math.abs(z - room.door[2]));
    if (!outside && Number.isFinite(point.aisleX))
      add([point.aisleX, floor.base, apron], "aisle");
    add([room.door[0], floor.base, apron], "doorway");
    add(room.door, "doorway");
  }
  add([room?.door[0] ?? x, floor.base, floor.hallZ], "hall");
  return { nodes, room, roomNodes };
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
        nodes.push(...(first < last ? up : up.reverse()));
      }
      nodes.push(...arrive.nodes.reverse());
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
    return (progress, streetScale = 1) => {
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
  }
  return (from = street, to = street) => {
    if (!paths.has(from)) paths.set(from, new WeakMap());
    const onward = paths.get(from);
    if (!onward.has(to)) onward.set(to, plan(from, to));
    return onward.get(to);
  };
}
