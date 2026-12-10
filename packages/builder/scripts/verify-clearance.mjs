// @ts-check
// Independent check of an observed run against the dimensions in its Simfile.
/** @typedef {[number, number, number, number]} Pose x, y, z and yaw. */
/** @typedef {[number, number, number]} Size Length, width and height. */
/** @typedef {[number, number]} Axis */
/**
 * @typedef {{ id: string, at: Pose, trail?: Pose[] | undefined, service?: string | undefined, passengers?: string[] | undefined,
 *   stop?: string | undefined, lap?: number | undefined, layoverUntil?: number | undefined }} Body
 * @typedef {{ trail?: Pose[] | undefined, trailTimes?: number[] | undefined, from?: number | string | undefined,
 *   to?: number | string | undefined, awaitingEntry?: boolean | undefined }} FootPart
 * @typedef {FootPart & { at?: Pose | undefined, footSegments?: FootPart[] | undefined }} FootRecord
 * @typedef {FootRecord & { agent: string, stage: string, service?: string | undefined, body?: string | undefined }} Rider
 * @typedef {{ tick: number, bodies?: Body[] | undefined, transit?: Rider[] | undefined }} Sample
 * @typedef {{ kind: string, actor: string, payload?: FootRecord | undefined }} WorldEvent
 * @typedef {{ id: string, a: Pose, b: Pose, start: number, end: number, stationary: boolean, x: number, right: number }} Leg
 */
/** @param {Pose[]} poses @param {number} i @returns {Pose} */
const pose = (poses, i) => /** @type {Pose} */ (poses[i]);

// Two oriented rectangles are clear if an axis separates their projections.
/** @param {Pose} a @param {Size} firstSize @param {Pose} b @param {Size} secondSize */
export function footprintsClear(a, firstSize, b, secondSize) {
  if (a[1] + firstSize[2] <= b[1] || b[1] + secondSize[2] <= a[1]) return true;
  /** @type {(at: Pose) => [Axis, Axis]} */
  const axes = at => [[Math.cos(at[3]), Math.sin(at[3])], [-Math.sin(at[3]), Math.cos(at[3])]];
  /** @type {Axis} */
  const offset = [b[0] - a[0], b[2] - a[2]];
  const axisA = axes(a), axisB = axes(b);
  /** @type {(a: Axis, b: Axis) => number} */
  const span = ([x, z], [u, v]) => Math.abs(x * u + z * v);
  /** @type {(axis: Axis, basis: [Axis, Axis], size: Size) => number} */
  const radius = (axis, basis, size) => (size[0] * span(axis, basis[0]) + size[1] * span(axis, basis[1])) / 2;
  return [...axisA, ...axisB].some(axis => span(axis, offset) >= radius(axis, axisA, firstSize) + radius(axis, axisB, secondSize));
}

/** @param {Pose} a @param {Pose} b @returns {Pose} */
function halfway(a, b) {
  const angle = b[3] - a[3];
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2,
    a[3] + Math.atan2(Math.sin(angle), Math.cos(angle)) / 2];
}

/** @param {Sample} sample @param {Record<string, Size> | undefined} sizes */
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
    for (const id of bus.passengers ?? []) {
      const rider = riders.get(id);
      if (rider?.body !== bus.id || rider.service !== bus.service) throw Error(id + " has an inconsistent seat on " + bus.id + " at tick " + sample.tick);
      riders.delete(id);
    }
  }
  if (riders.size) throw Error("Rider " + riders.keys().next().value + " is missing from the vehicle at tick " + sample.tick);
  for (let i = 0; i < 2 * steps - 1; i++) {
    const k = Math.floor(i / 2);
    const positions = bodies.map(({ at, trail }) => !trail ? at : i % 2 ? halfway(pose(trail, k), pose(trail, k + 1)) : pose(trail, k));
    for (let a = 0; a < bodies.length; a++) for (let b = 0; b < a; b++) {
      const first = /** @type {Body} */ (bodies[a]), second = /** @type {Body} */ (bodies[b]);
      if (footprintsClear(pose(positions, a), /** @type {Size} */ (sizes[first.id]), pose(positions, b), /** @type {Size} */ (sizes[second.id]))) continue;
      throw Error(first.id + " overlaps " + second.id + " at tick " + sample.tick + ", sample " + i);
    }
  }
}

