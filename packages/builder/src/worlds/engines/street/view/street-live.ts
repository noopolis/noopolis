// @ts-nocheck
import { streetLocator } from "../../../shared/three/live-anchors.ts";
import { footFlowState } from "../../../shared/view/street-foot-flow.ts";
import { sceneArchitecture } from "@noopolis/model";
import { smooth } from "../../../contract/live-frame.ts";
import { liveLayer } from "../../../shared/view/live-layer.ts";
import { atSeat } from "../../../shared/layout/live-pose.ts";
import { createStreetRouter } from "../three/street-paths.ts";
import { streetPose, streetServices, walkwayMesh } from "../three/street-movement.ts";
import { streetFleet } from "../layout/street-vehicles.ts";
import { streetLampPools } from "../layout/street-lights.ts";
import { recordedWaitingPlaces, waitingRiders } from "../layout/street-platform-crowd.ts";
import { trafficInstances } from "../../../shared/three/traffic-models.ts";
import { createCityWeather } from "../../../shared/layout/city-weather.ts";
import { streetWeatherSurface } from "../../../shared/three/city-weather-surface.ts";
import { publicMode } from "../three/street-transit-world.ts";

// The street engine keeps its own camera and scene. This adapter says where its places are,
// which seated figures a live agent replaces, and where the weather has to stay outside.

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
        if (pose.mode === "walk" && !pose.offstage) pose.footFlow = footFlowState(agent);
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
