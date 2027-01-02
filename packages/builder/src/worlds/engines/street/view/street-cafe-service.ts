// A counter cafe's service drawn in the street view: in a cafe whose maker is a stationary body and whose runner
// walks, the maker's arms work through each drink at the counter and the runner takes orders, rings them up, carries
// cups out and clears them (shared/layout/cafe-service.ts). The plan runs on world seconds from when each guest was
// first seen at the cafe, so it starts over on a seek. Looks only: the session's sales are the mind run's.
import { isStationary, postOf, type Society } from "@noopolis/model";
import {
  MODEL_PER_METRE, cafeService, isMindControlled, serviceAt, taskTune, type Anchor, type CafeService, type Placed, type Point3, type ServiceGuest,
} from "../../../shared/layout/index.ts";
import type { StreetPose } from "../three/street-movement.ts";
import { WALK_MPS } from "../layout/street-walk-pace.ts";

interface Seen { id: string; place?: string | undefined; moving?: boolean | undefined; offstage?: boolean | undefined }
interface Visit { since: number; until?: number | undefined; seat: Placed }
interface Cafe { place: string; maker: string; runner: string; visits: Map<string, Visit>; service?: CafeService | undefined }

const placed = (anchor: Anchor | undefined): Placed | undefined => anchor && !anchor.offstage ? anchor : undefined;
const SALE_SHOWS_AFTER = 3600;

/** The cafes of a design that keep a stationary maker at the counter and a runner who walks the room. */
export function counterCafes(project: Society): { place: string; maker: string; runner: string }[] {
  const cafes: { place: string; maker: string; runner: string }[] = [];
  for (const maker of project.people) {
    const post = isStationary(maker) ? postOf(project, maker) : undefined;
    if (post?.buildingUse !== "cafe") continue;
    const runner = project.people.find((p) => !isStationary(p) && postOf(project, p)?.id === post.id);
    if (runner) cafes.push({ place: post.id, maker: maker.id, runner: runner.id });
  }
  return cafes;
}

export interface CafeServices {
  /** Poses the cafes' staff for this frame in `poses` (by id) and gives back the cups, tills and sales to draw. */
  frame(agents: readonly Seen[], poses: StreetPose[], seconds: number, locate: (key: string | undefined, id: string) => Anchor): StreetPose[];
}

export function createCafeServices(project: Society): CafeServices {
  const cafes: Cafe[] = counterCafes(project).map((cafe) => ({ ...cafe, visits: new Map() }));
  let last: number | undefined;
  return {
    frame(agents, poses, seconds, locate) {
      if (!cafes.length) return [];
      const fresh = last === undefined || seconds < last || seconds - last > 30;
      last = seconds;
      const props: StreetPose[] = [];
      for (const cafe of cafes) {
        // This service is a scripted exchange. It cannot choose a shift or an order for a mind.
        if (isMindControlled(cafe.maker) || isMindControlled(cafe.runner)) {
          cafe.visits.clear();
          continue;
        }
        if (fresh) cafe.visits.clear();
        const here = new Set(agents.filter((a) => a.place === cafe.place && !a.moving && !a.offstage && !isMindControlled(a.id)).map((a) => a.id));
        for (const id of here) {
          const visit = cafe.visits.get(id);
          if (id === cafe.maker || id === cafe.runner || (visit && visit.until === undefined)) continue;
          const seat = placed(locate(cafe.place, id));
          // A guest already seated when the view starts orders at once.
          if (seat) cafe.visits.set(id, { since: fresh ? seconds - 40 : seconds, seat });
        }
        for (const [id, visit] of cafe.visits) {
          if (isMindControlled(id)) { cafe.visits.delete(id); continue; }
          if (!here.has(id) && visit.until === undefined) visit.until = seconds;
          if (visit.until !== undefined && seconds - visit.until > SALE_SHOWS_AFTER) cafe.visits.delete(id);
        }
        const makerAt = here.has(cafe.maker) ? placed(locate(cafe.place, cafe.maker)) : undefined;
        const runnerAt = placed(locate(cafe.place, cafe.runner));
        if (!makerAt || !runnerAt) continue;
        const room = placed(locate(cafe.place, cafe.place + "/guest"));
        if (room) cafe.service ??= cafeService(makerAt, runnerAt, room.at, (id) => cafe.visits.get(id)?.seat, WALK_MPS);
        const service = cafe.service;
        if (!service) continue;
        // Without its runner the cafe serves nobody, and the maker waits with its arms at rest.
        const guests: ServiceGuest[] = here.has(cafe.runner) ? [...cafe.visits].map(([id, v]) => ({ id, since: v.since, until: v.until })) : [];
        const now = serviceAt(service, guests, seconds), m = runnerAt.interiorScale ?? 1, inside = makerAt.inside;
        const at = (id: string): number => poses.findIndex((p) => p.id === id);
        const maker = at(cafe.maker);
        if (maker >= 0) poses[maker] = { ...poses[maker]!, at: [...service.maker], heading: service.front, seated: false, posture: "standing",
          moving: false, stride: 1, step: now.phase, task: taskTune(now.task), inside,
          barista: { ...now.brew, origin: service.maker, front: service.front } };
        const runner = at(cafe.runner), walk = now.runner;
        // The runner carries each cup out and back on a tray in the right hand, at the waist (look-person-tray.ts).
        if (runner >= 0 && !walk && here.has(cafe.runner)) poses[runner] = { ...poses[runner]!,
          at: [...service.route("post", "post").at(0).at], heading: service.front, seated: false, posture: "standing", inside };
        if (runner >= 0 && walk) poses[runner] = { ...poses[runner]!, at: [...walk.at], heading: walk.heading, seated: false,
          posture: "standing", moving: walk.moving, stride: walk.moving ? walk.walked : 0, step: undefined, inside, tray: walk.carrying };
        const prop = (key: string, model: string, point: Point3, heading = service.front): void => {
          props.push({ id: cafe.place + "/" + key, mode: "cart", vehicleModel: model, parked: true, at: [...point], heading, scale: m * MODEL_PER_METRE, inside });
        };
        prop("till", "till", service.till);
        if (now.sale !== undefined) prop("sale", "sale", service.till);
        for (const cup of now.cups) {
          const model = cup.full ? "cup" : "cup-empty";
          if (cup.where === "pass") prop("cup/" + cup.guest, model, service.passCup);
          else if (cup.where === "table") { const point = service.tableCup(cup.guest); if (point) prop("cup/" + cup.guest, model, point); }
        }
      }
      return props;
    },
  };
}
