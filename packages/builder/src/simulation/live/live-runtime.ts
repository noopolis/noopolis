import { isHearingEvent, openHearing } from "./live-hearing.ts";
import { sampleWeather, sampleDaylight, mergeRoadChanges, type RoadChange } from "@noopolis/model";
import { parse } from "yaml";
import { trackPrivateVehicles, vehicleDeclarations, type FleetWorld } from "./live-fleet.ts";
import { stopFlowTracker } from "./live-stop-flows.ts";
import { createActQueue, stoppedRiders } from "./live-acts.ts";
import { footObservation } from "./live-foot-observation.ts";
import { populationSteps } from "./live-population-seek.ts";
import { populationDay, shiftBoundary } from "./live-population-day.ts";
import { openingRiders } from "./opening-riders.ts";
import { sceneCapture, sendScene } from "./live-scene.ts";
import { recordRun } from "./live-record.ts";
import { openPasses, passOpening, passStart, wholeDay } from "./live-passes.ts";
import { decisionStops, decisionTicks } from "./live-seek-decisions.ts";
import { isTransmissionEvent, openTransmissions } from "./live-transmissions.ts";
import { liveAccidents } from "./live-accidents.ts";
import { throughStreets } from "./live-through-traffic.ts";
export { recordedTick } from "./live-recorded-tick.ts";
import type { AppliedActs, BrowserEngines, EventPayload, FrameAgent, FrameVehicle, LiveFidelity, LiveFrame, LiveSession, LiveStep, RecordSink, SessionInput, SessionSettings, SessionTrafficMeta, SimEvent, SimSample, WorkerPort } from "./live-types.ts";
export type { LiveSession, LiveStep, WorkerCommand, WorkerPort } from "./live-types.ts";
export function trafficForSession(settings: SessionSettings | undefined): SessionTrafficMeta | undefined {
  if (!settings || !(settings.trafficSignals?.length || settings.trafficRoad || Object.keys(settings.trafficPlaces ?? {}).length)) return;
  return { driveSide: settings.trafficDriveSide ?? "right", signals: settings.trafficSignals ?? [], places: settings.trafficPlaces ?? {}, ...(settings.trafficRoad && { road: settings.trafficRoad }) };
}
/** The session the dock plays: open-ended in passes from the one holding `from`, or the `ticks` the design sets. */
export function playLiveSession(input: SessionInput, engines: BrowserEngines, from = 0): LiveSession {
  const passTicks = input.settings.passTicks;
  return passTicks ? openPasses(input, passTicks, (pass) => openLiveSession(pass, engines), from) : openLiveSession(input, engines);
}
// One Simfile world of `settings.ticks` ticks, as `simfile run --local` plays it. Both clocks advance once per step.
// Given `replay`, each step submits the body acts a live run applied at that tick instead of the queued ones.
export function openLiveSession(input: SessionInput, engines: BrowserEngines, wasmCore = true, record: boolean | RecordSink = false,
  replay?: readonly AppliedActs[]): LiveSession {
  const { world: source, worldFiles, manifests, seed, settings } = input;
  const world = engines.createBrowserWorld(source, { runId: "noopolis-live", seed, ticks: settings.ticks, wasmCore, ...(settings.flowDetail && { flowDetail: settings.flowDetail }), ...(worldFiles && { files: worldFiles }), record: record || !!settings.sceneDesign, ...(input.inputTape && { inputTape: input.inputTape }) });
  const options = { sourcePath: "Simfile", ...(engines.simfileEngine && { engine: engines.simfileEngine }) };
  const scene = sceneCapture(input, engines.simfileEngine, () => world.record?.(options) ?? []);
  const replayed = replay && new Map(replay.map((entry) => [entry.tick, entry.acts])), applied: AppliedActs[] = [];
  const organization = settings.worldOnly ? null : engines.createBrowserOrganization(manifests, { seed, root: input.organizationRoot });
  const acts = createActQueue();
  const hearing = settings.hearing && openHearing(settings.hearing, acts.add);
  const tx = openTransmissions(settings.transmissions ?? [], { minutesPerTick: input.minutesPerTick ?? 1 }, settings.crowdHomes, input.transmissionsBefore);
  const actors = new Set(organization?.agentIds), cohortIds = new Set(input.cohortIds ?? []), tourCohorts = new Set(input.groupMeta?.tourCohorts ?? []);
  const crowdGroupRate = input.groupMeta?.crowdGroupRate ?? 0, hasDeclaredGroups = Boolean(input.groupMeta);
  const isCohortMember = (id: string): boolean => {
    const dot = id.indexOf(".");
    return dot > 0 && cohortIds.has(id.slice(0, dot));
  };
  const transitTimes = new Map<string, number>();
  const anchor = (id: string | undefined): string | undefined => (id === undefined ? id : settings.anchors?.[id] || id);
  const missing = new Set(settings.unmapped || []);
  const plan = input.privateVehicles === undefined ? vehicleDeclarations(parse(source) as FleetWorld) : input.privateVehicles;
  const fleet = trackPrivateVehicles(plan, actors, anchor, missing, settings.parking), stopFlows = stopFlowTracker(settings.flowDetail === "v1", input.stopDwells, id => actors.has(id));
  const parkedByPlace = new Map<string, Map<string, number>>(), sessionTraffic = trafficForSession(settings), through = throughStreets(input), underWay = settings.underWay && openingRiders(settings.underWay);
  const accidents = liveAccidents(input, sessionTraffic, changes => world.scheduleNavigation(changes));
  let observed: Record<string, number | undefined> = {}, stopped: ReadonlySet<string> = new Set();
  function buildStep(sample: SimSample, events: SimEvent[],
    actions: unknown[], messages: unknown[], actResults: unknown[], loop: number): LiveStep {
    populationDay(input, sample, events); through?.add(sample); accidents?.(sample, events);
    const agents: FrameAgent[] = [];
    const departing = new Set(events.filter(event => event.kind === "presence.left").map(event => event.actor));
    const arrivals = new Map<string | undefined, EventPayload>(), transfers = new Map<string | undefined, EventPayload>();
    for (const event of events) {
      if (event.kind === "presence.arrived") arrivals.set(event.actor, event.payload);
      else if (event.kind === "service.boarded") transfers.set(event.actor, event.payload);
      else if (event.kind === "profile.switched") {
        const p = event.payload as { place?: string; from?: string; to?: string; parked?: boolean; reclaimed?: boolean };
        if (typeof p.place === "string" && p.place) {
          const place = p.place;
          const adjust = (profileId: string | undefined, delta: number): void => {
            if (!profileId) return;
            let row = parkedByPlace.get(place);
            if (!row) {
              if (delta <= 0) return;
              parkedByPlace.set(place, (row = new Map()));
            }
            const next = Math.max(0, (row.get(profileId) ?? 0) + delta);
            if (next === 0) row.delete(profileId);
            else row.set(profileId, next);
            if (row.size === 0) parkedByPlace.delete(place);
          };
          if (p.parked) adjust(p.from, 1); if (p.reclaimed) adjust(p.to, -1);
        }
      }
    }
    function endOfLeg(id: string): Pick<FrameAgent, "arrivalMotion" | "arrivalFoot"> | undefined {
      const arrival = arrivals.get(id), transfer = transfers.get(id);
      const leg = arrival || transfer; if (!leg) return;
      const foot = footObservation(leg);
      return { ...(arrival?.motion && { arrivalMotion: arrival.motion }), ...(foot && { arrivalFoot: foot }) };
    }
    for (const [place, ids] of Object.entries(sample.occupancy))
      for (const id of ids) {
        if (!actors.has(id) && !isCohortMember(id)) throw Error("Simfile places unknown Spawnfile agent " + id + ".");
        transitTimes.delete(id);
        agents.push({ id, place: anchor(place), ...endOfLeg(id),
          ...(missing.has(place) ? { offstage: true } : {}) });
      }
    const activeGroups = new Set<string>();
    const tourLeaders = new Map<string, { id: string; index: number }>();
    let recordedCohortMoving = 0;
    for (const trip of sample.transit) {
      if (trip.group) {
        activeGroups.add(trip.group);
        const hash = trip.group.indexOf("#");
        if (hash > 0 && tourCohorts.has(trip.group.slice(0, hash))) {
          const dot = trip.agent.indexOf(".");
          const idx = dot > 0 ? Number(trip.agent.slice(dot + 1)) : Number.MAX_SAFE_INTEGER;
          const prev = tourLeaders.get(trip.group);
          if (!prev || idx < prev.index) tourLeaders.set(trip.group, { id: trip.agent, index: idx });
        }
      }
      if (isCohortMember(trip.agent)) recordedCohortMoving++;
    }
    for (const trip of sample.transit) {
      const { agent: id, from, to, route, mode, profile, ticksRemaining, progress, departedAt, motion, body, driver,
        service, board, alight, stage, stageProgress, exitBody, group } = trip;
      if (!actors.has(id) && !isCohortMember(id)) throw Error("Simfile moves unknown Spawnfile agent " + id + ".");
      const duration = departing.has(id) ? ticksRemaining : transitTimes.get(id) ?? ticksRemaining;
      transitTimes.set(id, duration);
      const rawMode = mode?.toLowerCase();
      const activeMode = (service || (rawMode && rawMode !== "walk") ? rawMode : (profile ?? rawMode))?.toLowerCase();
      const isGuide = group !== undefined && tourLeaders.get(group)?.id === id;
      agents.push({ id, from: anchor(from), to: anchor(to), progress: progress ?? 1 - ticksRemaining / duration,
        ...(route ? { route, departedAt: departedAt ?? sample.tick - (duration - ticksRemaining) } : {}),
        ...(motion ? { motion } : {}), ...footObservation(trip), ...endOfLeg(id),
        ...(activeMode ? { mode: activeMode } : {}),
        ...(group ? { group } : {}),
        ...(isGuide ? { guide: true } : {}),
        ...(service && { service, board, alight, stage, stageProgress }),
        ...(exitBody ? { exitBody } : {}),
        ...(body && (service ? { vehicleId: body } : driver !== undefined && actors.has(driver) && { vehicleId: body, driver })),
        ...(missing.has(from) || missing.has(to) ? { offstage: true } : {}) });
    }
    const vehicles: FrameVehicle[] = fleet?.(events, agents, sample) ?? [];
    vehicles.push(...stopFlows((sample.bodies ?? []).filter((body) => body.service), events, sample.tick));
    const trafficDistance = sample.variables.street_traffic_distance;
    const daylight = sampleDaylight(sample.variables);
    const crowd = sample.crowd
      ? (hasDeclaredGroups || activeGroups.size > 0
        ? {
          ...sample.crowd,
          groups: activeGroups.size + Math.round(Math.max(0, sample.crowd.travelling - recordedCohortMoving) * crowdGroupRate),
        }
        : { ...sample.crowd })
      : undefined;
    const parkedAt = parkedByPlace.size
      ? Object.fromEntries([...parkedByPlace].map(([place, row]) => [place, Object.fromEntries(row)]))
      : undefined;
    const frame: LiveFrame = { tick: sample.tick, loop, agents, ...(crowd && { crowd }),
      ...(sample.flows && { flows: sample.flows }), ...(sample.fidelity && { fidelity: sample.fidelity }),
      ...(parkedAt && { parkedAt }), ...(sessionTraffic && sample.tick === 0 && { traffic: sessionTraffic }),
      weather: sampleWeather(sample.variables), ...(tx.active() && { transmissions: tx.events(), transmissionMessages: tx.messages() }),
      ...(input.physicalWalk && { physicalWalk: true }),
      ...(input.roadSections?.length && { roadSections: input.roadSections, closedRoads: sample.closedSections ?? [] }),
      ...(daylight && { daylight, simTime: sample.sim_time }),
      ...(vehicles.length ? { vehicles } : {}), ...(trafficDistance !== undefined && Number.isFinite(trafficDistance) ? { trafficDistance } : {}) };
    return { frame, sample, events, actions, messages, actResults, done: world.done };
  }
  function step(loop = 0, summary = false): LiveStep {
    const tick = world.tick;
    const { actions, messages } = organization?.step(tick, observed) || { actions: [], messages: [] };
    if (hearing) actions.push(...hearing.before(tick));
    const bodyActs = replayed ? replayed.get(tick) ?? [] : acts.drain(tick, stopped);
    const submitted = [...actions, ...bodyActs];
    const { sample: stepped, events, actResults } = world.step(submitted, !hearing && summary && !shiftBoundary(input, world.tick) && !tx.due(world.tick) && !through?.due(world.tick) ? "summary" : "full"), sample = underWay?.(stepped, events) ?? stepped;
    hearing?.after(sample, events);
    events.push(...tx.observe(sample, events, messages));
    if (!replayed && bodyActs.length) applied.push({ tick, acts: bodyActs });
    acts.settle(actResults);
    observed = Object.fromEntries(input.publicVariables.map(key => [key, sample.variables[key]]));
    if (world.done) events.push(...world.finish());
    const next = buildStep(sample, events, scene || hearing ? submitted : actions, messages, actResults, loop);
    scene?.add(next); stopped = stoppedRiders(next.frame);
    return !scene && !hearing && bodyActs.length ? { ...next, bodyActs } : next;
  }
  const supportsCoarseSeek = !hearing && !scene && typeof world.seek === "function", decisions = decisionTicks(manifests);
  const seekCoarse = supportsCoarseSeek
    ? (targetTick: number, loop = 0, onSample?: (step: LiveStep) => void, sampleEvery?: number, handoff = true, onEvents?: (events: readonly SimEvent[]) => void): LiveStep => {
      const clamped = Math.min(settings.ticks, Math.max(world.tick, Math.floor(targetTick)));
      const jump = (to: number, last: boolean) => {
        let streamed = 0;
        const res = world.seek!(to, {
          fidelity: "coarse",
          handoff: last ? handoff : true,
          ...(sampleEvery ? { sampleEvery } : {}),
          ...(onSample ? { onSample: (mid) => { streamed++; onSample(buildStep(mid, [], [], [], [], loop)); } } : {}),
        });
        if (onSample && streamed === 0 && res.samples?.length) {
          for (const mid of res.samples) onSample(buildStep(mid, [], [], [], [], loop));
        }
        observed = Object.fromEntries(input.publicVariables.map(key => [key, res.sample.variables[key]]));
        return res;
      };
      // Each scheduled decision inside the jump gets its full step, so a resident due to set off does (live-seek-decisions.ts).
      const passed: SimEvent[] = [], messages: unknown[] = [];
      for (const stop of decisionStops([...new Set([...decisions, ...tx.stops])].sort((a, b) => a - b), world.tick, clamped)) {
        if (stop > world.tick) passed.push(...jump(stop, false).events);
        const turn = step(loop);
        passed.push(...turn.events); messages.push(...turn.messages);
      }
      const res = jump(clamped, true);
      if (world.done) res.events.push(...world.finish());
      const all = [...passed, ...res.events];
      all.push(...tx.observe(res.sample, all));
      const landing = buildStep(res.sample, all, [], messages, [], loop);
      onEvents?.(landing.events); return landing;
    }
    : undefined;
  const methods = !hearing && !scene && (accidents || settings.populationDay || input.cohortIds?.length) && world.seek ? populationSteps(step, () => world.tick, settings.ticks, !settings.populationDay,
    loop => buildStep(((at) => underWay?.(at) ?? at)(world.seek!(0, { fidelity: "full" }).sample), [], [], [], [], loop)) : { step, ...(seekCoarse && { seekCoarse }) };
  return { ...methods, supportsCoarseSeek,
    warnings: [...settings.warnings, ...world.warnings], organization,
    get wasmCoreActive() { return world.wasmCoreActive ?? false; },
    get tick() { return world.tick; }, get done() { return world.done; },
    scheduleNavigation: changes => world.scheduleNavigation(accidents?.roads(changes) ?? changes), act: acts.add, appliedActs: () => applied, transmit: list => tx.schedule(list, world.tick),
    ...(scene && { sceneRecord: scene.files }),
    runRecord: () => world.recordParts?.(options) ?? [] };
}

