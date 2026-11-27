const roadModes = new Set(["drive", "bus", "cycle", "cart", "mount"]);
const span = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const sameRide = (a, b) => a.mode === b.mode && a.rideId === b.rideId;

function direction({ from, to }) {
  const dx = to[0] - from[0], dz = to[2] - from[2], length = Math.hypot(dx, dz);
  return length > .00001 ? [dx / length, (to[1] - from[1]) / length, dz / length] : null;
}

// Pins for doors and bus stops split an otherwise straight lane. A corner can
// use the whole approach, while a change in bridge elevation stays a real vertex.
function collectLanes(legs) {
  const run = [];
  for (const leg of legs) {
    const previous = run.at(-1);
    if (leg.surface === "lane" && previous?.surface === "lane" && sameRide(previous, leg)) {
      const chord = span(previous.from, leg.to);
      if (Math.abs(chord - previous.length - leg.length) < .000001) {
        run[run.length - 1] = { ...previous, to: leg.to, length: chord };
        continue;
      }
    }
    run.push(leg);
  }
  return run;
}

function curveAt(curve, t) {
  return [0, 1, 2].map(axis =>
    ((curve.a[axis] * t + curve.b[axis]) * t + curve.c[axis]) * t + curve.start[axis]);
}

function makeTurn(start, end, enter, leave, dot, source, surface) {
  // These tangent handles reproduce a circular quarter turn to within 0.03%.
  const chord = Math.hypot(end[0] - start[0], end[2] - start[2]);
  if (chord < .00001) return null;
  const handle = chord * 2 / (3 * (1 + Math.sqrt(Math.max(0, (1 + dot) / 2))));
  const first = start.map((v, i) => v + enter[i] * handle);
  const last = end.map((v, i) => v - leave[i] * handle);
  const curve = {
    start,
    a: start.map((v, i) => -v + 3 * first[i] - 3 * last[i] + end[i]),
    b: start.map((v, i) => 3 * (v - 2 * first[i] + last[i])),
    c: start.map((v, i) => 3 * (first[i] - v)),
    distances: new Float64Array(17),
  };
  let previous = start, length = 0;
  for (let i = 1; i < curve.distances.length; i++) {
    const point = curveAt(curve, i / (curve.distances.length - 1));
    length += span(previous, point);
    curve.distances[i] = length;
    previous = point;
  }
  return { from: start, to: end, mode: source.mode, surface, ...(source.rideId && { rideId: source.rideId }), length, curve };
}

export function sampleTurn(leg, distance) {
  const { curve, length } = leg, ends = curve.distances;
  let lo = 1, hi = ends.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (ends[mid] < distance) lo = mid + 1;
    else hi = mid;
  }
  const t = (lo - 1 + (distance - ends[lo - 1]) / (ends[lo] - ends[lo - 1])) / (ends.length - 1);
  const tangent = axis => (3 * curve.a[axis] * t + 2 * curve.b[axis]) * t + curve.c[axis];
  const at = distance <= 0 ? [...leg.from] : distance >= length ? [...leg.to] : curveAt(curve, t);
  return { at, heading: Math.atan2(tangent(2), tangent(0)) };
}

function bend(incoming, outgoing, junction) {
  if (incoming.curve || outgoing.curve) return null;
  const enter = direction(incoming), leave = direction(outgoing);
  if (!enter || !leave) return null;
  const dot = Math.max(-1, Math.min(1, enter[0] * leave[0] + enter[2] * leave[2]));
  if (dot > .99999) return null;
  let approach = .38, exit = .38;
  if (junction) {
    const dx = outgoing.from[0] - incoming.to[0], dz = outgoing.from[2] - incoming.to[2];
    const cross = enter[0] * leave[2] - enter[2] * leave[0];
    if (Math.abs(cross) > .001) {
      // The directed graph joins two offset lane ends. Their diagonal connector
      // can point backwards on an inside turn. Intersect the actual lane tangents.
      const before = (dx * leave[2] - dz * leave[0]) / cross;
      const after = (enter[0] * dz - enter[2] * dx) / cross;
      const offset = Math.max(Math.abs(before), Math.abs(after));
      const radius = offset * (before > 0 ? 2.65 : 1.45);
      approach = Math.max(0, radius - before);
      exit = Math.max(0, radius - after);
    } else {
      // A marked end of a road joins opposite lanes with a half turn.
      approach = exit = 0;
    }
  } else if (dot < -.98) return null;
  const inLength = Math.hypot(incoming.to[0] - incoming.from[0], incoming.to[2] - incoming.from[2]);
  const outLength = Math.hypot(outgoing.to[0] - outgoing.from[0], outgoing.to[2] - outgoing.from[2]);
  const start = mix(incoming.to, incoming.from, Math.min(.46, approach / inLength));
  const end = mix(outgoing.from, outgoing.to, Math.min(.46, exit / outLength));
  const surface = junction ? "junction" : outgoing.surface === "parking" ? "parking" : incoming.surface;
  return makeTurn(start, end, enter, leave, dot, incoming, surface);
}

// Build geometry once for the chosen trip. The public road graph still owns
// connectivity, and walking, boarding, tracks and waterways keep their exact paths.
export function roundRoadTurns(raw) {
  if (!raw.some(leg => roadModes.has(leg.mode))) return raw;
  const legs = collectLanes(raw), result = [];
  let start = legs[0].from;
  for (let i = 0; i < legs.length; i++) {
    const incoming = legs[i];
    let next = i + 1;
    if (incoming.surface === "lane" && roadModes.has(incoming.mode)) {
      while (legs[next]?.surface === "junction" && !legs[next].curve && sameRide(incoming, legs[next])) next++;
      if (!legs[next] || legs[next].surface !== "lane") next = i + 1;
    }
    const outgoing = legs[next], junction = next > i + 1;
    const turn = outgoing && roadModes.has(incoming.mode) && sameRide(incoming, outgoing)
      ? bend(incoming, outgoing, junction) : null;
    const end = turn?.from || incoming.to;
    if (start === incoming.from && end === incoming.to) result.push(incoming);
    else if (span(start, end) > .000001) result.push({ ...incoming, from: start, to: end, length: span(start, end) });
    if (turn) {
      result.push(turn);
      start = turn.to;
      i = next - 1;
    } else start = legs[i + 1]?.from;
  }
  return result;
}
