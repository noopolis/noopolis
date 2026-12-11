// Headless landing capture hooks: override the lighting clock without advancing simulation time.
import { useEffect } from "react";
import { frameTransition, type FrameSampler, type LiveFrame } from "../../simulation/live/index.ts";
import { daylightLight, daylightPhase } from "@noopolis/model";

export function captureMode(): boolean {
  return new URLSearchParams(location.search).get("capture") === "landing";
}

export function daylightAtMinute(minute: number): NonNullable<LiveFrame["daylight"]> {
  const wrapped = ((minute % 1440) + 1440) % 1440;
  const light = Math.round(daylightLight(wrapped) * 1e6) / 1e6;
  return { minute: wrapped, light, phase: daylightPhase(wrapped, light) };
}

// The picture a paused capture draws when a step lands: the step's start, because the capture then paints its way
// forward through it. Drawing the step's end first would run render time backwards on the next paint, and the sky
// re-places every cloud when time runs backwards.
export function settledFrame(frame: LiveFrame, sample: FrameSampler | false | null | undefined, holding: boolean): LiveFrame {
  return holding && sample ? sample(0) : frame;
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
      const { fraction, minute } = (event.detail ?? {}) as { fraction: number; minute: number };
      if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1 || !Number.isFinite(minute)) return;
      const sampleFrame = sample?.(fraction) ?? frame;
      const daylight = daylightAtMinute(minute);
      show({ ...sampleFrame, daylight, ...(sampleFrame.weather && {
        weather: { ...sampleFrame.weather, sun: daylight.light * Math.max(0, 1 - sampleFrame.weather.cloud - 0.12 * sampleFrame.weather.rain) },
      }) });
    };
    window.addEventListener("noopolis:capture-frame", paint);
    target.dataset["captureStepMs"] = String(stepMs);
    target.dataset["captureReadyTick"] = String(frame.tick);
    return () => {
      window.removeEventListener("noopolis:capture-frame", paint);
      delete target.dataset["captureStepMs"];
      delete target.dataset["captureReadyTick"];
    };
  }, [target, running, frame, previous, stepMs, show]);
}
