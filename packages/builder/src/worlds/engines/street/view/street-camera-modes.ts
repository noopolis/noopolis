// The street view's camera shots beyond the eye in the sky: over the shoulder, street level and close-up of a body it
// follows, and a camera placed on a platform. Each draws through a real eye (eyeCamera) that keeps its subject in the
// middle, damped so the path's small turns do not shake it, and glides between shots and back up to the sky. The
// viewer's orbit and zoom turn and reach the shot; Escape and "Sky" glide back up.
import { eyeCamera, floorFacesInWorld, metres, type WorldFloor, type MeshFace, type Point, type SceneCamera } from "../../../shared/layout/index.ts";
import type { TrafficPose } from "../../../shared/three/index.ts";
import { cityMapFor } from "../layout/city-map-crop.ts";
import { roomLevels, shotWorld, vehicleObstacles, type ShotRoom } from "../layout/street-shot-world.ts";
import { shotSolids, type ShotSolids } from "../layout/street-shot-solids.ts";
import {
  blendPose, FOLLOW_SHOTS, followPose, nextShot, poseAngles, shotPose, shotSees, liftedPose, type ShotMode, type ShotPick, type ShotPose, type ShotSubject, type Vec3,
} from "../layout/street-shot.ts";
import { deskAim } from "../layout/street-eye-pose.ts";
import { clearSpot, firstPersonPose, matchSky, walkGlide, walkOrigin, walkSpace, walkStep, type WalkFloor } from "../layout/first-person.ts";
import { firstPersonInput, editable } from "./first-person-input.ts";
import { drawScale, type StreetBuilding } from "../layout/street-scene.ts";
import { meteredGround } from "../three/city-survey.ts";
import type { DrawnStreetScene } from "../three/street-drawing.ts";
import { shotSwitch } from "./street-shot-switch.ts";
import type { StreetFollow } from "./street-follow.ts";
import type { ActorPose, FollowEntry, StreetUi } from "./street-view-types.ts";

