// The sky in the scene renderer: the cloud layer drawn last over the whole canvas through no depth (nothing in a
// city stands above a cloud), and the uniforms every lit surface reads for cloud shadows, haze and wet ground
// (skyVertexChunk, skyFragmentChunk). The clouds, their shadows and the wet ground are worked out on the GPU before
// the scene draws (city-weather-passes.ts), at a cost level the display tier and the frame budget set
// (city-weather-quality.ts). Without a sky the uniforms leave every colour as it was.
import { DataTexture, RGBAFormat, UnsignedByteType, type BufferGeometry, type Material, type Texture, type WebGLRenderer } from "three";
import { pinnedQuality, qualityChoice } from "../../contract/quality.ts";
import { skyFade, type SkyFrame } from "../layout/city-weather-sky.ts";
import type { AxisView } from "./axis-camera.ts";
import { CloudPasses } from "./city-weather-passes.ts";
import { cloudGovernor, levelAt, tierLevel, viewLevel, type CloudLevel } from "./city-weather-quality.ts";
import { qualityProfile } from "./quality.ts";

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
  };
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

  // The materials of the cloud passes, so their programs can compile before the first sky draws.
  materials(): readonly Material[] {
    return (this.passes ??= new CloudPasses()).materials;
  }

  // Sets the uniforms for this frame's sky and view, and runs the cloud passes.
  prepare(sky: SkyFrame | null | undefined, view: AxisView, now = globalThis.performance?.now() ?? 0): void {
    const u = this.uniforms;
    this.drawn = false;
    if (!sky) {
      u.skyShade.value[0] = u.skyShade.value[1] = u.skyShade.value[2] = 0;
      u.skyHaze.value[3] = 0;
      u.skyHazeAxis.value.fill(0);
      u.skyShadow.value = this.empty;
      return;
    }
    const across = view.w / view.scale, fade = skyFade(sky, across);
    const level = this.levelFor(across, sky.fadeFar * 3, now);
    this.passes ??= new CloudPasses();
    this.drawn = this.passes.update(this.renderer, sky, view, level, fade);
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
    // the view is wide.
    const f = view.front, density = sky.hazeDensity, c = view.right[0], sn = -view.right[2], ct = -view.down[1], st = f[1];
    const cu = (view.w / 2 - view.ox) / view.scale;
    const cv = Math.abs(st) > 1e-6 ? ((view.h / 2 - view.oy) / view.scale + sky.ground * ct) / st : 0;
    const centre = f[0] * (cu * c + cv * sn) + f[1] * sky.ground + f[2] * (cv * c - cu * sn);
    u.skyHazeAxis.value[0] = -f[0] * density; u.skyHazeAxis.value[1] = -f[1] * density; u.skyHazeAxis.value[2] = -f[2] * density;
    u.skyHazeAxis.value[3] = (centre + across * .8) * density;
    for (let i = 0; i < 4; i++) u.skyHaze.value[i] = sky.haze[i] ?? 0;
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
    this.empty.dispose();
    this.uniforms.skyShadow.value = this.empty;
  }

  // A pinned tier draws at its own level so pictures stay the same; an automatic one follows the frame budget.
  private levelFor(across: number, far: number, now: number): CloudLevel {
    const pinned = pinnedQuality() !== null || qualityChoice() !== "auto";
    const level = this.pinnedLevel ?? (pinned ? tierLevel(qualityProfile().tier) : this.governor.note(now));
    this.shown = viewLevel(level, across, far);
    return levelAt(this.shown);
  }
}
