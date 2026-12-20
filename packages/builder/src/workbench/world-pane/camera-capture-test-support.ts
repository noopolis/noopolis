// When a camera screenshot may be taken: the intended place is open and finished in the main world and in every feed
// tile, both panes stand in the intended pose (eye level at the desk, or overhead) and neither has moved for a run of
// frames. Test support only: the checks read the panes' own data attributes.
import type { Page } from "playwright-core";

export interface CaptureWant { place: string; eye: boolean }
export interface CaptureRead { ok: boolean; why: string; key: string }

const OPEN_DEPTH = 0.72, STILL_FRAMES = 8, ANGLE_TOLERANCE = 3;

/** One reading of both panes against what the shot should show. `why` names the first thing that is not yet true. */
export function readCapture(page: Page, want: CaptureWant): Promise<CaptureRead> {
  return page.evaluate(({ place, eye, depth, tolerance }): { ok: boolean; why: string; key: string } => {
    const panes = [...document.querySelectorAll<HTMLElement>(".orbit-pane")];
    const main = panes.find((el) => !el.closest(".v33-cam-render"));
    const tiles = panes.filter((el) => !!el.closest(".v33-cam-render"));
    const key = [main, ...tiles].map((el) => `${el?.dataset["camera"] ?? ""}|${el?.dataset["lens"] ?? ""}|${el?.hasAttribute("data-camera-low") ? "low" : "sky"}`).join(" / ");
    const fail = (why: string) => ({ ok: false, why, key });
    if (!main) return fail("no main world");
    if (main.dataset["worldLayer"] !== "meshes") return fail("the main world is still drawing");
    if (main.dataset["cutaway"] !== place) return fail(`the main world has ${main.dataset["cutaway"] || "no place"} open, not ${place}`);
    if (!(Number(main.dataset["cutDepth"]) > depth)) return fail("the main cutaway is still opening");
    if (main.hasAttribute("data-camera-low") !== eye) return fail(`the main world is ${eye ? "not yet at eye level" : "still at eye level"}`);
    if (!tiles.length) return fail("no feed tile");
    const angle = (a: number[], b: number[]): number => Math.abs(Math.atan2((a[0] ?? 0) * (b[1] ?? 0) - (a[1] ?? 0) * (b[0] ?? 0), (a[0] ?? 0) * (b[0] ?? 0) + (a[1] ?? 0) * (b[1] ?? 0))) * 180 / Math.PI;
    const lens = (el: HTMLElement): number[] => (el.dataset["lens"] ?? "").split(" ").map(Number);
    for (const tile of tiles) {
      if (tile.dataset["cutaway"] !== place) return fail("a tile has another place open");
      if (!(Number(tile.dataset["cutDepth"]) > depth)) return fail("a tile cutaway is still opening");
      if (tile.hasAttribute("data-camera-low") !== eye) return fail(`a tile is ${eye ? "not yet at eye level" : "still at eye level"}`);
      if (eye && angle(lens(main), lens(tile)) > tolerance) return fail("the main world and the tile look different ways");
    }
    return { ok: true, why: "", key };
  }, { ...want, depth: OPEN_DEPTH, tolerance: ANGLE_TOLERANCE });
}

/** Waits for a reading that holds, unchanged, for a run of drawn frames; throws the last reason on timeout. */
export async function waitForCapture(page: Page, want: CaptureWant, timeoutMs = 90_000): Promise<CaptureRead> {
  const end = Date.now() + timeoutMs;
  let last: CaptureRead = { ok: false, why: "never read", key: "" }, still = 0, previous = "";
  while (Date.now() < end) {
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
    last = await readCapture(page, want);
    still = last.ok && last.key === previous ? still + 1 : 0;
    previous = last.ok ? last.key : "";
    if (still >= STILL_FRAMES) return last;
  }
  throw new Error(`The camera view was not ready for its shot: ${last.why}`);
}
