import { loadPompeiiMaterials, loadRomeMaterials } from "./city-materials-browser.ts";
import { loadPompeiiVisitFixtures } from "./pompeii-visit-fixtures-browser.ts";
import type { MapLandmark } from "./city-landmark-types.ts";

type Builders = Readonly<Record<string, MapLandmark>>;
type Load = () => Promise<Builders>;

const amsterdamNdsm: Load = () => import("./amsterdam-ndsm-landmarks.ts").then((city) => city.amsterdamNdsmLandmarks);
const berlinZehlendorf: Load = () => import("./berlin-zehlendorf-landmarks.ts").then((city) => city.berlinZehlendorfLandmarks);
const buenosAires: Load = () => import("./buenos-aires-landmark-builders.ts").then((city) => city.buenosAiresLandmarks);

const loaders: Readonly<Record<string, Load>> = {
  amsterdam: () => import("./amsterdam-landmark-builders.ts").then((city) => city.amsterdamLandmarks),
  "amsterdam-ndsm": amsterdamNdsm,
  athens: () => import("./athens-landmark-builders.ts").then((city) => city.athensLandmarks),
  berlin: () => import("./berlin-landmark-builders.ts").then((city) => city.berlinLandmarks),
  "berlin-zehlendorf": berlinZehlendorf,
  "buenos-aires": buenosAires,
  "buenos-aires-almagro": buenosAires,
  doral: () => import("./doral-landmark-builders.ts").then((city) => city.doralLandmarks),
  evian: () => import("./evian-landmark-builders.ts").then((city) => city.evianLandmarks),
  florence: () => import("./florence-landmark-builders.ts").then((city) => city.florenceLandmarks),
  "new-york": () => import("./new-york-landmark-builders.ts").then((city) => city.newYorkLandmarks),
  paris: () => import("./paris-landmark-builders.ts").then((city) => city.parisLandmarks),
  async pompeii() {
    const [city] = await Promise.all([import("./pompeii-landmark-builders.ts"), loadPompeiiVisitFixtures(), loadPompeiiMaterials()]);
    return city.pompeiiLandmarks;
  },
  async rome() {
    const [city] = await Promise.all([import("./rome-landmark-builders.ts"), loadRomeMaterials()]);
    return city.romeLandmarks;
  },
  tokyo: () => import("./tokyo-landmark-builders.ts").then((city) => city.tokyoLandmarks),
};

const known: Record<string, MapLandmark> = {};
const pending = new Map<Load, Promise<void>>();
export const landmarkBuilders: Builders = known;

/** A city map loads only its builders and any landmarks explicitly borrowed from another map. */
export async function loadLandmarkBuilders(owners: readonly string[]): Promise<void> {
  const sources = new Set(owners.map((owner) => loaders[owner]).filter((load): load is Load => !!load));
  await Promise.all([...sources].map((load) => {
    let request = pending.get(load);
    if (!request) {
      request = load().then((builders) => { Object.assign(known, builders); })
        .catch((error: unknown) => { pending.delete(load); throw error; });
      pending.set(load, request);
    }
    return request;
  }));
}