// Each recorded pedestrian segment is linear in time. Check the closest
// approach during the part of the tick that both people are actually on foot.
/** @param {Sample} sample @param {WorldEvent[]} events @param {Map<string, Pose>} stationary @param {number} minimum */
function verifyWalkingTrails(sample, events, stationary, minimum) {
  /** @type {Leg[]} */
  const legs = [];
  /** @param {string} id @param {Pose} a @param {Pose} b @param {number} start @param {number} end */
  function add(id, a, b, start, end, stationary = false) {
    if (end > start) legs.push({ id, a, b, start, end, stationary, x: Math.min(a[0], b[0]), right: Math.max(a[0], b[0]) });
  }
  /** @param {string} id @param {FootRecord | undefined} record */
  function trace(id, record) {
    if (!record) return;
    for (const part of record.footSegments?.length ? record.footSegments : [record]) {
      const { trail, trailTimes: times, from, to } = part;
      if (!trail?.length || times?.length !== trail.length || part.awaitingEntry) continue;
      // A full trip uses place names in from/to. Foot segments use tick fractions.
      const offset = typeof from === "number" ? from : 0, span = typeof to === "number" ? to - offset : 1;
      for (let i = 1; i < trail.length; i++)
        add(id, pose(trail, i - 1), pose(trail, i), offset + span * /** @type {number} */ (times[i - 1]), offset + span * /** @type {number} */ (times[i]));
    }
  }
  /** @type {Set<string>} */
  const departed = new Set();
  for (const e of events) {
    if (e.kind === "presence.left") departed.add(e.actor);
    if (e.kind === "presence.arrived" || e.kind === "service.boarded") trace(e.actor, e.payload);
  }
  for (const p of sample.transit || []) if (p.stage !== "riding") trace(p.agent, p);
  if (!legs.length) return;
  for (const [id, at] of stationary) if (!departed.has(id)) add(id, at, at, 0, 1, true);
  legs.sort((a, b) => a.x - b.x);
  /** @param {number} i */
  const leg = i => /** @type {Leg} */ (legs[i]);
  for (let i = 0; i < legs.length; i++) {
    const a = leg(i);
    for (let j = i + 1; j < legs.length && leg(j).x < a.right + minimum; j++) {
      const b = leg(j), start = Math.max(a.start, b.start), end = Math.min(a.end, b.end);
      if (a.id === b.id || end <= start || (a.stationary && b.stationary)) continue;
      let squared = 0, dot = 0, speed = 0;
      for (let axis = 0; axis < 3; axis++) {
        /** @param {Pose} p */
        const at = p => /** @type {number} */ (p[axis]);
        const va = (at(a.b) - at(a.a)) / (a.end - a.start), vb = (at(b.b) - at(b.a)) / (b.end - b.start);
        const distance = at(a.a) - at(b.a) + va * (start - a.start) - vb * (start - b.start);
        const delta = (va - vb) * (end - start);
        squared += distance * distance; dot += distance * delta; speed += delta * delta;
      }
      const t = speed ? Math.max(0, Math.min(1, -dot / speed)) : 0;
      if (squared + t * (2 * dot + t * speed) < minimum * minimum)
        throw Error(a.id + " overlaps " + b.id + " on foot at tick " + sample.tick + ", fraction " + (start + t * (end - start)));
    }
  }
}

// Include people standing at their last arrival after their foot course has ended. Like the engine, a walker keeps
// standing on the street only at a spot declared for it (its start, or its spot at a place); anywhere else it goes in.
/** @param {{ minimum: number, starts?: Record<string, Pose>, spots?: Record<string, Pose[]> } | undefined} declaration */
export function pedestrianVerifier(declaration) {
  const stationary = new Map(Object.entries(declaration?.starts || {}));
  /** @param {string} id @param {Pose} at */
  const keepsSpot = (id, at) => [declaration?.starts?.[id], ...(declaration?.spots?.[id] || [])]
    .some(spot => !!spot && Math.hypot(at[0] - spot[0], at[1] - spot[1], at[2] - spot[2]) < (declaration?.minimum ?? 0));
  /** @param {Sample} sample @param {WorldEvent[]} events */
  return (sample, events) => {
    if (!declaration) return;
    const size = declaration.minimum, limit = size * (1 - 1e-6);
    /** @type {Map<string, [string, Pose][]>} */
    const cells = new Map();
    verifyWalkingTrails(sample, events, stationary, limit);
    for (const event of events) {
      if (event.kind === "presence.left") stationary.delete(event.actor);
      else if (event.kind === "presence.arrived" && event.payload?.at) {
        if (keepsSpot(event.actor, event.payload.at)) stationary.set(event.actor, event.payload.at);
        else stationary.delete(event.actor);
      }
    }
    /** @param {string} id @param {Pose} at */
    function place(id, at) {
      const x = Math.floor(at[0] / size), z = Math.floor(at[2] / size);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        for (const [other, p] of cells.get((x + dx) + "/" + (z + dz)) || []) {
          if (Math.hypot(at[0] - p[0], at[1] - p[1], at[2] - p[2]) < limit)
            throw Error(id + " overlaps " + other + " on foot at tick " + sample.tick);
        }
      }
      const key = x + "/" + z;
      const cell = cells.get(key) ?? [];
      cell.push([id, at]);
      cells.set(key, cell);
    }
    for (const [id, at] of stationary) place(id, at);
    for (const p of sample.transit || []) if (p.at && p.stage !== "riding") place(p.agent, p.at);
  };
}

// Each visit starts a single uninterrupted layover at the same pose.
/** @param {Record<string, { stop: string, dwell: number }> | undefined} terminals */
export function terminalVerifier(terminals) {
  /** @type {Map<string, { atStation: boolean, visited: boolean | undefined, at: Pose, lap: number, until: number | undefined }>} */
  const vehicles = new Map();
  /** @param {Sample} sample */
  return sample => {
    if (!terminals) return;
    for (const body of sample.bodies || []) {
      if (!body.service || !Object.hasOwn(terminals, body.service)) continue;
      const terminal = /** @type {{ stop: string, dwell: number }} */ (terminals[body.service]);
      const atStation = body.stop === terminal.stop;
      const previous = vehicles.get(body.id);
      const arrival = atStation && !previous?.atStation;
      const departure = previous?.atStation && !atStation;
      const lap = (previous?.lap || 0) + (arrival && previous?.visited ? 1 : 0);
      const until = arrival ? sample.tick + terminal.dwell : previous?.until;
      if (body.lap !== lap || body.layoverUntil !== (atStation ? until : undefined) ||
          (departure && sample.tick < /** @type {number} */ (until)) ||
          (atStation && previous?.atStation && body.at.some((v, i) => v !== previous?.at[i])))
        throw Error("Invalid terminal layover or lap for " + body.id + " at tick " + sample.tick);
      vehicles.set(body.id, { atStation, visited: atStation || previous?.visited, at: body.at, lap, until });
    }
  };
}
