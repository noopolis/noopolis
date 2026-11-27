import { buildingLocator, graphLocator, streetLocator } from "./live-anchors.js";
import { sceneArchitecture } from "./architecture-kits.js";
import { smooth } from "./live-frame.js";
import { liveLayer } from "./live-layer.js";
import { projectOrbit } from "./orbit-camera.js";
import { createStreetRouter } from "./street-paths.js";
import { streetPose, streetServices, walkwayMesh } from "./street-movement.js";
import { trafficInstances } from "./traffic-models.js";
import { streetFleet } from "./street-vehicles.js";
import { streetWeatherGround } from "./street-weather-ground.js";

// Each world engine keeps its own camera and scene. These adapters say where its places are,
// which seated figures a live agent replaces, and where the weather has to stay outside.
const atSeat = (pose) => pose.seated && !pose.moving;
const avatarSize = camera => camera.scale * .55;
const raised = (perimeter, top) => [...perimeter, ...perimeter.map(([x, , z]) => [x, top, z])];

function curbQueue(agents) {
  const sizes = new Map(), positions = new Map();
  const atStop = agents.filter(a => a.stage === "waiting" || a.stage === "access");
  atStop.sort((a, b) => Number(b.stage === "waiting") - Number(a.stage === "waiting") || a.id.localeCompare(b.id));
  for (const agent of atStop) {
    const key = agent.service + "/" + agent.board, index = sizes.get(key) || 0;
    positions.set(agent.id, index);
    sizes.set(key, index + 1);
  }
  return positions;
}

export function streetLive(canvas, city, project, resolve) {
  const layer = liveLayer(canvas, project), lookup = streetLocator(city, project, resolve);
  const router = createStreetRouter(city), people = new Map(project.people.map(p => [p.id, p]));
  const locations = new Map(), stationary = new Map(), byId = new Map(), seats = new WeakMap();
  const scale = city.residentScale ?? 1;
  const architecture = sceneArchitecture(project);
  const streetLevel = city.buildings.values().next().value?.shell.base || 0;
  const ground = streetLevel + .02, groundFrom = streetWeatherGround(city, ground);
  const fleet = streetFleet(router, locate, scale);
  let poses = [], outside = [], traffic = [], missing = "", paths = null;
  function locate(key, id) {
    let byPlace = locations.get(id);
    if (!byPlace) locations.set(id, byPlace = new Map());
    if (!byPlace.has(key)) byPlace.set(key, lookup(key, id));
    return byPlace.get(key);
  }
  return {
    set(frame) {
      layer.set(frame);
      const cars = fleet.prepare(layer.frame?.vehicles);
      const buses = new Map();
      for (const bus of layer.frame?.vehicles || []) {
        if (bus.mode === "bus" && bus.service && bus.at?.length === 4 && !bus.offstage) buses.set(bus.id, bus);
      }
      const agents = layer.frame?.agents || [], queue = curbQueue(agents);
      poses = agents.map(agent => {
        const previous = stationary.get(agent.id);
        if (!agent.moving && !agent.offstage && previous?.place === agent.place && previous) return previous.pose;
        const legacy = cars.get(agent.vehicleId);
        const aboard = buses.get(agent.vehicleId);
        const rider = aboard ? { ...agent, vehicleAt: aboard.at } : queue.has(agent.id) ? { ...agent, queueIndex: queue.get(agent.id) }
          : legacy?.origin ? { ...agent, fromParking: legacy.fromParking, toParking: legacy.toParking } : agent;
        const pose = streetPose(rider, locate, router, people.get(agent.id), scale);
        if (!agent.moving && !agent.offstage) stationary.set(agent.id, { place: agent.place, pose });
        return pose;
      });
      byId.clear();
      for (const pose of poses) byId.set(pose.id, pose);
      outside = poses.filter(p => !p.offstage && !p.inside);
      const visible = outside.filter(p => !p.onboard && !(cars.has(p.vehicleId) && (p.mode === "drive" || p.mode === "cart")));
      const serviceBodies = Array.from(buses.values(), bus => ({ ...bus, vehicleId: bus.id,
        at: bus.at.slice(0, 3), heading: bus.at[3], scale }));
      traffic = visible.concat(fleet.poses(cars, byId), serviceBodies, streetServices(router, layer.frame?.trafficDistance, scale));
      const gap = poses.find(p => p.unrouted);
      missing = gap ? "No mapped " + gap.mode + " route from " + gap.from + " to " + gap.to : "";
    },
    get warning() { return missing; },
    get lighting() { return layer.lighting; },
    network(overlay, show) {
      if (!show) return overlay;
      paths ??= walkwayMesh(router);
      const section = overlay || { id: "@walkways", first: 0, end: 0, layers: [] };
      return { ...section, layers: [...section.layers, { mesh: paths, alpha: 1 }] };
    },
    traffic(overlay) {
      const interior = overlay?.amount > .5 ? poses.filter(p => !p.offstage && !atSeat(p) &&
        p.inside?.id === overlay.id && p.inside.floor === overlay.inside.index) : [];
      return trafficInstances(interior.length ? traffic.concat(interior) : traffic, architecture);
    },
    // An agent who left this floor must also disappear from its furnished seats.
    prepare(overlay) {
      if (!overlay) return;
      function absent(mesh, floor) {
        if (!layer.frame || !mesh.figures?.size) return;
        const previous = seats.get(mesh), hidden = [];
        for (const id of mesh.figures.keys()) {
          const pose = byId.get(id);
          if (pose && (!atSeat(pose) || pose.inside?.id !== overlay.id || pose.inside.floor !== floor)) hidden.push(id);
        }
        if (previous && hidden.length === previous.size && hidden.every(id => previous.has(id))) return previous;
        const next = new Set(hidden);
        seats.set(mesh, next);
        return next;
      }
      for (const part of overlay.layers) if (part.floor !== undefined) {
        part.hidden = absent(part.mesh, part.floor);
        if (part.floor === overlay.inside.index) overlay.hidden = part.hidden;
      }
    },
    paint(camera, overlay) {
      if (!layer.frame) return;
      const open = smooth(0.35, 0.8, overlay?.amount || 0);
      const masks = overlay && open > 0
        ? [{ points: raised(overlay.perimeter, overlay.inside.ceiling), alpha: open }] : [];
      layer.paint({ w: camera.w, h: camera.h, project: camera.project, ground, masks,
        visibleGround: layer.frame.weather?.wet >= .04 ? groundFrom(camera) : undefined,
        bounds: city.bounds, size: avatarSize(camera), worldAgents: outside.length +
          (open ? poses.filter(p => !atSeat(p) && p.inside?.id === overlay.id && p.inside.floor === overlay.inside.index).length : 0) }, []);
    },
    dispose: layer.dispose,
  };
}

