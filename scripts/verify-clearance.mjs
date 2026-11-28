// Independent check of an observed run against the dimensions in its Simfile.
// Two oriented rectangles are clear if an axis separates their projections.
export function footprintsClear(a, firstSize, b, secondSize) {
  if (a[1] + firstSize[2] <= b[1] || b[1] + secondSize[2] <= a[1]) return true;
  const axes = at => [[Math.cos(at[3]), Math.sin(at[3])], [-Math.sin(at[3]), Math.cos(at[3])]];
  const axisA = axes(a), axisB = axes(b), offset = [b[0] - a[0], b[2] - a[2]];
  const span = ([x, z], [u, v]) => Math.abs(x * u + z * v);
  const radius = (axis, basis, size) => (size[0] * span(axis, basis[0]) + size[1] * span(axis, basis[1])) / 2;
  return [...axisA, ...axisB].some(axis => span(axis, offset) >= radius(axis, axisA, firstSize) + radius(axis, axisB, secondSize));
}

function halfway(a, b) {
  const angle = b[3] - a[3];
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2,
    a[3] + Math.atan2(Math.sin(angle), Math.cos(angle)) / 2];
}

export function verifyClearance(sample, sizes) {
  if (!sizes) return;
  const bodies = sample.bodies || [];
  const expected = Object.keys(sizes);
  if (bodies.length !== expected.length || new Set(bodies.map(b => b.id)).size !== expected.length)
    throw Error("Missing or duplicate physical body at tick " + sample.tick);
  let steps = 1;
  for (const body of bodies) {
    if (!Object.hasOwn(sizes, body.id) || body.at?.length !== 4 || !body.at.every(Number.isFinite))
      throw Error("Invalid physical body " + body.id + " at tick " + sample.tick);
    if (body.trail) steps = Math.max(steps, body.trail.length);
  }
  for (const body of bodies) if (body.trail && body.trail.length !== steps)
    throw Error("Unequal body sampling at tick " + sample.tick);
  const riders = new Map((sample.transit || []).filter(person => person.stage === "riding").map(person => [person.agent, person]));
  for (const bus of bodies) if (bus.service) {
    for (const id of bus.passengers) {
      const rider = riders.get(id);
      if (rider?.body !== bus.id || rider.service !== bus.service) throw Error(id + " has an inconsistent seat on " + bus.id + " at tick " + sample.tick);
      riders.delete(id);
    }
  }
  if (riders.size) throw Error("Rider " + riders.keys().next().value + " is missing from the vehicle at tick " + sample.tick);
  for (let i = 0; i < 2 * steps - 1; i++) {
    const k = Math.floor(i / 2);
    const positions = bodies.map(({ at, trail }) => !trail ? at : i % 2 ? halfway(trail[k], trail[k + 1]) : trail[k]);
    for (let a = 0; a < bodies.length; a++) for (let b = 0; b < a; b++) {
      if (footprintsClear(positions[a], sizes[bodies[a].id], positions[b], sizes[bodies[b].id])) continue;
      throw Error(bodies[a].id + " overlaps " + bodies[b].id + " at tick " + sample.tick + ", sample " + i);
    }
  }
}

// Check the minimum declared personal space at each published tick, including
// people standing at their last arrival after their foot course has ended.
export function pedestrianVerifier(declaration) {
  const stationary = new Map(Object.entries(declaration?.starts || {}));
  return (sample, events) => {
    if (!declaration) return;
    const size = declaration.minimum, limit = size * (1 - 1e-6), cells = new Map();
    for (const event of events) {
      if (event.kind === "presence.left") stationary.delete(event.actor);
      else if (event.kind === "presence.arrived" && event.payload.at) stationary.set(event.actor, event.payload.at);
    }
    function place(id, at) {
      const x = Math.floor(at[0] / size), z = Math.floor(at[2] / size);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        for (const [other, p] of cells.get((x + dx) + "/" + (z + dz)) || []) {
          if (Math.hypot(at[0] - p[0], at[1] - p[1], at[2] - p[2]) < limit)
            throw Error(id + " overlaps " + other + " on foot at tick " + sample.tick);
        }
      }
      const key = x + "/" + z;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push([id, at]);
    }
    for (const [id, at] of stationary) place(id, at);
    for (const p of sample.transit || []) if (p.at && p.stage !== "riding") place(p.agent, p.at);
  };
}

// Each visit starts a single uninterrupted layover at the same pose.
export function terminalVerifier(terminals) {
  const vehicles = new Map();
  return sample => {
    if (!terminals) return;
    for (const body of sample.bodies || []) {
      if (!body.service || !Object.hasOwn(terminals, body.service)) continue;
      const terminal = terminals[body.service];
      const atStation = body.stop === terminal.stop;
      const previous = vehicles.get(body.id);
      const arrival = atStation && !previous?.atStation;
      const departure = previous?.atStation && !atStation;
      const lap = (previous?.lap || 0) + (arrival && previous?.visited ? 1 : 0);
      const until = arrival ? sample.tick + terminal.dwell : previous?.until;
      if (body.lap !== lap || body.layoverUntil !== (atStation ? until : undefined) ||
          (departure && sample.tick < until) ||
          (atStation && previous?.atStation && body.at.some((v, i) => v !== previous.at[i])))
        throw Error("Invalid terminal layover or lap for " + body.id + " at tick " + sample.tick);
      vehicles.set(body.id, { atStation, visited: atStation || previous?.visited, at: body.at, lap, until });
    }
  };
}
