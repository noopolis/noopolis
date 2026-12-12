// Small overview minimap for real-map cities: baked once per city from the decoded CityMap onto a small canvas
// in short idle slices after the world loads, then only the camera view rectangle and followed agent dot redraw.
import { drawIcons, minimapTones } from "@noopolis/ui";
import { frameWork, onPreferencesChange, readPreferences, updatePreferences } from "../../../core/index.ts";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import { iconNode } from "../../../shared/view/index.ts";
import { cityMapFor, mapAreaCropKey } from "../layout/city-map-crop.ts";
import { cityMapLoaded } from "../layout/city-map-data.ts";
import { cameraViewQuad, minimapProjection } from "../layout/street-minimap-geometry.ts";
import type { DrawnStreetScene } from "../three/street-drawing.ts";
import { bakeMinimapSteps, MINIMAP_H, MINIMAP_SCALE, MINIMAP_W, paintMinimapOverlay } from "./street-minimap-paint.ts";

export interface StreetMinimapOptions {
  signal: AbortSignal;
  onNavigate(x: number, z: number, immediate: boolean): void;
}

export interface StreetMinimap {
  update(camera: SceneCamera, followed?: readonly number[] | null): void;
  dispose(): void;
}

const baseCache = new Map<string, HTMLCanvasElement>();

const activeTheme = (): "dark" | "light" =>
  globalThis.document?.documentElement.dataset["theme"] === "light" ? "light" : "dark";

const cityLabel = (id: string): string => (id ? id.charAt(0).toUpperCase() + id.slice(1) : "City");

