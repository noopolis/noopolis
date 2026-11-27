import { sampleWeather } from "./weather-package.js";
import { sampleDaylight } from "./daylight-package.js";
import { parse } from "yaml";
import { trackPrivateVehicles, vehicleDeclarations } from "./live-fleet.js";

// Both clocks advance once per step. The scene only receives observations.
export function openLiveSession(input, engines) {
  const { world: source, manifests, seed, settings } = input;
  const world = engines.createBrowserWorld(source, { runId: "noopolis-live", seed, ticks: settings.ticks });
  const organization = settings.worldOnly ? null : engines.createBrowserOrganization(manifests, { seed, root: input.organizationRoot });
  const actors = new Set(organization?.agentIds);
  const transitTimes = new Map();
  const anchor = id => settings.anchors?.[id] || id;
  const missing = new Set(settings.unmapped || []);
  const plan = input.privateVehicles === undefined ? vehicleDeclarations(parse(source)) : input.privateVehicles;
  const fleet = trackPrivateVehicles(plan, actors, anchor, missing, settings.parking);
  let observed = {};
  function step(loop = 0) {
    const { actions, messages } = organization?.step(world.tick, observed) || { actions: [], messages: [] };
    const { sample, events, actResults } = world.step(actions);
    observed = Object.fromEntries(input.publicVariables.map(key => [key, sample.variables[key]]));
    if (world.done) events.push(...world.finish());
    const agents = [];
    const departing = new Set(events.filter(event => event.kind === "presence.left").map(event => event.actor));
    const arrivals = new Map(events.filter(event => event.kind === "presence.arrived" && event.payload.motion)
      .map(event => [event.actor, event.payload.motion]));
    for (const [place, ids] of Object.entries(sample.occupancy))
      for (const id of ids) {
        if (!actors.has(id)) throw Error("Simfile places unknown Spawnfile agent " + id + ".");
        transitTimes.delete(id);
        agents.push({ id, place: anchor(place), ...(arrivals.has(id) && { arrivalMotion: arrivals.get(id) }),
          ...(missing.has(place) ? { offstage: true } : {}) });
      }
    for (const { agent: id, from, to, route, mode, ticksRemaining, progress, departedAt, motion, body, driver,
      service, board, alight, stage, stageProgress } of sample.transit) {
      if (!actors.has(id)) throw Error("Simfile moves unknown Spawnfile agent " + id + ".");
      const duration = departing.has(id) ? ticksRemaining : transitTimes.get(id) ?? ticksRemaining;
      transitTimes.set(id, duration);
      agents.push({ id, from: anchor(from), to: anchor(to), progress: progress ?? 1 - ticksRemaining / duration,
        ...(route ? { route, departedAt: departedAt ?? sample.tick - (duration - ticksRemaining) } : {}),
        ...(motion ? { motion } : {}), ...(arrivals.has(id) && { arrivalMotion: arrivals.get(id) }),
        ...(mode ? { mode: mode.toLowerCase() } : {}),
        ...(service && { service, board, alight, stage, stageProgress }),
        ...(body && (service ? { vehicleId: body } : actors.has(driver) && { vehicleId: body, driver })),
        ...(missing.has(from) || missing.has(to) ? { offstage: true } : {}) });
    }
    const vehicles = fleet?.(events, agents, sample) ?? [];
    for (const body of sample.bodies ?? []) if (body.service) vehicles.push(body);
    const trafficDistance = sample.variables.street_traffic_distance;
    const daylight = sampleDaylight(sample.variables);
    const frame = { tick: sample.tick, loop, agents, weather: sampleWeather(sample.variables),
      ...(daylight && { daylight, simTime: sample.sim_time }),
      ...(vehicles?.length ? { vehicles } : {}), ...(Number.isFinite(trafficDistance) ? { trafficDistance } : {}) };
    return { frame, sample, events, actions, messages, actResults, done: world.done };
  }
  return { step, warnings: [...settings.warnings, ...world.warnings], organization };
}

export function recordedTick({ frame, sample, events, actions, messages, actResults }) {
  const vehicles = frame?.vehicles?.map(({ at, trail, motion, arrivalMotion, ...vehicle }) => vehicle);
  return JSON.stringify({ sample, events, actions, messages, actResults, ...(vehicles?.length && { vehicles }) }) + "\n";
}

export function attachLiveWorker(port, engines) {
  let session, input, loop = 0;
  port.onmessage = ({ data }) => {
    try {
      if (data.type === "record") {
        const take = openLiveSession(data.input, engines);
        let chunk = "";
        for (let tick = 0; tick < data.input.settings.ticks; tick++) {
          chunk += recordedTick(take.step());
          if (chunk.length >= 65536) { port.postMessage({ type: "chunk", chunk }); chunk = ""; }
        }
        if (chunk) port.postMessage({ type: "chunk", chunk });
        port.postMessage({ type: "complete" });
        return;
      }
      if (data.type === "open") {
        input = data.input;
        session = openLiveSession(input, engines);
        loop = 0;
      } else if (data.type === "restart" || data.type === "loop") {
        session = openLiveSession(input, engines);
        loop = data.type === "loop" ? loop + 1 : 0;
      } else if (data.type !== "step") throw Error("Unknown live simulation command.");
      const { frame, sample, events, messages, actResults, done } = session.step(loop);
      port.postMessage({ type: "frame", frame, simTime: sample.sim_time, localMinute: frame.daylight?.minute ?? sample.variables.local_minute, events: events.filter((event) => event.kind !== "clock.sync"),
        messages, actResults, done, warnings: session.warnings });
    } catch (error) {
      port.postMessage({ type: "error", message: error instanceof Error ? error.message : String(error) });
    }
  };
}
