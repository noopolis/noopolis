// A Simfile move names the driver and any companions. Presence events confirm who boarded.
const privateMode = name => {
  const mode = typeof name === "string" && name.trim().toLowerCase();
  if (mode === "car" || mode === "drive" || mode === "driving") return "car";
  return mode === "cart" ? "cart" : null;
};
const vehicleId = (driver, mode) => mode + ":" + driver;

export function vehicleDeclarations(world) {
  const routes = Object.entries(world.routes || {});
  if (!routes.some(([, route]) => !route.ride && privateMode(route.mode))) return null;
  const incoming = new Map();
  function edge(route, from, to, mode, clearance) {
    if (!incoming.has(to)) incoming.set(to, []);
    const edges = incoming.get(to);
    edges.push({ route, from, to, mode, clearance, first: !edges.some(edge => edge.from === from) });
  }
  // Unnamed native moves take the lexicographically first eligible route between their endpoints.
  for (const [id, spec] of routes.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
    const mode = !spec.ride && privateMode(spec.mode);
    edge(id, spec.from, spec.to, mode, spec.clearance);
    if (spec.direction !== "one_way") edge(id, spec.to, spec.from, mode, spec.clearance);
  }
  const moves = [], access = new Map(), owners = new Map(), sharedBodies = new Set();
  for (const [rule, spec] of Object.entries(world.rules || {})) {
    for (const action of Array.isArray(spec?.do) ? spec.do : []) {
      if (action.action !== "move") continue;
      const companions = action.with || [];
      for (const path of incoming.get(action.to) || []) {
        if (action.route ? action.route !== path.route : !path.first) continue;
        const clearance = path.clearance?.[action.agent];
        if (clearance?.blocked) continue;
        const driver = action.agent, id = path.mode && (clearance?.body || vehicleId(driver, path.mode));
        for (const rider of [action.agent, ...companions]) {
          if (!access.has(rider)) access.set(rider, []);
          access.get(rider).push({ from: path.from, to: path.to, driving: rider === driver && id });
        }
        if (!path.mode) continue;
        if (owners.has(id) && owners.get(id).driver !== driver) sharedBodies.add(id);
        moves.push({ rule, route: path.route, from: path.from, to: path.to, driver, companions, mode: path.mode, id });
        owners.set(id, { driver, mode: path.mode, id });
      }
    }
  }
  const parked = [];
  for (const owner of owners.values()) {
    if (sharedBodies.has(owner.id)) continue;
    const body = world.bodies?.[owner.id];
    if (body) { parked.push({ ...owner, place: body.place }); continue; }
    const start = world.presence?.[owner.driver];
    if (!start) continue;
    // Only show the initial car where all possible first drives agree, including a walk to its garage.
    const reachable = new Set([start]), origins = new Set();
    const edges = access.get(owner.driver);
    for (const place of reachable) {
      for (const next of edges) {
        if (next.from !== place) continue;
        if (next.driving === owner.id) origins.add(place);
        else reachable.add(next.to);
      }
    }
    if (origins.size === 1) parked.push({ ...owner, place: [...origins][0] });
  }
  return moves.length ? { moves, parked } : null;
}

export function trackPrivateVehicles(plan, actors, anchor, unmapped, parking) {
  if (!plan) return null;
  const byRule = new Map(), cars = new Map(), riding = new Map();
  const bay = (id, place) => parking?.[id]?.[anchor(place)] ?? parking?.[id]?.[place];
  for (const move of plan.moves) {
    if (!actors.has(move.driver)) continue;
    if (!byRule.has(move.rule)) byRule.set(move.rule, []);
    byRule.get(move.rule).push(move);
  }
  for (const car of plan.parked) if (actors.has(car.driver)) cars.set(car.id, car);
  return (events, agents, sample) => {
    const fired = new Map();
    const arrivals = new Map();
    const motions = new Map(agents.filter(a => a.from).map(a => [a.id, a]));
    for (const event of events) {
      if (event.kind === "rule.fired") {
        fired.set(event.event_id, event.payload.rule);
      } else if (event.kind === "presence.arrived") {
        const id = riding.get(event.actor), car = cars.get(id);
        if (car?.driver === event.actor && car.to === event.payload.place) {
          cars.set(id, { id, driver: car.driver, mode: car.mode, place: car.to });
          if (event.payload.motion) arrivals.set(id, event.payload.motion);
        }
        riding.delete(event.actor);
      } else if (event.kind === "presence.left" && !event.payload.service && privateMode(event.payload.mode)) {
        const rule = fired.get(event.cause_event_ids?.[0]);
        const move = byRule.get(rule)?.find(m => m.driver === event.actor && m.route === event.payload.route &&
          m.from === event.payload.place && (!event.payload.body || event.payload.body === m.id));
        if (!move || riding.has(event.actor)) continue;
        const { mode, from, to } = move;
        const id = event.payload.body ?? move.id, driver = event.payload.driver ?? move.driver;
        if (driver !== event.actor) continue;
        cars.set(id, { id, driver, mode, from, to });
        for (const actor of [driver, ...move.companions]) riding.set(actor, id);
      }
    }
    for (const [actor, id] of riding) {
      const pose = motions.get(actor), car = cars.get(id);
      if (!pose) continue;
      if (!pose.vehicleId) { pose.vehicleId = id; pose.driver = car.driver; }
      const from = bay(id, car.from), to = bay(id, car.to);
      if (from) pose.fromParking = from;
      if (to) pose.toParking = to;
    }
    const physical = new Map();
    for (const body of sample.bodies || []) if (cars.has(body.id)) physical.set(body.id, body);
    return [...cars.values()].map(car => {
      const { id, driver, mode } = car;
      const body = physical.get(id), place = body?.place ?? car.place;
      const state = { id, driver, mode, ...(body?.at && { at: body.at }), ...(body?.trail && { trail: body.trail }),
        ...(body?.waiting && { waiting: true }), ...(body?.navigation && { navigation: body.navigation }),
        ...(arrivals.has(id) && { arrivalMotion: arrivals.get(id) }) };
      if (place !== undefined) return { ...state, place: anchor(place), ...(bay(id, place) && { parking: bay(id, place) }),
        ...(unmapped.has(place) && { offstage: true }) };
      const pose = motions.get(driver);
      return { ...state, from: anchor(car.from), to: anchor(car.to), progress: pose.progress,
        ...(pose.fromParking && { fromParking: pose.fromParking }), ...(pose.toParking && { toParking: pose.toParking }),
        route: pose.route, departedAt: pose.departedAt, ...(pose.motion && { motion: pose.motion }), ...(pose.offstage && { offstage: true }) };
    });
  };
}
