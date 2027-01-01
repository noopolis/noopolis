import { expect, it, vi } from "vitest";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import type { DrawnTraffic } from "./street-live.ts";
import { dragTraffic } from "./street-drag-traffic.ts";

it("reprojects only during a touch gesture and refreshes the map on release", () => {
  const panel = new EventTarget() as HTMLElement, abort = new AbortController();
  const traffic = vi.fn(() => ({} as DrawnTraffic)), paint = vi.fn();
  const move = (pointerType: string) => panel.dispatchEvent(Object.assign(new Event("pointermove"), { pointerType }));
  const time = vi.spyOn(performance, "now").mockReturnValue(50);
  vi.stubGlobal("navigator", { maxTouchPoints: 5 });
  vi.stubGlobal("innerWidth", 390);
  try {
    const sample = dragTraffic({ traffic }, panel, abort.signal, paint);
    const draw = (scale = 2, selected = "city") => sample(undefined, { scale } as SceneCamera, selected, true);
    move("mouse");
    expect(draw()).not.toBe(draw());
    move("touch");
    const first = draw();
    expect(draw()).toBe(first);
    expect(paint).toHaveBeenCalledOnce();
    time.mockReturnValue(120);
    move("touch");
    time.mockReturnValue(151);
    const fresh = draw();
    expect(fresh).not.toBe(first);
    expect(draw(3)).not.toBe(fresh);
    const selected = draw(3, "a");
    expect(draw(3, "a")).toBe(selected);
    panel.dispatchEvent(new Event("pointerup"));
    expect(paint).toHaveBeenCalledTimes(3);
    expect(draw(3, "a")).not.toBe(selected);
    move("touch");
    vi.stubGlobal("innerWidth", 1280);
    expect(draw()).not.toBe(draw());
    abort.abort();
    vi.stubGlobal("innerWidth", 390);
    time.mockReturnValue(300);
    move("touch");
    expect(draw()).not.toBe(draw());
  } finally { time.mockRestore(); vi.unstubAllGlobals(); }
});
