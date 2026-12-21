// Headless landing capture hooks: override daylight and weather independently of simulation ticks.
import { useEffect } from "react";
import { frameTransition, type FrameSampler, type LiveFrame, type LiveWeather } from "../../simulation/live/index.ts";
import { daylightLight, daylightPhase } from "@noopolis/model";

export interface CaptureFrameDetail {
  readonly fraction: number;
  readonly minute: number;
  readonly weather?: LiveWeather;
  readonly rainTime?: number;
  readonly weatherSpeed?: number;
  readonly cloudState?: { readonly driftX: number; readonly driftZ: number; readonly evolve: number };
  readonly weatherSnap?: boolean;
}

export function captureMode(): boolean {
  return new URLSearchParams(location.search).get("capture") === "landing";
}

export function daylightAtMinute(minute: number): NonNullable<LiveFrame["daylight"]> {
  const wrapped = ((minute % 1440) + 1440) % 1440;
  const light = Math.round(daylightLight(wrapped) * 1e6) / 1e6;
  return { minute: wrapped, light, phase: daylightPhase(wrapped, light) };
}

/** Composes one capture frame with independent daylight and optional weather overrides. */
export function applyCaptureFrameOverrides(
  sampleFrame: LiveFrame,
  detail: CaptureFrameDetail,
  stepMs?: number,
): LiveFrame {
  const daylight = daylightAtMinute(detail.minute);
  const baseWeather = detail.weather ?? sampleFrame.weather;
  const weather = baseWeather
    ? {
      ...baseWeather,
      sun: daylight.light
        * Math.max(0, 1 - baseWeather.cloud - 0.12 * baseWeather.rain)
        * (1 - 0.7 * (baseWeather.fog ?? 0)),
    }
    : undefined;
  const cloudSecPerTick = typeof detail.weatherSpeed === "number"
    && Number.isFinite(detail.weatherSpeed)
    && detail.weatherSpeed > 0
    && typeof stepMs === "number"
    && Number.isFinite(stepMs)
    && stepMs > 0
    ? (stepMs / 1000) * detail.weatherSpeed
    : undefined;
  return {
    ...sampleFrame,
    daylight,
    ...(weather ? { weather } : {}),
    ...(typeof detail.rainTime === "number" && Number.isFinite(detail.rainTime) ? { rainTime: detail.rainTime } : {}),
    ...(cloudSecPerTick !== undefined ? { cloudSecPerTick } : {}),
    ...(detail.cloudState ? { cloudState: detail.cloudState } : {}),
    ...(detail.weatherSnap ? { weatherSnap: true } : {}),
  };
}

// The picture a paused capture draws when a step lands: the step's start, because the capture then paints its way
// forward through it. Drawing the step's end first would run render time backwards on the next paint, and the sky
// re-places every cloud when time runs backwards.
export function settledFrame(frame: LiveFrame, sample: FrameSampler | false | null | undefined, holding: boolean): LiveFrame {
  return holding && sample ? sample(0) : frame;
}

const CAPTURE_DATASET_KEYS = [
  "captureDaylightMinute",
  "captureDaylightPhase",
  "captureDaylightLight",
  "captureWeatherCloud",
  "captureWeatherRain",
  "captureWeatherWet",
  "captureWeatherSun",
  "captureWeatherWind",
  "captureWeatherFog",
] as const;

function stampCaptureStats(target: HTMLElement, frame: LiveFrame): void {
  const round = (value: number): string => String(Math.round(value * 1000) / 1000);
  if (frame.daylight) {
    target.dataset["captureDaylightMinute"] = String(Math.round(frame.daylight.minute * 100) / 100);
    target.dataset["captureDaylightPhase"] = frame.daylight.phase;
    target.dataset["captureDaylightLight"] = round(frame.daylight.light);
  }
  if (frame.weather) {
    target.dataset["captureWeatherCloud"] = round(frame.weather.cloud);
    target.dataset["captureWeatherRain"] = round(frame.weather.rain);
    target.dataset["captureWeatherWet"] = round(frame.weather.wet);
    target.dataset["captureWeatherSun"] = round(frame.weather.sun);
    target.dataset["captureWeatherWind"] = round(frame.weather.wind);
    target.dataset["captureWeatherFog"] = round(frame.weather.fog ?? 0);
  }
}

export function useCaptureFrames(
  target: HTMLElement | null,
  running: boolean,
  frame: LiveFrame | undefined,
  previous: LiveFrame | null,
  stepMs: number,
  show: (frame: LiveFrame) => void,
): void {
  useEffect(() => {
    if (!captureMode() || !frame || !target || running) return;
    const sample = frameTransition(previous, frame, true);
    const paint = (event: Event): void => {
      if (!(event instanceof CustomEvent)) return;
      const detail = (event.detail ?? {}) as CaptureFrameDetail;
      if (!Number.isFinite(detail.fraction) || detail.fraction < 0 || detail.fraction > 1 || !Number.isFinite(detail.minute)) return;
      const sampleFrame = sample?.(detail.fraction) ?? frame;
      const drawn = applyCaptureFrameOverrides(sampleFrame, detail, stepMs);
      stampCaptureStats(target, drawn);
      show(drawn);
    };
    window.addEventListener("noopolis:capture-frame", paint);
    target.dataset["captureStepMs"] = String(stepMs);
    target.dataset["captureReadyTick"] = String(frame.tick);
    return () => {
      window.removeEventListener("noopolis:capture-frame", paint);
      delete target.dataset["captureStepMs"];
      delete target.dataset["captureReadyTick"];
      for (const key of CAPTURE_DATASET_KEYS) delete target.dataset[key];
    };
  }, [target, running, frame, previous, stepMs, show]);
}
