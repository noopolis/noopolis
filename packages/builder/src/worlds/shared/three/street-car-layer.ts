// Draws the street vehicles (near <= 22k triangles, mid <= 4k, far <= 2k): all cars of one model and level in one instanced
// draw, clear glass apart where a car is near, and every contact shadow in one more. Only cars in view are drawn. The few
// beside the eye show their close file with its cabin, once it is in. On a low-tier phone the levels change earlier, no
// cabin shows and new models wait while the camera moves.
import {
  BufferGeometry, Color, DirectionalLight, HemisphereLight, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, type MeshPhysicalMaterial,
  Vector3, Vector4, type Material, type Object3D, type Texture, type WebGLRenderer,
} from "three";
import type { TreeFrame } from "./tree-field.ts";
import type { CityPlates } from "@noopolis/model";
import { mirroredInView, parkedInView } from "./street-car-range.ts";
import { phoneTier } from "./quality.ts";
import type { TileOcclusion } from "./tile-occlusion.ts";
import type { AxisView } from "./axis-camera.ts";
import type { CarHolder, SceneLighting } from "./scene-frame.ts";
import { CLOSE_CARS, CLOSE_REACH, STREET_CAR_SPECS, type StreetCarPlacement } from "./street-car-catalog.ts";
import { createStreetCarEnvMap, createStreetCarNightMap } from "./street-car-env.ts";
import type { BentCars } from "./street-car-crash.ts";
import type { CarLod, CarModel } from "./street-car-models.ts";
import { OWN_PLATES, platesInto, streetCarMaterial, type StreetCarUniforms } from "./street-car-paint.ts";
import { StreetDrivers } from "./street-car-drive.ts";
import { CarStreet } from "./street-car-reflections.ts";
import { carShadowMaterial } from "./street-car-shadow.ts";
import { RoadGlows } from "./road-glow.ts";

interface CarBatch { mesh: InstancedMesh; paint: InstancedBufferAttribute | null; count: number }

const MIRROR_CARS = 24;
// So many cars at most show their cabin at once, the nearest first.
const CLOSE_MOST = 8, CLOSE_KINDS = 4;
const cabinKey = (car: StreetCarPlacement): string => car.id + (car.right ? ":close:right" : ":close");

/** Clamps rigid impact tilt so no wheel lifts or sinks more than 2 cm off the road. */
export function crashTilt(rawDip: number, rawLean: number): readonly [dip: number, lean: number, lift: number] {
  const dip = Math.max(-0.004, Math.min(0.004, rawDip * 0.12));
  const lean = Math.max(-0.007, Math.min(0.007, rawLean * 0.2));
  return [dip, lean, Math.abs(dip) * 0.5];
}

export class StreetCarLayer {
  private readonly dayMap: Texture | null;
  private readonly nightMap: Texture | null;
  walls?: TileOcclusion;
  private readonly fetching = new Map<string, symbol>();
  private decoding = 0;
  private readonly models = new Map<string, CarModel | null>();
  private bents: BentCars | null = null;
  private bentsAsked = false;
  private readonly batches = new Map<string, CarBatch>();
  private readonly mirrored = new Map<string, CarBatch>();
  readonly drivers = new StreetDrivers();
  private readonly street = new CarStreet();
  private readonly glows;
  private readonly uniforms;
  private readonly body;
  private readonly glass;
  private closeBody: MeshPhysicalMaterial | null = null;
  private closeGlass: MeshPhysicalMaterial | null = null;
  private readonly shadowGeo = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private readonly shadowMat;
  private readonly sun = new DirectionalLight(0xfff6e5, 2.2);
  private readonly sky = new HemisphereLight(0xb8d4f5, 0x45474c, 0.95);
  private readonly fill = new DirectionalLight(0xa8c8f0, 0.45);
  private readonly lastEye = new Vector3(NaN, NaN, NaN);
  private readonly place = new Matrix4();
  private readonly paint = new Color();
  /** The cars the last frame drew that have a plain car in their place, and a number that grows when they change. */
  drawn: ReadonlySet<StreetCarPlacement> = new Set();
  change = 0;
  private disposed = false;