const ownTick = (event: SimEvent, tick: number): boolean => event.kind !== "rule.fired" || (event.payload.tick ?? tick) === tick; // a frame shows only the rules of its own tick, not a seek chunk's earlier ones
export function attachLiveWorker(port: WorkerPort, engines: BrowserEngines): void {
  port.__noopolisSeek = "v2";
  let session: LiveSession | undefined, input: SessionInput | undefined, nextPass: LiveSession | null = null, loop = 0, edits: RoadChange[] = [];
  let earlier: AppliedActs[] = [];
  let seekId = 0, lastSeekResult: LiveStep | null = null, seekingCoarse = false;
  function fresh(source: SessionInput | undefined, changes: RoadChange[], from = 0): LiveSession {
    if (!source) throw Error("Open a live simulation first.");
    const take = playLiveSession(source, engines, from);
    if (changes.length) take.scheduleNavigation(changes);
    return take;
  }
  const current = (): LiveSession => {
    if (!session) throw Error("Open a live simulation first.");
    return session;
  };
  const postSettledFrame = (live: LiveSession, res: LiveStep, extra?: { sought?: true; forceFull?: true }): void => {
    const { frame, sample, events, messages, actResults, done } = res;
    const trafficMeta = extra?.sought && !frame.traffic ? trafficForSession(input?.settings) : undefined;
    const outFrame = { ...frame, ...(trafficMeta && { traffic: trafficMeta }), ...(extra?.forceFull && { fidelity: "full" as const }) };
    port.postMessage({
      type: "frame", frame: outFrame,
      simTime: sample.sim_time,
      localMinute: frame.daylight?.minute ?? sample.variables.local_minute,
      events: events.filter((event) => event.kind !== "clock.sync" && (!extra?.sought || ownTick(event, sample.tick))),
      messages, actResults, done,
      warnings: live.warnings,
      supportsCoarseSeek: live.supportsCoarseSeek,
      wasmCoreActive: live.wasmCoreActive,
      ...(extra?.sought && { sought: true }),
    });
  };
  port.onmessage = ({ data }) => {
    try {
      if (data.type === "scene-record") return void sendScene(data.port, session?.sceneRecord, data.files);
      if (data.type === "record") {
        void recordRun(data, (pass, record, replay) => openLiveSession(pass, engines, true, record, replay), (message, transfer) => port.postMessage(message, transfer))
          .catch((error: unknown) => port.postMessage({ type: "error", message: error instanceof Error ? error.message : String(error) }));
        return;
      }
      if (data.type === "applied-acts") {
        port.postMessage({ type: "applied-acts", acts: [...earlier, ...session?.appliedActs() ?? []] });
        return;
      }
      if (data.type === "open") {
        seekId++;
        seekingCoarse = false; lastSeekResult = null;
        earlier = []; input = data.input; edits = [];
        nextPass = null;
        session = playLiveSession(input, engines);
        loop = 0;
      } else if (data.type === "act") {
        current().act(data.acts);
        return;
      } else if (data.type === "road") {
        const live = current();
        const target = live.done ? (nextPass ??= fresh(input, edits)) : live;
        const change = { tick: target.tick, section: data.id, closed: data.closed };
        const closedRoads = target.scheduleNavigation([change]);
        edits = mergeRoadChanges(edits, [change]);
        port.postMessage({ type: "road-changed", change, closedRoads, nextPass: target !== live });
        return;
      } else if (data.type === "transmissions") {
        if (!input) return; input = { ...input, settings: { ...input.settings, transmissions: data.list } };
        current().transmit?.(data.list); nextPass?.transmit?.(data.list);
        return;
      } else if (data.type === "cancel-seek") {
        seekId++;
        const live = current();
        const settled = seekingCoarse && live.seekCoarse
          ? live.seekCoarse(live.tick, loop, undefined, undefined, true)
          : (lastSeekResult ?? live.step(loop));
        seekingCoarse = false; lastSeekResult = null;
        postSettledFrame(live, settled, { sought: true, forceFull: true });
        return;
      } else if (data.type === "seek") {
        const mySeek = ++seekId;
        const target = Math.max(0, Math.floor(data.tick));
        // A later pass (or the one a bulletin carries into it from, passOpening) needs only the roads. Its download also needs the earlier acts.
        const later = !!session && !!input && passStart(session.tick, input.settings) < passOpening(input, target);
        if (data.restart || !session || session.done || session.tick > target || later) {
          earlier = later && !data.restart ? [...earlier, ...current().appliedActs()] : [];
          session = nextPass ?? fresh(input, edits, target);
          nextPass = null; loop = 0;
          seekingCoarse = false;
        }
        const live = current();
        const startTick = live.tick;
        const seekFidelity: LiveFidelity = data.fidelity ?? "coarse";
        const span = Math.max(1, target - startTick);
        let fromMinute: number | undefined;
        let lastPostedTick = -1;
        const emitProgress = (step: LiveStep, events: SimEvent[]): void => {
          const localMinute = step.frame.daylight?.minute ?? step.sample.variables.local_minute;
          fromMinute ??= localMinute;
          const progress = Math.max(0, Math.min(1, (step.frame.tick - startTick) / span));
          const seeking = {
            fromTick: startTick, toTick: target, currentTick: step.frame.tick, progress,
            ...(fromMinute !== undefined ? { fromMinute } : {}),
            ...(data.targetMinute !== undefined ? { toMinute: data.targetMinute } : {}),
          };
          lastPostedTick = step.frame.tick;
          port.postMessage({
            type: "seek-progress", tick: step.frame.tick, targetTick: target, localMinute,
            frame: { ...step.frame, fidelity: seekFidelity, seeking }, events,
          });
        };
        // Bulletin and hearing events ride to the landing frame (the log and recording read it), the rest on the way: each arrives once.
        const messages: unknown[] = [], passed: SimEvent[] = [], landed = (e: SimEvent): boolean => (!!input?.settings.hearing && isHearingEvent(e)) || isTransmissionEvent(e);
        const runChunk = (): void => {
          if (mySeek !== seekId) return;
          try {
            const sliceEnd = Date.now() + 60;
            let result: LiveStep;
            if (live.seekCoarse && (input?.settings.populationDay || input?.cohortIds?.length)) {
              result = live.seekCoarse(Math.min(target + 1, live.tick + 32), loop);
              seekingCoarse = false;
            } else if (live.seekCoarse && seekFidelity === "coarse") {
              const maxTick = input?.settings.passTicks ? target + 1 : input?.settings.ticks ?? (target + 1);
              const chunkEnd = Math.min(maxTick, target + 1, live.tick + Math.max(24, Math.ceil(span / 8)));
              const isFinal = chunkEnd >= target + 1 || chunkEnd >= maxTick;
              const sampleEvery = Math.max(1, Math.floor((chunkEnd - live.tick) / 3));
              result = live.seekCoarse(
                chunkEnd,
                loop,
                (mid) => {
                  if (mySeek !== seekId || mid.frame.tick >= target) return;
                  emitProgress(mid, []);
                },
                sampleEvery,
                isFinal,
              );
              seekingCoarse = !isFinal && !result.done;
            } else {
              result = live.step(loop);
              while (result.frame.tick < target && !result.done && Date.now() < sliceEnd) {
                passed.push(...result.events.filter(landed));
                messages.push(...result.messages);
                result = live.step(loop);
              }
              seekingCoarse = false;
            }
            messages.push(...result.messages);
            if (messages.length) result = { ...result, messages };
            lastSeekResult = passed.length ? { ...result, events: [...passed, ...result.events] } : result;
            if (result.frame.tick >= target || result.done) {
              seekingCoarse = false;
              postSettledFrame(live, lastSeekResult, { sought: true, forceFull: true });
              lastSeekResult = null;
            } else {
              passed.push(...result.events.filter(landed));
              const filteredEvents = result.events.filter((event) => !landed(event) && event.kind !== "clock.sync" && ownTick(event, result.sample.tick));
              if (lastPostedTick !== result.frame.tick || filteredEvents.length > 0) {
                emitProgress(result, filteredEvents);
              }
              setTimeout(runChunk, 0);
            }
          } catch (error) {
            seekingCoarse = false; lastSeekResult = null;
            port.postMessage({ type: "error", message: error instanceof Error ? error.message : String(error) });
          }
        };
        runChunk();
        return;
      } else if (data.type === "restart" || data.type === "loop") {
        seekId++; seekingCoarse = false; lastSeekResult = null;
        if (data.type === "restart" && input?.laterDays) { input = wholeDay(input); nextPass = null; }
        earlier = []; session = nextPass ?? fresh(input, edits); nextPass = null;
        loop = data.type === "loop" ? loop + 1 : 0;
      } else if (data.type !== "step") throw Error("Unknown live simulation command.");
      const live = current();
      postSettledFrame(live, live.step(loop));
    } catch (error) {
      const failure = data?.type === "road" ? { type: "road-error", id: data.id } : { type: "error" };
      port.postMessage({ ...failure, message: error instanceof Error ? error.message : String(error) });
    }
  };
}