export function buildingLive(canvas, b, project) {
  const layer = liveLayer(canvas, project);
  let shifts = new Map(),
    scene,
    poses = [];
  const locate = buildingLocator(b, project, b.summit ? (floor) => shifts.get(floor) || [0, 0] : undefined);
  return {
    set: layer.set,
    get lighting() { return layer.lighting; },
    // Summit decks are drawn apart, so poses follow the scene that is about to be drawn.
    prepare(next) {
      if (!layer.frame) return null;
      if (scene !== next) {
        scene = next;
        shifts = new Map();
        if (b.summit)
          for (const { room, center } of scene.labels)
            if (center && !shifts.has(room.floor)) shifts.set(room.floor, [center[0] - room.x, center[2] - room.z]);
      }
      poses = layer.poses(locate);
      return new Set(poses.filter((pose) => !atSeat(pose)).map((pose) => pose.id));
    },
    paint(camera, walls, position, bounds) {
      if (!layer.frame) return;
      const sprites = [];
      for (const pose of poses) {
        if (pose.offstage || atSeat(pose)) continue;
        const alpha = !pose.inside || b.summit ? 1 : 1 - Math.min(1, Math.abs(position - pose.inside.floor) * 1.6);
        sprites.push({ pose, at: pose.at, alpha });
      }
      const masks = walls.filter((wall) => wall.perimeter).map((wall) => ({
        points: raised(wall.perimeter, wall.perimeter[0][1] + (b.summit ? 2.2 : 1.9)),
        alpha: wall.outlineOpacity ?? 1,
      }));
      layer.paint({ w: camera.w, h: camera.h, project: camera.project, ground: 0.08, masks, bounds,
        outdoor: 1 - smooth(0.5, 0.95, (camera.scale * b.rw) / camera.w), size: avatarSize(camera) }, sprites);
    },
    dispose: layer.dispose,
  };
}

export function graphLive(canvas, project) {
  const layer = liveLayer(canvas, project);
  return {
    set: layer.set,
    paint(state, layout, visible, ownerId, elements) {
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      const poses = layer.poses(graphLocator(project, visible, ownerId));
      const away = new Set(poses.filter((pose) => !atSeat(pose)).map((pose) => pose.id));
      for (const [id, el] of elements) el.classList.toggle("live-away", away.has(id));
      if (!layer.frame) return;
      const gain = layout.unit * state.zoom;
      const project3d = ([x, y, z]) => {
        const p = projectOrbit({ x, y, z }, state.yaw, state.tilt, state.orthographic);
        return { x: w / 2 + state.orbitPan.x + p.x * gain, y: h / 2 + state.orbitPan.y + p.y * gain, depth: p.z };
      };
      const sprites = poses.filter((pose) => !atSeat(pose) && !pose.offstage)
        .map((pose) => ({ pose, at: pose.at, alpha: 1 }));
      layer.paint({ w, h, project: project3d, place: ([x, , y]) => ({ x, y, depth: y }), ground: -2,
        bounds: [-184, 184, -184, 184], outdoor: 0.7,
        size: Math.max(20, Math.min(30, 24 * Math.sqrt(state.zoom))) }, sprites);
    },
    dispose: layer.dispose,
  };
}