  constructor(renderer?: WebGLRenderer, depth = { value: [1, 0, 0] }, night: StreetCarUniforms["night"] = {}) {
    this.uniforms = { eye: { value: new Vector3() }, light: { value: new Vector4(1, 0, 0, 0) }, plate: { value: new Vector4(0, 0, 0, OWN_PLATES) }, depth, night, street: this.street.uniforms };
    this.shadowMat = carShadowMaterial(depth);
    this.glows = new RoadGlows(depth);
    this.dayMap = renderer ? createStreetCarEnvMap(renderer) : null;
    this.nightMap = renderer ? createStreetCarNightMap(renderer) : null;
    this.body = streetCarMaterial(this.dayMap, this.uniforms, false);
    this.glass = streetCarMaterial(this.dayMap, this.uniforms, true);
  }

  private model(car: StreetCarPlacement, lod: CarLod, clearGlass: boolean, allowFetch: boolean): CarModel | null {
    const right = lod === "close" && !!car.right, key = `${car.id}:${lod}${right ? ":right" : ""}`, known = this.models.get(key);
    if (known !== undefined || !allowFetch) return known ?? null;
    if (lod === "close") {
      // A file that is still unpacking continues to occupy its slot, even after its car went out of sight.
      let used = this.decoding;
      for (const [name, model] of this.models) if (model && name.includes(":close")) used++;
      if (used >= CLOSE_KINDS) return null;
      this.decoding++;
    }
    const request = Symbol();
    this.fetching.set(key, request);
    this.models.set(key, null);
    import("./street-car-models.ts").then(({ loadCarModel }) => loadCarModel(car.id, lod, clearGlass, right)).then((model) => {
      if (!this.disposed && this.fetching.get(key) === request) {
        this.fetching.delete(key);
        this.models.set(key, model);
      }
      else { model.body.dispose(); model.glass?.dispose(); }
    }).catch((error: unknown) => {
      if (this.fetching.get(key) === request) this.fetching.delete(key);
      console.error("StreetCarLayer failed to load", key, error);
    }).finally(() => { if (lod === "close") this.decoding--; });
    return null;
  }

  /** The model of a crashed car. The code that bends it comes with the first one; until then it stands there whole. */
  private bent(key: string, model: CarModel, wreck: NonNullable<StreetCarPlacement["wreck"]>): ReturnType<BentCars["of"]> {
    if (this.bents) return this.bents.of(key, model, wreck);
    if (this.bentsAsked) return [key, model];
    this.bentsAsked = true;
    import("./street-car-crash.ts").then(({ BentCars }) => {
      if (!this.disposed) this.bents = new BentCars((gone) => { for (const part of [gone, `${gone}:glass`]) { const batch = this.batches.get(part); if (batch) this.drop(batch); this.batches.delete(part); } });
    }).catch((error: unknown) => { console.error("StreetCarLayer failed to load the crash code", error); });
    return [key, model];
  }

  // Reserve slots before starting any request. A late reply cannot replace the next occupant of its slot.
  private cabins(seen: readonly { car: StreetCarPlacement; dist: number }[]): Set<string> {
    const wanted = new Set<string>();
    let count = 0;
    for (const { car, dist } of seen) {
      if (dist >= CLOSE_REACH || count === CLOSE_MOST) break;
      if (!CLOSE_CARS.has(car.id)) continue;
      const key = cabinKey(car);
      if (wanted.size === CLOSE_KINDS && !wanted.has(key)) continue;
      wanted.add(key);
      count++;
    }
    for (const [key, model] of this.models) if (key.includes(":close") && !wanted.has(key)) {
      for (const name of [key, key + ":glass"]) {
        const batch = this.batches.get(name);
        if (batch) { this.drop(batch, true); this.batches.delete(name); }
      }
      model?.body.dispose(); model?.glass?.dispose();
      this.models.delete(key); this.fetching.delete(key);
    }
    return wanted;
  }

