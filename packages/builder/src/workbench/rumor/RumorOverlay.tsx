// The lockdown rumor cutaway over the world view, opened with `?rumor=<replay.json url>`: it fetches a finished batch
// run, never simulates, and plays it at `rumorSpeed` ticks a second (default 12) from `rumorFrom` (a tick, default 0).
// `rumorPaused` holds it still; a capture moves it with a `noopolis:rumor-seek` event whose detail is a tick, so every
// video frame shows an exact moment. The pane carries the tick it shows in `data-rumor-tick`.
import * as React from "react";
import { indexRumorReplay, parseRumorReplay, type RumorReplayIndex } from "@noopolis/model";
import { drawRumorMoment } from "../../worlds/manifest.ts";

export const RUMOR_SEEK_EVENT = "noopolis:rumor-seek";

export interface RumorOptions { url: string; speed: number; from: number; paused: boolean }

/** The overlay settings in a page address, or null when it asks for none. */
export function rumorOptions(search: string): RumorOptions | null {
  const params = new URLSearchParams(search), url = params.get("rumor");
  if (!url) return null;
  const number = (name: string, fallback: number): number => {
    const value = Number(params.get(name));
    return params.has(name) && Number.isFinite(value) ? value : fallback;
  };
  return { url, speed: number("rumorSpeed", 12), from: number("rumorFrom", 0), paused: params.has("rumorPaused") };
}

export function RumorOverlay({ options }: { options: RumorOptions }): React.JSX.Element {
  const canvas = React.useRef<HTMLCanvasElement>(null), pane = React.useRef<HTMLDivElement>(null);
  const [index, setIndex] = React.useState<RumorReplayIndex | null>(null);
  const [error, setError] = React.useState("");
  React.useEffect(() => {
    let live = true;
    fetch(options.url).then((r) => r.json()).then((json: unknown) => {
      if (live) setIndex(indexRumorReplay(parseRumorReplay(json)));
    }).catch((e: unknown) => { if (live) setError(e instanceof Error ? e.message : String(e)); });
    return () => { live = false; };
  }, [options.url]);

  React.useEffect(() => {
    const el = canvas.current, box = pane.current;
    if (!index || !el || !box) return;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    let tick = options.from, last = performance.now(), frame = 0, shown = -1;
    const draw = (): void => {
      const dpr = window.devicePixelRatio || 1, w = el.clientWidth, h = el.clientHeight;
      if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
        el.width = Math.round(w * dpr);
        el.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawRumorMoment(ctx, index, tick, w, h);
      const whole = Math.floor(tick);
      if (whole !== shown) { box.dataset["rumorTick"] = String(whole); shown = whole; }
    };
    const loop = (now: number): void => {
      if (!options.paused) tick = Math.min(index.replay.ticks - 1, tick + ((now - last) / 1000) * options.speed);
      last = now;
      draw();
      frame = requestAnimationFrame(loop);
    };
    const seek = (event: Event): void => {
      if (event instanceof CustomEvent && typeof event.detail === "number") { tick = event.detail; draw(); }
    };
    document.addEventListener(RUMOR_SEEK_EVENT, seek);
    frame = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(frame); document.removeEventListener(RUMOR_SEEK_EVENT, seek); };
  }, [index, options.from, options.paused, options.speed]);

  return <div className="rumor-overlay" ref={pane} data-rumor-ready={index ? "true" : "false"} role="img"
    aria-label="Lockdown rumor replay: Palacio Raggio as a cutaway, residents coloured by what they have heard">
    {error ? <p className="rumor-overlay-error">{error}</p> : <canvas ref={canvas} />}
  </div>;
}
