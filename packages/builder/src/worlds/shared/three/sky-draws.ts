// The sky in the scene renderer: the sky itself drawn first behind everything (sky-backdrop.ts) where the palette
// carries one, the cloud layer drawn last over the whole canvas through no depth, and the uniforms every lit surface
// reads for cloud shadows, the city's air, a low deck and wet ground (skyVertexChunk, skyFragmentChunk). The clouds, their shadows and the wet ground are worked out on the GPU before
// the scene draws (city-weather-passes.ts), at a cost level the display tier and the frame budget set
// (city-weather-quality.ts). Without a sky the uniforms leave every colour as it was.
import { DataTexture, RGBAFormat, UnsignedByteType, type BufferGeometry, type Material, type Texture, type WebGLRenderer } from "three";
import { cinematicLighting, pinnedQuality, qualityChoice } from "../../core/index.ts";
import { KOSCHMIEDER, skyFade, type SkyFrame, type SkyLight } from "../layout/index.ts";
import type { AxisView } from "./axis-camera.ts";
import { CloudPasses } from "./city-weather-passes.ts";
import { cloudGovernor, levelAt, tierLevel, viewLevel, type CloudLevel } from "./city-weather-quality.ts";
import { qualityProfile } from "./quality.ts";
import { SkyBackdrop } from "./sky-backdrop.ts";

// Metres per world unit where no weather says otherwise: every street world's (CITY_UNIT).
const STREET_UNIT = 2.4;
// The most the air fades a parallel view, whose distances stand in for a camera as far off as the view is wide.
const PARALLEL_HAZE = 0.55;
// How much of what lies under a low deck shows through it from over its top.
const DECK_VEIL = 0.55;

export type Emit = (geometry: BufferGeometry, material: Material, lines: boolean) => void;