  /** Adds one instance to the batch of `source`, which grows by doubling. */
  private add(batches: Map<string, CarBatch>, key: string, source: BufferGeometry, material: Material, car: StreetCarPlacement, order: number): void {
    let batch = batches.get(key);
    if (!batch || batch.count === batch.mesh.instanceMatrix.count) {
      const room = Math.max(8, (batch?.count ?? 0) * 2), geometry = new BufferGeometry(), painted = material !== this.shadowMat;
      for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, attribute);
      geometry.setIndex(source.getIndex());
      const paint = painted ? new InstancedBufferAttribute(new Float32Array(room * 4), 4) : null;
      if (paint) geometry.setAttribute("carPaint", paint);
      const mesh = new InstancedMesh(geometry, material, room);
      mesh.frustumCulled = false; mesh.renderOrder = order;
      if (batch) {
        mesh.instanceMatrix.array.set(batch.mesh.instanceMatrix.array);
        if (paint && batch.paint) paint.array.set(batch.paint.array);
        this.drop(batch);
      }
      batch = { mesh, paint, count: batch?.count ?? 0 };
      batches.set(key, batch);
    }
    batch.mesh.setMatrixAt(batch.count, this.place);
    // The fourth channel carries the switches on this instance. Braking reverses its sign; 24 flashes both hazard sides.
    const turn = car.wreck?.blink ? 24 : car.signal === -1 ? 8 : car.signal === 1 ? 16 : 0;
    const lamps = turn + (car.taxi ? 4 : 0) + (car.moving || car.braking ? 1 : 0);
    batch.paint?.setXYZW(batch.count, this.paint.r, this.paint.g, this.paint.b, car.braking ? -lamps : lamps);
    batch.count++;
  }

  // Growth keeps the shared buffers. On eviction dispose them on the geometry the renderer actually drew.
  private drop({ mesh }: CarBatch, release = false): void {
    mesh.dispose();
    const { geometry } = mesh;
    if (!release) {
      for (const name of Object.keys(geometry.attributes)) if (name !== "carPaint") geometry.deleteAttribute(name);
      geometry.setIndex(null);
    }
    geometry.dispose();
  }

  drive(traffic: Parameters<StreetDrivers["take"]>[0], city: string, view: Parameters<StreetDrivers["take"]>[2]) {
    return this.drivers.take(traffic, city, view, (car, dist) => {
      // Keep drawing the previous level of this car until the next one is ready.
      const level = dist < 9 ? "near" : dist < 26 ? "mid" : "far";
      return !!(this.model(car, level, level === "near", true) ?? this.model(car, "mid", false, false)
        ?? this.model(car, "far", false, false) ?? this.model(car, "near", true, false));
    });
  }

  /** Collects the cars of `tiles` in view and appends their draws and lights to `target`. Returns how many it drew. */
  emit(tiles: readonly CarHolder[], view: AxisView, lighting: SceneLighting, target: Object3D[], plates?: CityPlates, trees?: TreeFrame | null, crashCars: readonly StreetCarPlacement[] = []): number {
    this.drivers.riders.length = 0;
    if (!view.perspective && !crashCars.length) { this.cabins([]); this.keep(new Set()); return 0; }
    // Find opens a parallel view. Shade the wrecks from its viewing direction and
    // choose detail by projected size. Parked cars keep their ordinary map pass.
    const { front } = view, focal = view.perspective?.focal ?? view.h, range = focal / view.scale;
    const eye = view.perspective?.eye ?? front.map((v, i) => crashCars[0]!.at[i]! + v * range);
    const [ex = 0, ey = 0, ez = 0] = eye;
    const moved = Number.isFinite(this.lastEye.x) ? Math.hypot(ex - this.lastEye.x, ey - this.lastEye.y, ez - this.lastEye.z) : 0;
    this.lastEye.set(ex, ey, ez);
    this.uniforms.eye.value.set(ex, ey, ez);
    platesInto(this.uniforms.plate.value, plates);

    const lowTier = phoneTier();
    const nearDist = lowTier ? 3.5 : 9, midDist = lowTier ? 12 : 26;
    // Defer new models during active mobile camera motion so p95 stays locked to 16.7 ms/f.
    const allowFetch = !lowTier || moved < 0.04;
    const seen: { car: StreetCarPlacement; dist: number }[] = [];
    this.bents?.fragments(crashCars, this.uniforms.depth, target);
    if (view.perspective) parkedInView(tiles, view, lowTier, seen);
    for (const batch of this.batches.values()) batch.count = 0;
    seen.sort((a, b) => a.dist - b.dist);
    seen.length = Math.min(seen.length, lowTier ? 14 : 88 - Math.min(16, this.drivers.vehicles.size + crashCars.length));
    for (const car of crashCars) seen.push({ car, dist: view.perspective ? Math.hypot(car.at[0] - ex, car.at[1] - ey, car.at[2] - ez) : range });
    for (const car of this.drivers.vehicles.keys()) {
      const dist = Math.hypot(car.at[0] - ex, car.at[1] - ey, car.at[2] - ez);
      seen.push({ car, dist });
    }
    if (this.drivers.vehicles.size || crashCars.length) seen.sort((a, b) => a.dist - b.dist);

    const cabins = this.cabins(lowTier ? [] : seen);
    let drawn = 0, close = 0;
    const plain = new Set<StreetCarPlacement>();
    for (const { car, dist } of seen) {
      // The cabin is fetched only where the near car already stands beside the eye.
      const open = !lowTier && dist < CLOSE_REACH && close < CLOSE_MOST && cabins.has(cabinKey(car)) && this.models.get(`${car.id}:near`);
      const want: CarLod = open && this.model(car, "close", true, allowFetch) ? "close" : dist < nearDist ? "near" : dist < midDist ? "mid" : "far";
      let lod: CarLod | undefined, model: CarModel | null = null;
      for (lod of car.plain ? [want, "mid"] as const : [want, "mid", "far"] as const) if ((model = this.model(car, lod, (lod === "near" || lod === "close") && !lowTier, allowFetch))) break;
      if (!model && car.moving) {
        lod = "near";
        model = this.model(car, lod, true, false);
      }
      if (!model) continue;
      const { widthM, lengthM } = STREET_CAR_SPECS[car.id]; let key = `${car.id}:${lod}${lod === "close" && car.right ? ":right" : ""}`;
      this.stand(car);
      if (model.more) {
        close++;
        if (car.moving) this.drivers.seat(car);
        this.closeBody ??= streetCarMaterial(this.body.envMap, this.uniforms, false, model.more); this.closeGlass ??= streetCarMaterial(this.body.envMap, this.uniforms, true, model.more);
      }
      let nose = 0, tail = 0;
      if (car.wreck) [key, model, [nose, tail] = [0, 0]] = this.bent(key, model, car.wreck);
      this.add(this.batches, key, model.body, lod === "close" && this.closeBody || this.body, car, 0);
      if (model.glass) this.add(this.batches, `${key}:glass`, model.glass, lod === "close" && this.closeGlass || this.glass, car, 2);
      this.place.makeRotationY(-car.yaw).scale(new Vector3(widthM * car.scale * 1.18, 1, (lengthM - nose - tail) * car.scale * 1.1)).setPosition(car.at[0], car.at[1] + 0.006, car.at[2]);
      if (nose || tail) this.place.multiply(new Matrix4().makeTranslation(0, 0, (tail - nose) / 2 / ((lengthM - nose - tail) * 1.1)));
      this.add(this.batches, "shadow", this.shadowGeo, this.shadowMat, car, 1);
      if (car.plain) plain.add(car);
      if (car.moving && lighting.glow > 0) this.lamps(car, widthM, lengthM, lighting);
      drawn++;
    }
    this.drivers.vehicles.clear();
    this.keep(plain);
    if (drawn) { this.street.update(this.uniforms.eye.value, lighting, tiles, this.walls, trees); this.finish(this.batches, lighting, target); }
    if (lighting.glows?.length) this.glows.emit(lighting.glows, this.uniforms.eye.value, lighting, target);
    return drawn;
  }

  // The head and tail lamps of a driving car on the road, among those of the trams and buses (vehicle-frame.ts).
  private lamps({ at, yaw, scale, braking }: StreetCarPlacement, widthM: number, lengthM: number, lighting: SceneLighting): void {
    const to = lengthM * scale / 2, turn = [Math.cos(yaw + Math.PI / 2), Math.sin(yaw + Math.PI / 2)], piece = { at, turn, from: -to, to, side: widthM * scale * .4 };
    (lighting.glows ??= []).push({ ...piece, kind: "head" }, { ...piece, kind: "tail", power: braking ? 2 : 1 });
  }

  private keep(plain: ReadonlySet<StreetCarPlacement>): void {
    if (plain.size !== this.drawn.size || [...plain].some((car) => !this.drawn.has(car))) this.change++;
    this.drawn = plain;
  }

  /** Adds the cars the canal mirrors to `target`, one draw a model, also those above the picture. Returns how many. */
  mirror(tiles: readonly CarHolder[], view: AxisView, lighting: SceneLighting, target: Object3D[]): number {
    if (!view.perspective || phoneTier()) return 0;
    const seen: { car: StreetCarPlacement; dist: number }[] = [];
    mirroredInView(tiles, view, seen);
    for (const batch of this.mirrored.values()) batch.count = 0;
    seen.sort((a, b) => a.dist - b.dist);
    let drawn = 0;
    for (const { car } of seen.slice(0, MIRROR_CARS)) {
      const model = this.model(car, "far", false, true) ?? this.model(car, "mid", false, false);
      if (!model) continue;
      this.stand(car);
      this.add(this.mirrored, car.id, model.body, this.body, car, 0);
      drawn++;
    }
    if (drawn) this.finish(this.mirrored, lighting, target);
    return drawn;
  }

  /** Sets the paint and the place of the next instance. */
  private stand(car: StreetCarPlacement): void {
    this.paint.setHex(car.paintHex);
    this.place.makeRotationY(-car.yaw).scale(new Vector3(car.scale, car.scale, car.scale)).setPosition(car.at[0], car.at[1] - 0.002, car.at[2]);
    if (!car.tilt) return;
    const [dip, lean, lift] = crashTilt(car.tilt[0], car.tilt[1]);
    this.place.multiply(new Matrix4().makeTranslation(0, lift, 0)).multiply(new Matrix4().makeRotationX(dip)).multiply(new Matrix4().makeRotationZ(lean));
  }

  private finish(batches: Map<string, CarBatch>, lighting: SceneLighting, target: Object3D[]): void {
    for (const { mesh, paint, count } of batches.values()) if (count) {
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      if (paint) paint.needsUpdate = true;
      target.push(mesh);
    }
    this.syncLights(lighting);
    target.push(this.sky, this.sun, this.fill);
  }

  private syncLights(lighting: SceneLighting): void {
    const glow = Math.max(0, Math.min(1, lighting.glow)), night = glow > 0.5, s = lighting.sun;
    this.shadowMat.uniforms["uAlpha"]!.value = Math.max(0.45, 0.90 * (1 - glow * 0.35));
    // By day the bright street stands in dark paint; after dark the lit windows and lamps do, as the eye would open to them.
    this.uniforms.light.value.set(night ? 3.1 : 1 - glow * 0.72, night ? 3.4 : 1.8, glow > 0.15 ? glow : 0, glow);
    const map = night ? this.nightMap : this.dayMap;
    for (const material of [this.body, this.glass, this.closeBody, this.closeGlass]) if (material) material.envMap = map;
    if (s) {
      const sx = s.direction[0] * 100, sy = Math.max(18, s.direction[1] * 100), sz = s.direction[2] * 100;
      this.sun.position.set(sx, sy, sz);
      this.sun.color.setRGB(s.color[0], s.color[1], s.color[2]);
      this.sun.intensity = (1 - glow * 0.88) * 2.2;
      this.sky.intensity = 0.48 + 1.48 * (1 - glow * 0.74);
      this.fill.position.set(-sx, 38, -sz);
    } else {
      this.sun.position.set(40, 80, 35);
      this.sun.color.setRGB(lighting.gain[0], lighting.gain[1], lighting.gain[2]);
      this.sun.intensity = 1.9 * (1 - glow * 0.82);
      this.sky.intensity = 0.48 + 1.35 * (1 - glow * 0.74);
      this.fill.position.set(-40, 36, -35);
    }
    this.sky.color.setRGB(0.84, 0.90, 0.98);
    this.sky.groundColor.setRGB(0.56, 0.54, 0.52);
    this.fill.color.setHex(glow > 0.35 ? 0xffcf88 : 0xc4daf2);
    this.fill.intensity = glow > 0.35 ? 0.92 * glow : 1.15 * (1 - glow);
  }

  dispose(): void {
    this.disposed = true;
    this.glows.dispose();
    for (const batch of [...this.batches.values(), ...this.mirrored.values()]) this.drop(batch, true);
    for (const model of this.models.values()) { model?.body.dispose(); model?.glass?.dispose(); }
    this.bents?.dispose();
    this.batches.clear(); this.mirrored.clear(); this.models.clear(); this.fetching.clear();
    for (const part of [this.dayMap, this.nightMap, this.body, this.glass, this.closeBody, this.closeGlass, this.shadowGeo, this.shadowMat]) part?.dispose();
  }
}
