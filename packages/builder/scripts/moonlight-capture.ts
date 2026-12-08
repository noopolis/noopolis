// Shared instants, camera aim and luminance reads for moonlight browser verification.
import type { Page } from "playwright-core";
import type { CaptureCamera } from "./capture-helpers.ts";

export type MoonPhaseShot = "full" | "half" | "new";

export interface MoonShotInstant {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly dayOffset: number;
  readonly file: string;
  readonly label: string;
}

export const moonShotInstants: Record<MoonPhaseShot, MoonShotInstant> = {
  full: {
    year: 2026, month: 2, day: 1, hour: 23, minute: 9, dayOffset: 31,
    file: "amsterdam-night-full-moon.png",
    label: "2026-02-01 23:09 Europe/Amsterdam (full moon)",
  },
  half: {
    year: 2026, month: 1, day: 26, hour: 21, minute: 0, dayOffset: 25,
    file: "amsterdam-night-half-moon.png",
    label: "2026-01-26 21:00 Europe/Amsterdam (first quarter)",
  },
  new: {
    year: 2026, month: 1, day: 18, hour: 21, minute: 0, dayOffset: 17,
    file: "amsterdam-night-new-moon.png",
    label: "2026-01-18 21:00 Europe/Amsterdam (new moon)",
  },
};

export function weatherDayOffset(instant: MoonShotInstant): number {
  return instant.dayOffset;
}

export interface MoonStreetCamera extends CaptureCamera {
  readonly captureFov: number;
}

// Street eyes aimed at each moon's azimuth. Full and new share one eye so the city crop is comparable.
// Half looks the other way, toward the south-west moon. The Westertoren sits just left of the full disc.
export function moonShotCamera(phase: MoonPhaseShot): MoonStreetCamera {
  if (phase === "half") {
    return { anchor: [-257.8, 7, -92.7], yaw: 2.31, tilt: -0.3, captureFov: 82 };
  }
  return { anchor: [-275.8, 10, -76.3], yaw: -2.4, tilt: -0.3, captureFov: 82 };
}

/** Mean luminance of the city band only (below the sky). */
export async function meanCanvasLuminance(page: Page): Promise<number> {
  const shot = await page.locator(".map-stage").screenshot({ type: "png" });
  const encoded = shot.toString("base64");
  return page.evaluate(async (imageBase64: string) => {
    const blob = await fetch(`data:image/png;base64,${imageBase64}`).then((r) => r.blob());
    const bitmap = await createImageBitmap(blob);
    const x0 = Math.floor(bitmap.width * 0.2);
    const y0 = Math.floor(bitmap.height * 0.48);
    const cropW = Math.floor(bitmap.width * 0.6);
    const cropH = Math.floor(bitmap.height * 0.44);
    const sampleW = Math.min(480, cropW);
    const sampleH = Math.min(300, cropH);
    const canvas = new OffscreenCanvas(sampleW, sampleH);
    const ctx = canvas.getContext("2d");
    if (!ctx) return 0;
    ctx.drawImage(bitmap, x0, y0, cropW, cropH, 0, 0, sampleW, sampleH);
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