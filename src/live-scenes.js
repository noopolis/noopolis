import { buildingLocator, graphLocator, streetLocator } from "./live-anchors.js";
import { sceneArchitecture } from "./architecture-kits.js";
import { smooth } from "./live-frame.js";
import { liveLayer } from "./live-layer.js";
import { createStreetRouter } from "./street-paths.js";
import { streetPose, streetServices, walkwayMesh } from "./street-movement.js";
import { trafficInstances } from "./traffic-models.js";
import { streetFleet } from "./street-vehicles.js";
import { createCityWeather } from "./city-weather.js";
import { streetWeatherSurface, buildingWeatherSurface } from "./city-weather-surface.js";
import { streetLampPools } from "./street-lights.js";
import { publicMode } from "./street-transit-world.js";
import { recordedWaitingPlaces, waitingRiders } from "./street-platform-crowd.js";

// Each world engine keeps its own camera and scene. These adapters say where its places are,
// which seated figures a live agent replaces, and where the weather has to stay outside.
const atSeat = (pose) => pose.seated && !pose.moving;

export function streetLive(canvas, city, project, resolve) {
  const layer = liveLayer(canvas, project), lookup = streetLocator(city, project, resolve);
  const router = city.streetRouter || createStreetRouter(city), people = new Map(project.people.map(p => [p.id, p]));
  const locations = new Map(), stationary = new Map(), byId = new Map(), vehiclePoses = new Map(), seats = new WeakMap();
  const scale = city.residentScale ?? 1;
  const architecture = sceneArchitecture(project);
  const streetLamps = streetLampPools(city);
  let weather;
  const fleet = streetFleet(router, locate, scale);
  let poses = [], outside = [], traffic = [], missing = "", paths = null, bedtime = false;
  let recordedPlaces;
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
      const vehicles = new Map(), managed = city.transit?.managed || new Set();
      for (const body of layer.frame?.vehicles || []) {
        if (!publicMode(body.mode) || !body.service || body.offstage || body.at?.length !== 4) continue;
        if (city.transit?.explicit && !city.transit.modes.has(body.mode)) continue;
        vehicles.set(body.id,body);
      }
      const agents = layer.frame?.agents || [], queue = layer.frame?.physicalWalk ? new Map() : waitingRiders(agents, city.transit);
      if (queue.size) recordedPlaces ??= recordedWaitingPlaces(project, router);
      const minute = layer.motion?.minute;
      bedtime = minute !== undefined && (minute >= 22 * 60 || minute < 6 * 60);
      poses = agents.map(agent => {
        const previous = stationary.get(agent.id);
        if (!agent.moving && !agent.offstage && previous?.place === agent.place && previous?.bedtime === bedtime && previous) return previous.pose;
        const legacy = cars.get(agent.vehicleId);
        const aboard = vehicles.get(agent.vehicleId);
        const rider = aboard ? { ...agent, vehicleAt: aboard.at, vehicleMode: aboard.mode } : queue.has(agent.id) ? { ...agent, queueIndex: queue.get(agent.id) }
          : legacy?.origin ? { ...agent, fromParking: legacy.fromParking, toParking: legacy.toParking } : agent;
        const physical = agent.service && city.transit?.physicalStops.get(agent.service);
        let pose = streetPose(rider, locate, router, people.get(agent.id), scale, physical, recordedPlaces);
        if (agent.moving && pose.mode === "walk" && !pose.offstage && (agent.at || agent.stage === "waiting")) {
          const advancing = agent.footMoving ?? (agent.navigation !== "crowded" && agent.navigation !== "blocked");
          pose.footFlow = agent.stage === "waiting" || !advancing ? "waiting" : "walking";
        }
        if (!agent.moving && !agent.offstage) {
          const bed = bedtime && pose.household && lookup.bed(pose.household, agent.id);
          if (bed) pose = { ...pose, ...bed, seated: false, posture: "sleeping" };
          stationary.set(agent.id, { place: agent.place, bedtime, pose });
        }
        return pose;
      });
      byId.clear();
      for (const pose of poses) byId.set(pose.id, pose);
      outside = poses.filter(p => !p.offstage && !p.inside);
      const nativeRail = [...vehicles.values()].some(body => body.mode !== "bus");
      const visible = outside.filter(p => !p.onboard && !(cars.has(p.vehicleId) && (p.mode === "drive" || p.mode === "cart")) &&
        !(publicMode(p.mode) && (city.transit?.explicit || managed.has(p.mode) || (p.mode === "rail" && nativeRail))));
      const serviceBodies = Array.from(vehicles.values(), body => {
        const stops = city.transit?.names.get(body.service);
        return { ...body, vehicleId: body.id, stopName: stops?.get(body.stop), nextStopName: stops?.get(body.nextStop),
          at: body.at.slice(0, 3), heading: body.at[3], scale };
      });
      const ambient = !nativeRail && city.transit?.odometer !== false ? streetServices(router,layer.frame?.trafficDistance,scale) : [];
      traffic = visible.concat(fleet.poses(cars,byId),serviceBodies,ambient);
      vehiclePoses.clear();
      for (const item of traffic) if (item.vehicleId && (item.driver || item.service)) vehiclePoses.set(item.vehicleId, item);
      const gap = poses.find(p => p.unrouted);
      missing = gap ? "No mapped " + gap.mode + " route from " + gap.from + " to " + gap.to : "";
    },
    agentPose(id) {
      const p = byId.get(id), driving = p?.vehicleId && !p.parkingPlace && (p.mode === "drive" || p.mode === "cart");
      const car = driving && vehiclePoses.get(p.vehicleId);
      return car ? { ...p, at: car.at, heading: car.heading } : p;
    },
    get vehicles() { return vehiclePoses; },
    trackingPose(entry) {
      if (entry.type === "vehicle") return vehiclePoses.get(entry.vehicleId);
      return layer.frame ? this.agentPose(entry.id) : locate(undefined, entry.id);
    },
    get warning() { return missing; },
    get bedtime() { return bedtime; },
    get lighting() { return layer.lighting; },
    get motion() { return layer.motion; },
    atmosphere(camera) {
      const frame = layer.frame;
      if (!frame) return null;
      if (frame.weather) weather ??= createCityWeather({ ...streetWeatherSurface(city), seed: project.id });
      const sky = frame.weather ? weather(frame, camera) : null;
      const lamps = streetLamps(frame.daylight);
      return lamps.count ? { ...sky, lamps } : sky;
    },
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
    paint(overlay) {
      if (!layer.frame) return;
      const open = smooth(0.35, 0.8, overlay?.amount || 0);
      layer.paint({ worldAgents: outside.length +
          (open ? poses.filter(p => !atSeat(p) && p.inside?.id === overlay.id && p.inside.floor === overlay.inside.index).length : 0) }, []);
    },
    dispose: layer.dispose,
  };
}