export function mountStreetMinimap(
  pane: HTMLElement,
  city: DrawnStreetScene,
  { signal, onNavigate }: StreetMinimapOptions,
): StreetMinimap | null {
  const cityId = city.mapCity;
  if (!cityId || !cityMapLoaded(cityId)) return null;
  const map = cityMapFor(cityId, city.mapArea);
  const cropKey = mapAreaCropKey(city.mapArea);
  const proj = minimapProjection(map.bounds, MINIMAP_W, MINIMAP_H, 8);
  if (!proj) return null;

  const districtKey = [...(city.districtFootprints?.keys() ?? [])].sort().join(",");
  const root = document.createElement("section");
  root.className = "city-minimap";
  root.setAttribute("aria-label", "City minimap");
  root.dataset["minimapCity"] = cityId;
  root.hidden = true;

  const hideBtn = document.createElement("button");
  hideBtn.type = "button";
  hideBtn.className = "city-minimap-hide";
  hideBtn.setAttribute("aria-label", "Hide minimap");
  hideBtn.title = "Hide minimap";
  hideBtn.append(iconNode("x"));

  const stage = document.createElement("div");
  stage.className = "city-minimap-stage";
  stage.tabIndex = 0;
  stage.setAttribute("role", "region");
  stage.setAttribute("aria-label", cityLabel(cityId) + " overview map. Click or drag to move camera.");

  const baseCanvas = document.createElement("canvas");
  baseCanvas.className = "city-minimap-base";
  baseCanvas.width = MINIMAP_W * MINIMAP_SCALE;
  baseCanvas.height = MINIMAP_H * MINIMAP_SCALE;
  baseCanvas.setAttribute("aria-hidden", "true");

  const overlayCanvas = document.createElement("canvas");
  overlayCanvas.className = "city-minimap-overlay";
  overlayCanvas.width = MINIMAP_W * MINIMAP_SCALE;
  overlayCanvas.height = MINIMAP_H * MINIMAP_SCALE;
  overlayCanvas.setAttribute("aria-hidden", "true");

  stage.append(baseCanvas, overlayCanvas);
  // The map dock (workbench/world-pane) lays the camera controls and the map credit over the minimap.
  root.append(stage, hideBtn);
  (pane.querySelector(".map-dock-map") ?? pane).prepend(root);
  drawIcons(root);

  let visible = readPreferences().showMinimap;
  let bakedTheme: "dark" | "light" | null = null;
  let baking = false;
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let idleHandle: number | undefined;
  let lastCamera: SceneCamera | undefined;
  let lastFollowed: readonly number[] | null | undefined;
  let pointerId: number | null = null;
  let downAt: [number, number] | null = null;
  let dragging = false;

  const clearScheduled = (): void => {
    if (timer !== undefined) { clearTimeout(timer); timer = undefined; }
    if (idleHandle !== undefined && typeof cancelIdleCallback === "function") {
      cancelIdleCallback(idleHandle);
      idleHandle = undefined;
    }
    baking = false;
  };

  function drawOverlay(): void {
    if (!visible || !bakedTheme || !lastCamera) return;
    root.dataset["minimapFollowing"] = lastFollowed && lastFollowed.length >= 3 ? "true" : "false";
    paintMinimapOverlay(overlayCanvas, proj!, minimapTones[bakedTheme], lastCamera, lastFollowed);
  }

  function finishBake(source: HTMLCanvasElement, theme: "dark" | "light"): void {
    const ctx = baseCanvas.getContext("2d");
    if (ctx) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, baseCanvas.width, baseCanvas.height);
      ctx.drawImage(source, 0, 0);
    }
    bakedTheme = theme;
    baking = false;
    root.dataset["minimapReady"] = "true";
    drawOverlay();
  }

  function startBake(): void {
    if (disposed || !visible || baking) return;
    const theme = activeTheme();
    if (bakedTheme === theme) { drawOverlay(); return; }
    const cacheKey = `${cityId}:${cropKey}:${theme}:${districtKey}`;
    const cached = baseCache.get(cacheKey);
    if (cached) { finishBake(cached, theme); return; }

    baking = true;
    const offscreen = document.createElement("canvas");
    offscreen.width = MINIMAP_W * MINIMAP_SCALE;
    offscreen.height = MINIMAP_H * MINIMAP_SCALE;
    const steps = bakeMinimapSteps(offscreen, map, city, proj!, minimapTones[theme]);

    const runSlice = (): void => {
      timer = undefined;
      if (disposed || !visible) { baking = false; return; }
      const next = frameWork("prepare", ms => {
        if (!ms) return;
        const until = performance.now() + ms;
        let step = steps.next();
        while (!step.done && performance.now() < until) step = steps.next();
        return step;
      });
      if (next?.done) {
        baseCache.set(cacheKey, offscreen);
        finishBake(offscreen, theme);
      } else {
        timer = setTimeout(runSlice, 0);
      }
    };

    const scheduleIdle = (): void => {
      timer = undefined;
      if (disposed || !visible) { baking = false; return; }
      if (typeof requestIdleCallback === "function") {
        idleHandle = requestIdleCallback(() => { idleHandle = undefined; runSlice(); }, { timeout: 250 });
      } else {
        timer = setTimeout(runSlice, 0);
      }
    };
    // Defer until after the world's first paint so load budgets stay untouched.
    timer = setTimeout(scheduleIdle, 80);
  }

  function syncVisibility(nextVisible: boolean): void {
    visible = nextVisible;
    root.dataset["minimapVisible"] = visible ? "true" : "false";
    // The minimap takes its place in the dock at once and fills in when baked, so the controls below never move.
    root.hidden = !visible;
    if (!visible) { clearScheduled(); return; }
    startBake();
  }

  const localPos = (event: PointerEvent): [number, number] => {
    const rect = stage.getBoundingClientRect();
    const rx = rect.width > 0 ? ((event.clientX - rect.left) / rect.width) * MINIMAP_W : 0;
    const ry = rect.height > 0 ? ((event.clientY - rect.top) / rect.height) * MINIMAP_H : 0;
    return [rx, ry];
  };

  const navigateAt = (mx: number, my: number, immediate: boolean): void => {
    const [wx, wz] = proj!.clampWorld(...proj!.world(mx, my));
    onNavigate(wx, wz, immediate);
  };

  stage.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    pointerId = event.pointerId;
    downAt = localPos(event);
    dragging = false;
    stage.setPointerCapture(event.pointerId);
  }, { signal });

  stage.addEventListener("pointermove", (event) => {
    if (pointerId !== event.pointerId || !downAt) return;
    const pos = localPos(event);
    if (!dragging && Math.hypot(pos[0] - downAt[0], pos[1] - downAt[1]) > 3) {
      dragging = true;
      stage.classList.add("is-dragging");
    }
    if (dragging) navigateAt(pos[0], pos[1], true);
  }, { signal });

  const endPointer = (event: PointerEvent, commitClick: boolean): void => {
    if (pointerId !== event.pointerId) return;
    const wasDragging = dragging;
    const pos = localPos(event);
    pointerId = null;
    downAt = null;
    dragging = false;
    stage.classList.remove("is-dragging");
    if (stage.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
    if (commitClick && !wasDragging) navigateAt(pos[0], pos[1], false);
  };
  stage.addEventListener("pointerup", (e) => endPointer(e, true), { signal });
  stage.addEventListener("pointercancel", (e) => endPointer(e, false), { signal });
  stage.addEventListener("click", (e) => e.stopPropagation(), { signal });

  stage.addEventListener("keydown", (event) => {
    if (!lastCamera) return;
    const [l, r, n, f] = map.bounds;
    const stepX = (r - l) * 0.14, stepZ = (f - n) * 0.14;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-stepX, 0], ArrowRight: [stepX, 0], ArrowUp: [0, -stepZ], ArrowDown: [0, stepZ],
    };
    const move = delta[event.key];
    if (!move) return;
    event.preventDefault();
    event.stopPropagation();
    const quad = cameraViewQuad(lastCamera);
    const cx = quad.reduce((s, [x]) => s + x, 0) / 4;
    const cz = quad.reduce((s, [, z]) => s + z, 0) / 4;
    const [wx, wz] = proj!.clampWorld(cx + move[0], cz + move[1]);
    onNavigate(wx, wz, false);
  }, { signal });

  hideBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    updatePreferences({ showMinimap: false });
  }, { signal });

  onPreferencesChange((prefs) => syncVisibility(prefs.showMinimap), signal);
  const themeObserver = typeof MutationObserver === "function" ? new MutationObserver(() => {
    if (visible && bakedTheme && bakedTheme !== activeTheme()) {
      bakedTheme = null;
      startBake();
    }
  }) : null;
  themeObserver?.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    clearScheduled();
    themeObserver?.disconnect();
    root.remove();
  };
  signal.addEventListener("abort", dispose, { once: true });

  syncVisibility(visible);

  return {
    update(camera, followed) {
      lastCamera = camera;
      lastFollowed = followed;
      drawOverlay();
    },
    dispose,
  };
}