// The eye in the sky as a real eye sees it: far up and narrow, so the glide from it starts on the very same picture.
const SKY_FOV = 14, GLIDE_MS = 1100, FAR = 420, SETTLED = 1e-3;
// How long an inset holds after it was last asked for: the tour asks while its card shows, and the view lets go after.
const INSET_MS = 1000;
// Length, half width and height of each kind of vehicle, in units, for shots of it and for keeping the eye out of it.
const SIZES: Readonly<Record<string, readonly [number, number, number]>> = {
  tram: [10, .55, 1.5], bus: [5.2, .55, 1.45], train: [26, .6, 1.8], rail: [26, .6, 1.8], subway: [22, .6, 1.7], ferry: [9, 1.2, 1.4],
  drive: [1.9, .42, .65], taxi: [1.9, .42, .65], van: [2.2, .45, .9], cycle: [.8, .2, .6],
};
// How far round a subject, in body heights, the furniture that may hide it is gathered, and how far the subject may walk
// before it is gathered again round where it stands then.
const SOLIDS_REACH = 9, SOLIDS_DRIFT = 3;
// The live layer's heading (from +x toward +z) as a shot's (from +z toward +x).
const shotHeading = (heading: number): number => Math.PI / 2 - heading;
const ease = (t: number): number => (t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const turnToward = (from: number, to: number, k: number): number => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;
const vec = (p: Point): Vec3 => [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0];
const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const plus = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

export interface StreetCameraDeps {
  pane: HTMLElement;
  ui: StreetUi;
  city: DrawnStreetScene;
  people: readonly string[];
  building(id: string): StreetBuilding | undefined;
  camera(): SceneCamera | undefined;
  floor(): WorldFloor | undefined;
  interrupt(): void;
  follow: Pick<StreetFollow, "active" | "selection" | "follow" | "stop" | "dismissInterior" | "entry" | "place">;
  trackingPose(entry: FollowEntry): ActorPose | undefined;
  agentPose(id: string): ActorPose | undefined;
  vehicles(): ReadonlyMap<string, TrafficPose>;
  /** Every vehicle drawn, parked and road traffic included, which the eye keeps out of (the tracked ones when absent). */
  drawnVehicles?(): readonly TrafficPose[];
  draw(): void;
  /** The viewer picked a shot (the switch or a key), not the tour. */
  chosen?(): void;
  /** While a tour plays, Escape also reaches it (and ends it) after the eye heads back up. */
  touring?(): boolean;
  signal: AbortSignal;
}
export interface StreetCamera {
  /** The camera to draw with now, or undefined for the eye in the sky. */
  view(w: number, h: number, sky: () => SceneCamera): SceneCamera | undefined;
  /** Change shot; the tour calls it for each chapter, the switch for the viewer. A `cut` skips the glide. */
  shot(mode: ShotMode, cut?: boolean): void;
  /** Stand a camera on a platform (its edge and the track beside it) and watch; null takes it away. */
  place(platform: { walk: Point; ride: Point } | null): void;
  /** Stand an eye at head height in the open room, looking at its front desk and the plant nearest it; false when no room is open or it lacks them. */
  watch(): boolean;
  /** Take a `watch` eye out of the room at once and back to the sky; nothing when no such eye stands. */
  unwatch(): void;
  /** Back up to the sky; false when already there. */
  escape(): boolean;
  readonly mode: ShotMode;
  look(dx: number, dy: number): boolean;
  readonly firstPerson: boolean;
  /** True while an eye stands in the street (or glides to or from it): the axis camera's tools do not apply. */
  readonly low: boolean;
  readonly gliding: boolean;
  /** Keep the subject above the bottom `px` pixels of the view (the tour's story card); asked again while it shows. */
  inset(px: number): void;
}

export function streetCameraModes(d: StreetCameraDeps): StreetCamera {
  const { ui, city, signal } = d, scale = city.residentScale ?? 1;
  const map = city.mapCity ? cityMapFor(city.mapCity, city.mapArea) : undefined;
  let mode: ShotMode = "sky", placed: { walk: Vec3; ride: Vec3 } | null = null;
  let inset = 0, insetAt = -Infinity, lift = 0;
  let pose: ShotPose | null = null, rel: ShotPose | null = null, prefer: ShotPick | undefined;
  let glide: { from: ShotPose; start: number; ms: number } | null = null, snap = false;
  let placements = 0, heading: number | null = null, lastAt: Vec3 | null = null, subjectId: string | null = null, last = 0, frame = 0;
  let entered = { yaw: ui.yaw, tilt: ui.tilt, zoom: ui.zoom, orbitPan: { ...ui.orbitPan } };
  const controls = firstPersonInput(d.pane, () => mode, tick, signal);
  const firstPerson = (): boolean => mode === "walk" || mode === "eyes";
  let ascending = false;
  let walk: Vec3 | undefined, yaw = 0, tilt = .04;
  const switcher = shotSwitch(d.pane, (m) => { set(m); d.chosen?.(); }, (back) => { const m = nextShot(mode === "platform" ? "sky" : mode, back); set(m); d.chosen?.(); }, signal, toggle);

  function openFloor(): WalkFloor | undefined {
    const inside = d.floor(), building = inside && d.building(inside.id);
    return inside && building ? { building, floor: inside.index, inside } : undefined;
  }
  function toggle(free: boolean): void {
    if (firstPerson()) { set("sky"); return; }
    const camera = d.camera();
    if (!camera) return;
    const person = !free && d.follow.selection();
    d.interrupt();
    if (person && person.type === "agent" && d.trackingPose(person)?.at) {
      set("eyes");
      d.follow.follow(person);
    } else {
      const room = openFloor();
      walk = camera.perspective && pose ? pose.eye : walkOrigin(camera, map, room);
      set("walk");
      if (room) d.follow.dismissInterior();
      d.follow.stop();
    }
  }
  function skyPose(camera: SceneCamera): ShotPose {
    const { w, h, scale: s, right, down, front } = camera, c = camera.project(camera.center);
    const across = (w / 2 - c.x) / s, along = (h / 2 - c.y) / s, centre = vec(camera.center);
    const look: Vec3 = [centre[0] + right[0] * across + down[0] * along, centre[1] + right[1] * across + down[1] * along,
      centre[2] + right[2] * across + down[2] * along];
    const reach = h / (2 * Math.tan(SKY_FOV * Math.PI / 360)) / s;
    return { eye: [look[0] + front[0] * reach, look[1] + front[1] * reach, look[2] + front[2] * reach], look, fov: SKY_FOV };
  }
  // The furniture round the subject, kept while it stays near where it was gathered: a room's from its floor as drawn,
  // a platform's from the street's own faces (shelter, sign, poles), above the ground and the platform.
  let solids: { key: string; at: Vec3; solids: ShotSolids } | undefined, floorFaces: { key: string; faces: readonly MeshFace[] } | undefined;
  function furniture(key: string, at: Vec3, faces: () => readonly MeshFace[], below: number): ShotSolids {
    if (solids?.key === key && Math.hypot(at[0] - solids.at[0], at[2] - solids.at[2]) < SOLIDS_DRIFT * scale) return solids.solids;
    solids = { key, at, solids: shotSolids(faces(), at, SOLIDS_REACH * scale, below) };
    return solids.solids;
  }
  function roomFaces(inside: ShotRoom): readonly MeshFace[] {
    const key = inside.building.id + "/" + inside.floor;
    if (floorFaces?.key !== key) floorFaces = { key, faces: floorFacesInWorld(inside.building, inside.floor) };
    return floorFaces.faces;
  }
  function solidsFor(target: { id: string; shot: ShotSubject; room: ShotRoom | undefined }): ShotSolids | undefined {
    if (target.room) {
      const inside = target.room;
      return furniture(inside.building.id + "/" + inside.floor, target.shot.at, () => roomFaces(inside), roomLevels(inside).base + .06 * scale);
    }
    if (mode === "platform" && placed) return furniture(target.id, target.shot.at, () => city.mesh.faces, placed.walk[1] + .1 * scale);
    return undefined;
  }
  function room(): ShotRoom | undefined {
    const inside = d.follow.place();
    const building = inside && d.building(inside.id);
    return building && inside ? { building, floor: inside.floor } : undefined;
  }
  // The followed body as a shot sees it: its feet, the way it goes, its size, and who it talks with.
  function subject(dt: number): { id: string; shot: ShotSubject; room: ShotRoom | undefined; vehicle?: string; posture?: string } | undefined {
    if (mode === "walk" && walk) {
      return { id: "walk", shot: { at: walk, heading: 0, height: drawScale(city) }, room: openFloor() };
    }
    if (mode === "platform" && placed) {
      const at: Vec3 = [(placed.walk[0] + placed.ride[0]) / 2, placed.walk[1], (placed.walk[2] + placed.ride[2]) / 2];
      return { id: "platform/" + placements, shot: { at, heading: 0, height: scale, platform: placed }, room: undefined };
    }
    const entry = d.follow.active ? d.follow.entry() : undefined, pose = entry && d.trackingPose(entry);
    if (!entry || !pose?.at || pose.offstage || (mode === "eyes" && entry.type !== "agent")) return undefined;
    const at = vec(pose.at), id = entry.type + "/" + entry.id, vehicle = entry.type === "vehicle" ? d.vehicles().get(entry.vehicleId ?? entry.id) : undefined;
    if (id !== subjectId) { heading = null; lastAt = null; }
    const moved = lastAt ? Math.hypot(at[0] - lastAt[0], at[2] - lastAt[2]) : 0;
    if (lastAt && moved > 3) heading = null; // a jump (in at a door, onto a vehicle): start afresh
    if (lastAt && moved > .004 * scale && moved <= 3) {
      const raw = Math.atan2(at[0] - lastAt[0], at[2] - lastAt[2]);
      heading = heading === null ? raw : turnToward(heading, raw, 1 - Math.exp(-dt / (mode === "eyes" ? .2 : .7)));
    }
    lastAt = at;
    if (heading === null && vehicle?.heading !== undefined) heading = shotHeading(vehicle.heading);
    // Standing still, a body faces the way the live layer turns it.
    if (heading === null && !vehicle && pose.heading !== undefined) heading = shotHeading(pose.heading);
    heading ??= ui.yaw + Math.PI;
    if (mode === "eyes" && moved <= .004 * scale && pose.heading !== undefined)
      heading = turnToward(heading, shotHeading(pose.heading), 1 - Math.exp(-dt / .22));
    const size = vehicle ? SIZES[String(vehicle.mode)] : undefined, inside = room();
    const shot: ShotSubject = { at, heading, height: size ? size[2] : (pose.scale ?? drawScale(city)), ...(size && { length: size[0] }),
      ...(inside && { ceiling: roomLevels(inside).ceiling }) };
    if (mode === "closeup" && entry.type === "agent") {
      const other = partner(entry.id, at, shot.height);
      if (other) Object.assign(shot, { partner: other.at, partnerHeading: other.heading === undefined ? undefined : shotHeading(other.heading) });
    }
    return { id, shot, room: inside, ...(pose.posture && { posture: pose.posture }), ...(vehicle?.mode && { vehicle: entry.vehicleId ?? entry.id }) };
  }
  // The nearest other person within talking distance on the same floor, in body heights (indoors people stand smaller).
  function partner(self: string, at: Vec3, height: number): { at: Vec3; heading: number | undefined } | undefined {
    let best: { at: Vec3; heading: number | undefined } | undefined, near = 4 * height;
    for (const id of d.people) {
      if (id === self) continue;
      const pose = d.agentPose(id), p = pose?.at;
      if (!p || Math.abs((p[1] ?? 0) - at[1]) > height) continue;
      const far = Math.hypot((p[0] ?? 0) - at[0], (p[2] ?? 0) - at[2]);
      if (far < near && far > .2 * height) { near = far; best = { at: vec(p), heading: pose.heading }; }
    }
    return best;
  }
  // The vehicles near the subject the eye keeps out of, parked cars and road traffic included.
  const obstacles = (at: Vec3, own: string | undefined) => vehicleObstacles(d.drawnVehicles?.() ?? d.vehicles().values(), at, own, SIZES);
  function offset(): { yaw: number; tilt: number; zoom: number } {
    return { yaw: ui.yaw - entered.yaw, tilt: ui.tilt - entered.tilt, zoom: ui.zoom / Math.max(1e-6, entered.zoom) };
  }
  let showing = "";
  function shown(rendered = false): void {
    const options: ShotMode[] | null = mode === "platform" ? ["sky", "platform"] : d.follow.active ? [...FOLLOW_SHOTS] : null;
    const key = mode + (glide ? "~" : "") + (options?.join() ?? "") + (rendered ? "!" : "");
    if (key === showing) return;
    showing = key;
    switcher.show(options, mode);
    if (rendered) d.pane.toggleAttribute("data-camera-low", mode !== "sky" || !!glide);
  }
  function tick(): void {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => { frame = 0; d.draw(); });
  }
  function set(next: ShotMode, cut = false): void {
    if (next === "platform" && !placed) return;
    snap = cut;
    if (next === mode) { if (cut) glide = null; return; }
    const now = performance.now();
    if (mode === "sky" && !glide) {
      entered = { yaw: ui.yaw, tilt: ui.tilt, zoom: ui.zoom, orbitPan: { ...ui.orbitPan } };
      prefer = undefined;
    } else Object.assign(ui, { yaw: entered.yaw, tilt: entered.tilt, zoom: entered.zoom, orbitPan: { ...entered.orbitPan } });
    const current = d.camera();
    const from = pose ?? (current ? skyPose(current) : null);
    controls.clear();
    yaw = next === "walk" && current ? Math.atan2(-current.right[2], current.right[0]) : 0;
    tilt = .04;
    if (next === "eyes") { heading = null; lastAt = null; }
    if (next !== "platform") placed = null;
    ascending = firstPerson() && next === "sky";
    mode = next;
    rel = null;
    prefer = undefined;
    glide = from && !cut ? { from, start: now, ms: GLIDE_MS } : null;
    d.pane.dataset["cameraGlide"] = glide ? "gliding" : "done";
    shown();
    tick();
  }
  function view(w: number, h: number, makeSky: () => SceneCamera): SceneCamera | undefined {
    const now = performance.now(), dt = Math.min(.1, last ? (now - last) / 1000 : 0);
    last = now;
    if (mode === "sky" && !glide) { pose = null; subjectId = null; delete d.pane.dataset["cameraEye"]; shown(true); return undefined; }
    const target = mode === "sky" ? undefined : subject(dt);
    if (!target && mode !== "sky") { set("sky"); return view(w, h, makeSky); }
    let goal: ShotPose;
    if (!target) goal = skyPose(makeSky());
    else if (mode === "walk") {
      const room = openFloor(), at = target.shot.at;
      const space = walkSpace(city, map, room, obstacles(at, undefined));
      const origin = clearSpot(space, at);
      if (!origin) { set("sky"); return view(w, h, makeSky); }
      const stride = controls.stride();
      walk = walkStep(space, origin, yaw, stride, glide ? 0 : controls.elapsed(now, dt));
      if (stride.forward || stride.right) tick();
      goal = firstPersonPose(walk, 1.65 * space.metre, yaw, tilt, room);
    } else if (mode === "eyes") {
      const { at, height, heading: facing } = target.shot;
      subjectId = target.id;
      const world = shotWorld(map, target.room, obstacles(at, undefined));
      const { posture } = target;
      const rise = metres(posture === "seated" ? 1.16 : posture === "sleeping" ? .32 : 1.65) * height;
      const gaze = (feet: Vec3): ShotPose => firstPersonPose(feet, rise, facing + Math.PI + yaw, tilt, target.room);
      let aim = gaze(at);
      const sees = (eye: Vec3): boolean => world.open(...eye);
      if (!sees(aim.eye)) {
        const near = clearSpot(walkSpace(city, map, openFloor(), obstacles(at, undefined)), at, 3);
        if (!near) { set("sky"); return view(w, h, makeSky); }
        aim = gaze(near);
      }
      goal = pose && !glide ? followPose(pose, aim, [0, 0, 0], dt, .085, sees) : aim;
      if (Math.hypot(...minus(goal.look, aim.look)) > SETTLED) tick();
    } else {
      if (target.id !== subjectId) {
        // A new subject: glide over to it from wherever the eye is.
        if (subjectId !== null && pose && !snap) glide = { from: pose, start: now, ms: GLIDE_MS + Math.min(1500, Math.hypot(...minus(pose.eye, target.shot.at)) * 12) };
        subjectId = target.id;
        snap = false;
        rel = null;
        prefer = undefined;
      }
      // A room needs the open floor and foreground cuts of the parallel follow camera.
      // Returning to the pre-tour zoom here can put the entire city between us and the subject.
      const guided = mode !== "platform" && d.touring?.();
      const cutaway = (): SceneCamera => {
        set("sky", true);
        const base = makeSky();
        ui.zoom = Math.min(280, Math.min(w, h) / (12 * Math.max(.1, target.shot.height))) / base.fit;
        ui.orbitPan = { x: 0, y: now - insetAt < INSET_MS ? -Math.min(inset, h * .42) / 2 : 0 };
        return makeSky();
      };
      if (guided && target.room) return cutaway();
      const world = shotWorld(map, target.room, obstacles(target.shot.at, target.vehicle), solidsFor(target));
      const shot = shotPose(mode, target.shot, world, offset(), prefer);
      if (guided && !shot.reach && !glide) return cutaway();
      prefer = shot.reach ? { turn: shot.turn, reach: shot.reach, ...(shot.level && { level: true }) } : undefined;
      const at = target.shot.at, aim: ShotPose = { eye: minus(shot.eye, at), look: minus(shot.look, at), fov: shot.fov };
      rel = rel ? followPose(rel, aim, at, dt, .35, shotSees(mode, target.shot, world)) : aim;
      goal = { eye: plus(rel.eye, at), look: plus(rel.look, at), fov: rel.fov };
      if (Math.hypot(...minus(rel.eye, aim.eye)) > SETTLED || Math.hypot(...minus(rel.look, aim.look)) > SETTLED) tick();
    }
    if (glide) {
      const t = (now - glide.start) / glide.ms;
      if (t >= 1) glide = null;
      else {
        const k = ease(t);
        pose = firstPerson() ? walkGlide(glide.from, goal, k) :
          ascending ? walkGlide(goal, glide.from, 1 - k) : blendPose(glide.from, goal, k);
        tick();
      }
    }
    if (!glide) {
      if (mode === "sky") { pose = null; d.pane.dataset["cameraGlide"] = "done"; delete d.pane.dataset["cameraEye"]; shown(true); return undefined; }
      pose = goal;
    }
    d.pane.dataset["cameraGlide"] = glide ? "gliding" : "done";
    shown(true);
    // Over the story card the subject rises into what the card leaves in sight, easing there and back.
    const want = now - insetAt < INSET_MS ? inset : 0;
    lift += (want - lift) * (1 - Math.exp(-dt / .35));
    if (Math.abs(want - lift) > .5) tick();
    const lifted = liftedPose(pose!, h, lift), walking = firstPerson() || ascending;
    const drawn = walking && glide ? matchSky(lifted, SKY_FOV) : lifted;
    // Where the eye stands as drawn, for tests and captures (data-follow-at has the subject).
    const eye = drawn.eye.map(n => n.toFixed(2)).join(" ");
    if (d.pane.dataset["cameraEye"] !== eye) d.pane.dataset["cameraEye"] = eye;
    const angles = poseAngles(drawn), reach = Math.hypot(...minus(drawn.eye, drawn.look));
    const camera = eyeCamera(drawn.eye, angles.yaw, angles.tilt, drawn.fov, w, h, walking ? Math.max(240, reach * 1.6) : reach + FAR);
    if (camera.perspective) camera.perspective.groundY = meteredGround(city.mapCity, city.terrainHeight ? city.terrainHeight(drawn.eye[0], drawn.eye[2]) : 0.30);
    if (camera.perspective && walking) {
      // Keep depth precision around the buildings even with the lens far back.
      if (drawn !== lifted) {
        camera.perspective.near += Math.hypot(...minus(drawn.eye, lifted.eye)) / 2;
        camera.perspective.airEye = lifted.eye;
      }
      camera.perspective.walkingTo = ascending && glide ? glide.from.eye : goal.eye;
      const viewer = (mode === "eyes" || ascending) && d.follow.entry();
      if (viewer) camera.perspective.viewer = viewer.id;
    }
    return camera;
  }
  // Escape glides back up to the sky before it does anything else (stop following, close a building); during a tour
  // the same press also ends the tour.
  window.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !d.pane.isConnected || editable(e.target)) return;
    if (!escape()) return;
    e.preventDefault();
    if (!d.touring?.()) e.stopPropagation();
  }, { capture: true, signal });
  function escape(): boolean { if (mode === "sky" && !glide) return false; set("sky"); return true; }
  signal.addEventListener("abort", () => { cancelAnimationFrame(frame); delete d.pane.dataset["cameraShot"]; delete d.pane.dataset["cameraGlide"]; delete d.pane.dataset["cameraEye"]; d.pane.removeAttribute("data-camera-low"); }, { once: true });
  return {
    view,
    shot: set,
    get firstPerson() { return firstPerson(); },
    look(dx, dy) {
      if (!firstPerson()) return false;
      yaw -= dx * .005;
      tilt = Math.max(-1.35, Math.min(1.35, tilt + dy * .005));
      return true;
    },
    place(platform) {
      // With no platform to stand on, the stop is framed from the sky, whatever shot came before.
      if (!platform) { placed = null; if (mode !== "sky") set("sky"); return; }
      placed = { walk: vec(platform.walk), ride: vec(platform.ride) };
      placements++;
      if (mode === "platform") return;
      set("platform");
    },
    watch() {
      const room = openFloor(), aim = room && deskAim(room.inside.fixtures ?? [], drawScale(city));
      if (!aim) return false;
      walk = aim.at;
      set("walk", true);
      yaw = aim.yaw;
      tilt = aim.tilt;
      tick();
      return true;
    },
    unwatch() { if (mode === "walk") set("sky", true); },
    escape,
    inset(px) { inset = Math.max(0, px); insetAt = performance.now(); },
    get mode() { return mode; },
    get low() { return mode !== "sky" || !!glide; },
    get gliding() { return !!glide; },
  };
}