export function buildingLive(canvas, b, project) {
  const layer = liveLayer(canvas, project), architecture = sceneArchitecture(project);
  const children = new Set(project.people.filter(p => p.householdRole === "child").map(p => p.id));
  let shifts = new Map(),
    scene, weather, weatherLayout,
    poses = [];
  const locate = buildingLocator(b, project, b.summit ? (floor) => shifts.get(floor) || [0, 0] : undefined);
  return {
    set: layer.set,
    get lighting() { return layer.lighting; },
    get motion() { return layer.motion; },
    atmosphere(camera) {
      if (!layer.frame?.weather || !scene) return null;
      const layout = scene.layout || "building";
      if (weatherLayout !== layout) {
        weatherLayout = layout;
        weather = createCityWeather({ ...buildingWeatherSurface(b, scene), seed: project.id });
      }
      return weather(layer.frame, camera);
    },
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
    traffic(position) {
      if (!layer.frame) return [];
      const walkers = [];
      for (const pose of poses) {
        if (pose.offstage || atSeat(pose)) continue;
        const alpha = !pose.inside || b.summit ? 1 : 1 - Math.min(1, Math.abs(position - pose.inside.floor) * 1.6);
        if (alpha > .02) walkers.push({ ...pose, mode: "walk", child: children.has(pose.id), alpha });
      }
      const traffic = trafficInstances(walkers, architecture);
      layer.paint({ worldAgents: traffic.length }, []);
      return traffic;
    },
    dispose: layer.dispose,
  };
}

export function graphLive(canvas, project) {
  const layer = liveLayer(canvas, project);
  return {
    set: layer.set,
    paint(state, visible, ownerId, elements) {
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      const poses = layer.poses(graphLocator(project, visible, ownerId));
      const away = new Set(poses.filter((pose) => !atSeat(pose)).map((pose) => pose.id));
      for (const [id, el] of elements) el.classList.toggle("live-away", away.has(id));
      if (!layer.frame) return;
      const sprites = poses.filter((pose) => !atSeat(pose) && !pose.offstage)
        .map((pose) => ({ pose, at: pose.at, alpha: 1 }));
      layer.paint({ w, h, project: ([x, , y]) => ({ x, y, depth: y }),
        size: Math.max(20, Math.min(30, 24 * Math.sqrt(state.zoom))) }, sprites);
    },
    dispose: layer.dispose,
  };
}
