import { afterEach, expect, test, vi } from "vitest";
import { useFirstViewLoading } from "./first-view-loading.ts";

const lifecycle = vi.hoisted(() => ({ finish: vi.fn(), dispose: undefined as (() => void) | undefined }));
vi.mock("react", () => ({
  useEffect: (effect: () => (() => void) | undefined) => { lifecycle.dispose = effect(); },
}));
vi.mock("../shared/index.ts", () => ({ trackLayer: () => lifecycle.finish }));
vi.mock("../../worlds/contract/index.ts", () => ({ WORLD_FIRST_VIEW_READY_EVENT: "noopolis:world-first-view-ready" }));

afterEach(() => {
  lifecycle.dispose?.();
  lifecycle.finish.mockClear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("reveals the visible map while later tiles are still pending", async () => {
  vi.useFakeTimers();
  let notify = vi.fn();
  vi.stubGlobal("MutationObserver", class {
    constructor(check: () => void) { notify = vi.fn(check); }
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal("requestAnimationFrame", (draw: () => void) => setTimeout(draw, 16));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);

  const cover = { dataset: {}, remove: vi.fn() };
  const pane = {
    dataset: { worldLayer: "meshes", mapTilesPending: "1", mapTiles: "0" },
    querySelector: (selector: string) => selector === ".opening-world-cover" ? cover : null,
    dispatchEvent: vi.fn(),
  };
  const root = new EventTarget() as HTMLElement;
  Object.assign(root, { querySelector: () => pane });
  useFirstViewLoading({ current: root });
  await vi.advanceTimersByTimeAsync(2_000);
  expect(cover.remove).not.toHaveBeenCalled();

  pane.dataset.mapTiles = "32";
  notify();
  await vi.advanceTimersByTimeAsync(16);
  expect(cover.remove).toHaveBeenCalledTimes(1);
  expect(lifecycle.finish).toHaveBeenCalledTimes(1);
  expect(pane.dispatchEvent).toHaveBeenCalledWith(expect.objectContaining({ type: "noopolis:world-first-view-ready" }));
});