export class SkyDraws {
  private readonly empty = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat, UnsignedByteType);
  // Shared with the scene materials by reference.
  readonly uniforms = {
    skyShadow: { value: this.empty as Texture },
    skyShadowFrame: { value: [0, 0, 0, 0] },
    skyShadowSlope: { value: [0, 0, 0] },
    skyHazeAxis: { value: [0, 0, 0, 0] },
    skyHaze: { value: [0, 0, 0, 0] },
    skyShade: { value: [0, 0, 0] },
    skyTable: { value: this.empty as Texture },
    skySun: { value: [0, 1, 0, 0] },
    skyAir: { value: [0, 0, 0, 0] },
    skyMirror: { value: [0, 0, 0] },
    skyEye: { value: [0, 0, 0, 0] },
    skyFront: { value: [0, 1, 0] },
    skyDeck: { value: [0, 0, 0, 0] },
    skyDeckBelow: { value: [0, 0, 0, 0] },
    skyDeckAbove: { value: [0, 0, 0, 0] },
  };
  private readonly backdrop = new SkyBackdrop(this.uniforms);
  private backed = false;
  // A level pinned by a harness measuring the cost of each; null follows the tier and the governor.
  pinnedLevel: number | null = null;
  private readonly governor = cloudGovernor(() => tierLevel(qualityProfile().tier));
  private passes: CloudPasses | null = null;
  private drawn = false;
  private shown = 0;

  private readonly renderer: WebGLRenderer;

  constructor(renderer: WebGLRenderer) {
    this.renderer = renderer;
  }

  // The cloud level this frame draws at, and the passes it ran (null before any sky).
  get level(): number { return this.shown; }
  get counts(): Readonly<CloudPasses["counts"]> | null { return this.passes?.counts ?? null; }

  // The materials of the sky and the cloud passes, so their programs can compile before the first sky draws.
  materials(): readonly Material[] {
    return [...this.backdrop.materials, ...(this.passes ??= new CloudPasses(this.renderer.domElement)).materials];
  }

  // Sets the uniforms for this frame's sky and view, and runs the cloud passes. `share`: the picture as a share of the canvas.
  prepare(sky: SkyFrame | null | undefined, view: AxisView, light?: SkyLight, share = 1, now = globalThis.performance?.now() ?? 0): void {
    const u = this.uniforms;
    this.drawn = false;
    this.air(sky, view, light);
    if (!sky) {
      u.skyShade.value[0] = u.skyShade.value[1] = u.skyShade.value[2] = 0;
      u.skyHaze.value[3] = 0;
      if (!this.backed) u.skyHazeAxis.value.fill(0);
      u.skyShadow.value = this.empty;
      return;
    }
    const across = view.w / view.scale, fade = skyFade(sky, across) * sky.veil;
    const level = this.levelFor(across, sky.fadeFar * 3, now);
    this.passes ??= new CloudPasses(this.renderer.domElement);
    this.drawn = this.passes.update(this.renderer, sky, view, level, fade, share);
    u.skyShadow.value = this.passes.shadow.texture;
    const r = sky.shadowFrame;
    u.skyShadowFrame.value[0] = r[0] ?? 0; u.skyShadowFrame.value[1] = r[1] ?? 0;
    u.skyShadowFrame.value[2] = 1 / (r[2] || 1); u.skyShadowFrame.value[3] = 1 / (r[3] || 1);
    u.skyShadowSlope.value[0] = sky.shadowSlope[0] ?? 0; u.skyShadowSlope.value[1] = sky.shadowSlope[1] ?? 0;
    u.skyShadowSlope.value[2] = sky.ground;
    u.skyShade.value[0] = sky.shadowStrength;
    u.skyShade.value[1] = sky.wet;
    u.skyShade.value[2] = sky.glow;
    // Haze: optical depth grows with distance behind the ground at the view's centre, seen from a camera as far off as
    // the view is wide. With the palette's sky the city's air takes over: the axis measures plain distance, faded by its own extinction.
    this.hazeAxis(view, sky.ground, this.backed ? 1 : sky.hazeDensity);
    for (let i = 0; i < 4; i++) u.skyHaze.value[i] = this.backed && i === 3 ? 0 : sky.haze[i] ?? 0;
    if (this.backed) u.skyAir.value[3] = sky.wet ? 0.35 : 0;
  }

  // The sky behind the scene, before anything else draws; nothing without a palette's sky.
  drawBackdrop(view: AxisView): void {
    if (this.backed) this.backdrop.draw(this.renderer, view);
  }

  // The city's air and a low deck, from the palette's sky (sky-light.ts) and the weather's ground and units.
  private air(sky: SkyFrame | null | undefined, view: AxisView, light: SkyLight | undefined): void {
    const u = this.uniforms;
    this.backed = this.backdrop.refresh(light);
    u.skyAir.value.fill(0);
    u.skyDeck.value.fill(0);
    if (!this.backed || !light) return;
    const { setup: { air, sun }, tones } = light, unit = sky?.unit ?? STREET_UNIT, ground = sky?.ground ?? 0;
    const cinematic = cinematicLighting();
    const airScale = cinematic && air.visibility > 12000 ? 1.65 : 1;
    u.skyTable.value = this.backdrop.table;
    u.skySun.value[0] = sun[0]; u.skySun.value[1] = sun[1]; u.skySun.value[2] = sun[2];
    u.skyAir.value[0] = (KOSCHMIEDER / air.visibility) * unit * airScale; u.skyAir.value[1] = cinematic ? 0.44 : PARALLEL_HAZE; u.skyAir.value[2] = 1;
    for (let i = 0; i < 3; i++) u.skyMirror.value[i] = tones.mirror[i] ?? 0;
    const eye = view.perspective?.airEye ?? view.perspective?.eye;
    u.skyEye.value[0] = eye?.[0] ?? 0; u.skyEye.value[1] = eye?.[1] ?? 0; u.skyEye.value[2] = eye?.[2] ?? 0; u.skyEye.value[3] = eye ? 1 : 0;
    u.skyFront.value[0] = view.front[0]; u.skyFront.value[1] = view.front[1]; u.skyFront.value[2] = view.front[2];
    // Without weather the old haze stays off and the axis measures plain distance (with weather prepare sets it).
    u.skyHaze.value[3] = 0;
    if (!sky) this.hazeAxis(view, 0, 1);
    const deck = tones.deck;
    if (air.ceiling === null || !deck) return;
    u.skyDeck.value[0] = ground + air.ceiling / unit; u.skyDeck.value[1] = ground + air.top / unit;
    u.skyDeck.value[2] = KOSCHMIEDER / air.inside * unit; u.skyDeck.value[3] = DECK_VEIL;
    for (let i = 0; i < 3; i++) {
      u.skyDeckBelow.value[i] = deck[i] ?? 0;
      u.skyDeckAbove.value[i] = Math.min(1, (deck[i] ?? 0) * 1.18 + 0.04);
    }
  }

  // Haze distance along the view, seen from a camera as far off as the view is wide, scaled by `density`.
  private hazeAxis(view: AxisView, ground: number, density: number): void {
    const u = this.uniforms, f = view.front, c = view.right[0], sn = -view.right[2], ct = -view.down[1], st = f[1];
    const across = view.w / view.scale, cu = (view.w / 2 - view.ox) / view.scale;
    const cv = Math.abs(st) > 1e-6 ? ((view.h / 2 - view.oy) / view.scale + ground * ct) / st : 0;
    const centre = f[0] * (cu * c + cv * sn) + f[1] * ground + f[2] * (cv * c - cu * sn);
    u.skyHazeAxis.value[0] = -f[0] * density; u.skyHazeAxis.value[1] = -f[1] * density; u.skyHazeAxis.value[2] = -f[2] * density;
    u.skyHazeAxis.value[3] = (centre + across * .8) * density;
  }

  // The clouds, after everything else: laid over the scene by day, and as a glow that only lightens it by night.
  emit(emit: Emit): void {
    if (!this.drawn || !this.passes) return;
    if (this.passes.overShare > 0) emit(this.passes.triangle, this.passes.composite, false);
    if (this.passes.glowShare > 0) emit(this.passes.triangle, this.passes.glow, false);
  }

  dispose(): void {
    this.passes?.dispose();
    this.passes = null;
    this.backdrop.dispose();
    this.empty.dispose();
    this.uniforms.skyShadow.value = this.empty;
    this.uniforms.skyTable.value = this.empty;
  }

  // A pinned tier draws at its own level so pictures stay the same; an automatic one follows the frame budget.
  private levelFor(across: number, far: number, now: number): CloudLevel {
    const pinned = pinnedQuality() !== null || qualityChoice() !== "auto";
    const level = this.pinnedLevel ?? (pinned ? tierLevel(qualityProfile().tier) : this.governor.note(now));
    this.shown = viewLevel(level, across, far);
    return levelAt(this.shown);
  }
}
