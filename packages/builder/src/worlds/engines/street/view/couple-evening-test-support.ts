// The evening of the couple at home as a visitor sees it: their schedule, the street, the bodies of a frame and the pose
// of each of the two. Nothing here chooses an act, a seat or a place; only the clock moves.
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { frameTransition, type LiveFrame } from "../../../../simulation/live/index.ts";
import { liveBodyLooks, setRenderLook } from "../../../core/index.ts";
import { eyeCamera, floorInWorld, streetNavigation, type OpenFlat } from "../../../shared/layout/index.ts";
import { watching } from "../../../shared/three/flat-sit-test-support.ts";
import { loadStreetData, streetContext } from "../layout/street-paths-context.ts";
import { streetLive } from "./street-live.ts";
import { createStreetWalkers } from "./street-walkers.ts";
import type { StreetCut } from "./street-playback-types.ts";

/** Whoever of the two sits in one picture, as the flat draws them. */
export type Seen = ReturnType<ReturnType<typeof watching>["see"]>[number];
type Clock = Pick<LiveFrame, "tick"> & Record<string, unknown>;

const START = 420;

/** What the page asks its browser for; a test puts these in place before it opens one. */
export const BROWSER = { document: { createElement: () => ({ getContext: () => null, setAttribute() {}, remove() {} }) }, matchMedia: () => ({ matches: false }), getComputedStyle: () => ({}) };

export async function coupleEvening(canvas: HTMLCanvasElement) {
  setRenderLook("detailed");
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const city = streetContext(project)()!.city, home = city.places.get("home-mara-julian")!, { beds, fixtures } = floorInWorld(home.building, home.floor!);
  const camera = eyeCamera([-273.66, 5.36, 317.53], -1.0535089464673264, .17792536220678742, 52, 1600, 1000);
  const open = () => {
    const cut: StreetCut = { id: home.building.id, amount: 1, layers: [], inside: { index: home.floor!, beds, fixtures } }, eyes = watching(liveBodyLooks(project));
    const live = streetLive(canvas, city, project, streetNavigation(city, project).resolve, createStreetWalkers(city, project));
    return {
      /** Who of the two sits in a frame, or undefined while the room is not in. */
      async see(frame: object): Promise<readonly Seen[] | undefined> {
        await live.set(frame);
        const { items } = live.traffic(cut, camera), { flat } = cut as { flat?: OpenFlat };
        return flat?.beds.length && flat.lockdown ? eyes.see(flat, items, camera, live.motion) : undefined;
      },
      close(): void { live.dispose(); eyes.dispose(); },
    };
  };
  /** A page that goes to a frame with its room in. A room that comes after its people sat down makes them walk round
   *  the sofa at the next change; that has nothing to do with what they do on it, so the page seeks here once more. */
  const visit = async (frame: object) => {
    const page = open();
    for (let i = 0; i < 200 && !await page.see(frame); i++) await new Promise((r) => setTimeout(r, 5));
    await page.see({ ...frame, tick: 0, renderTick: 0 });
    return page;
  };
  return { visit, agents: beds!.map((b) => ({ id: b.id, place: home.id, moving: false })) };
}

/** The frames of the live session of the couple, five simulated seconds a step, `speed` times as fast as life. `daylight`: whether the frames say the light of the minute. */
export function session(agents: readonly object[], { speed = 1, daylight = true } = {}) {
  const step = (tick: number): Clock => {
    const minute = START + tick * 5 / 60;
    return { tick, renderTick: tick, localMinute: minute % 1440, simTime: tick * 5, tickSeconds: 5, playbackSecondsPerTick: 5 / speed, agents, ...(daylight && { daylight: { minute: minute % 1440, light: 0, phase: "night" } }) };
  };
  /** The frame the page draws at a minute of the household, between two steps as its own sampler gives it. */
  const at = (minute: number): object => {
    const t = (minute - START) * 12, tick = Math.floor(t + 1e-7), part = Math.max(0, t - tick), now = step(tick);
    return part < 1e-6 ? now : frameTransition(now as never, step(tick + 1) as never, true)!(part);
  };
  return { at, step };
}
