// Shared ephemeris instants, camera aim and luminance reads for moonlight browser verification.
import type { Page } from "playwright-core";
import { dayOfYear } from "../src/worlds/shared/layout/sun-position.ts";
import { lunarPosition, type LunarPosition } from "../src/worlds/shared/layout/moon-position.ts";
import { moonSkyPlace } from "../src/worlds/shared/layout/moon-sky.ts";
import type { CaptureCamera } from "./capture-helpers.ts";

const AMSTERDAM = { lat: 52.3731, lon: 4.8929, timeZone: "Europe/Amsterdam" };

export type MoonPhaseShot = "full" | "half" | "new";

export interface MoonShotInstant {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly file: string;
  readonly label: string;
}

export const moonShotInstants: Record<MoonPhaseShot, MoonShotInstant> = {
  full: {
    year: 2026, month: 2, day: 1, hour: 23, minute: 9,
    file: "amsterdam-night-full-moon.png",
    label: "2026-02-01 23:09 Europe/Amsterdam (full moon)",
  },
  half: {
    year: 2026, month: 1, day: 26, hour: 21, minute: 0,
    file: "amsterdam-night-half-moon.png",
    label: "2026-01-26 21:00 Europe/Amsterdam (first quarter)",
  },
  new: {
    year: 2026, month: 1, day: 18, hour: 21, minute: 0,
    file: "amsterdam-night-new-moon.png",
    label: "2026-01-18 21:00 Europe/Amsterdam (new moon)",
  },
};

const streetAnchor: readonly [number, number, number] = [-252, 16, -64];

export function weatherDayOffset(instant: MoonShotInstant): number {
  return dayOfYear(instant.year, instant.month, instant.day) - 1;
}

export function ephemerisAt(instant: MoonShotInstant): LunarPosition {
  return lunarPosition({
    ...AMSTERDAM,
    dayOfYear: dayOfYear(instant.year, instant.month, instant.day),
    minute: instant.hour * 60 + instant.minute,
  });
}

function axisView(yaw: number, tilt: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt);
  return { right: [c, 0, -s] as const, down: [s * st, -ct, c * st] as const, front: [s * ct, st, c * ct] as const };
}

/** Aim the orbit camera so the moon sits in the upper sky while keeping street context in frame. */
export function cameraForMoonShot(phase: MoonPhaseShot, ephem: LunarPosition): CaptureCamera {
  if (phase === "new") {
    return { cityAnchor: [...streetAnchor], yaw: -0.14, tilt: 0.24, zoom: 14.5 };
  }
  const yaw = Math.atan2(ephem.direction[0], ephem.direction[2]);
  const moonLight = {
    direction: [...ephem.direction] as [number, number, number],
    elevation: ephem.elevation,
    azimuth: ephem.azimuth,
    color: [0.1, 0.12, 0.2] as [number, number, number],
    shadowStrength: 0.1,
    illuminated: ephem.illuminated,
    brightLimb: ephem.brightLimb,
    visible: true,
  };
  let best: { tilt: number; y: number } | null = null;
  for (let tilt = 0.48; tilt <= 0.92; tilt += 0.02) {
    const place = moonSkyPlace(axisView(yaw, tilt), moonLight);
    if (!place) continue;
    if (place.y >= 0.14 && place.y <= 0.48 && (!best || place.y < best.y)) best = { tilt, y: place.y };
  }
  if (best) {
    return { cityAnchor: [...streetAnchor], yaw, tilt: best.tilt, zoom: 14.5, captureFov: 48 };
  }
  return { cityAnchor: [...streetAnchor], yaw, tilt: 0.78, zoom: 14.5, captureFov: 48 };
}

export async function meanCanvasLuminance(page: Page): Promise<number> {
  const shot = await page.locator(".map-stage").screenshot({ type: "png" });
  const encoded = shot.toString("base64");
  return page.evaluate(async (imageBase64: string) => {
    const blob = await fetch(`data:image/png;base64,${imageBase64}`).then((r) => r.blob());
    const bitmap = await createImageBitmap(blob);
    const sampleW = Math.min(480, bitmap.width);
    const sampleH = Math.min(300, bitmap.height);
    const canvas = new OffscreenCanvas(sampleW, sampleH);
    const ctx = canvas.getContext("2d");
    if (!ctx) return 0;
    ctx.drawImage(bitmap, 0, 0, sampleW, sampleH);
    const { data } = ctx.getImageData(0, 0, sampleW, sampleH);
    let sum = 0;
    let count = 0;
    const step = Math.max(1, Math.floor(Math.sqrt((sampleW * sampleH) / 10_000)));
    for (let y = 0; y < sampleH; y += step) {
      for (let x = 0; x < sampleW; x += step) {
        const i = (y * sampleW + x) * 4;
        const r = data[i]! / 255;
        const g = data[i + 1]! / 255;
        const b = data[i + 2]! / 255;
        const lr = r <= 0.04045 ? r / 12.92 : ((r + 0.055) / 1.055) ** 2.4;
        const lg = g <= 0.04045 ? g / 12.92 : ((g + 0.055) / 1.055) ** 2.4;
        const lb = b <= 0.04045 ? b / 12.92 : ((b + 0.055) / 1.055) ** 2.4;
        sum += 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
        count++;
      }
    }
    bitmap.close();
    return count ? sum / count : 0;
  }, encoded);
}