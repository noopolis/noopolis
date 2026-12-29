import { simulationSource, type SimWorld, type Society } from "@noopolis/model";
import { parse } from "yaml";
import type { NormalizedLiveFrame } from "../../../core/index.ts";
import { linenAt, linenFrame, linenPlan, MODEL_PER_METRE, type HouseRoutineSpot, type LinenPlan, type PlacedBed,
  type SceneCamera, type Sleeper, type streetLocator } from "../../../shared/layout/index.ts";
import { flatDetail } from "../../../shared/three/index.ts";
import type { StreetCut } from "./street-playback-types.ts";

type Schedule = Pick<ReturnType<typeof streetLocator>, "houseSpot" | "housePhase" | "bed">;

// The first awake minute from the actual household schedule, including people who go out to work.
function wake(schedule: Schedule, home: string, id: string): number {
  let lo = 0, hi = 720;
  while (hi > lo) {
    const mid = (lo + hi) >> 1;
    if (schedule.housePhase(home, mid, id) === "sleep") lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function streetLinen(project: Society, schedule: Schedule) {
  const modern = ["buenos-aires-almagro", "berlin", "amsterdam", "paris", "tokyo", "new-york"].includes(project.worldLayout ?? "");
  const homes = new Map<string, string>();
  let near = false;
  let previous: readonly PlacedBed[] | undefined, previousDay = -1, seed: string | undefined;
  let plans: LinenPlan[] = [];
  const hands = new Map<string, LinenPlan>();
  function planFloor(beds: readonly PlacedBed[], day: number): void {
    seed ??= project.worldFiles?.Simfile ? (parse(simulationSource(project)) as SimWorld).clock.seed : project.id;
    const groups = new Map<string, Sleeper[]>();
    homes.clear();
    for (const bed of beds) {
      const person = project.people.find(p => p.id === bed.id);
      const home = person?.teamIds.find(id => project.teams.some(t => t.id === id && t.groupType === "Household"));
      if (!person || !home) continue;
      homes.set(person.id, home);
      const group = groups.get(bed.cover.id) ?? [];
      group.push({ bed, person, wake: wake(schedule, home, person.id) });
      groups.set(bed.cover.id, group);
    }
    plans = Array.from(groups.values(), group => linenPlan(group, seed!, day, minute =>
      group.some(({ bed }) => {
        const phase = schedule.housePhase(homes.get(bed.id)!, minute, bed.id);
        return phase === "sleep" || phase === "nap";
      })));
    previous = beds;
    previousDay = day;
  }

  function open(cut: StreetCut | undefined, camera: SceneCamera, frame: NormalizedLiveFrame | null | undefined): void {
    hands.clear();
    const beds = cut?.inside?.beds, minute = frame?.daylight?.minute ?? frame?.localMinute;
    if (!modern || !cut || !beds?.length || minute === undefined || !frame || (cut.amount ?? 1) < .99) {
      if (cut) delete cut.flat;
      near = false; homes.clear();
      previous = undefined; plans = [];
      return;
    }
    const elapsed = frame.renderTick * (frame.tickSeconds ?? 60) / 60;
    const day = Math.round(((project.liveSession?.startMinute ?? 0) + elapsed - minute) / 1440);
    if (previous !== beds || day !== previousDay) planFloor(beds, day);
    if (!plans.length) { delete cut.flat; return; }
    const eye = camera.perspective?.eye;
    const fixtures = cut.inside?.fixtures ?? [], lockdown = project.id === "society-scene-covid-couple";
    // The eye can be beside the sofa or worktop even when the bed is across the flat.
    const distance = (at: readonly number[]) => eye
      ? Math.hypot(at[0]! - eye[0]!, at[1]! - eye[1]!, at[2]! - eye[2]!) : camera.h / camera.scale;
    near = plans.some(({ keeper: b }) => flatDetail(distance(b.at) / (b.scale * MODEL_PER_METRE), near))
      || !!(lockdown && eye && fixtures.some(f => flatDetail(distance(f.at) / (plans[0]!.keeper.scale * MODEL_PER_METRE), near)));
    cut.flat = { beds: plans.map(plan => linenAt(plan, minute)), fixtures, near, lockdown };
    if (lockdown && near) {
      const night = new Set<string>();
      for (const [id, home] of homes) if (minute < wake(schedule, home, id) + 6) night.add(id);
      cut.flat.pyjamas = night;
    }
    if (near) for (const plan of plans) if (plan.habit !== "leave") hands.set(plan.keeper.id, plan);
  }

  const chore = (id: string, minute?: number): LinenPlan | undefined => {
    const plan = hands.get(id);
    if (!plan || minute === undefined) return;
    const { stage } = linenAt(plan, minute);
    return stage === "making" || stage === "stripping" || stage === "fresh" ? plan : undefined;
  };
  return {
    open,
    housePhase(home: string, minute: number | undefined, id: string) {
      return chore(id, minute) ? "linen" as const : schedule.housePhase(home, minute, id);
    },
    houseSpot(home: string, id: string, minute: number | undefined): HouseRoutineSpot | undefined {
      const plan = chore(id, minute), bed = plan && schedule.bed(home, id);
      if (!bed) return schedule.houseSpot(home, id, minute);
      const { unit, width, point } = linenFrame(bed), edge = bed.cover.edge, floor = -bed.cover.height / unit;
      const at = edge ? point(edge * (width / 2 + .256), floor, .72) : point(bed.cover.offset / unit, floor, 2.08);
      return { at, floorY: at[1], heading: bed.heading - edge * Math.PI / 2, scale: bed.scale,
        posture: "standing", room: "bedroom", inside: bed.inside, rest: { kind: "stand", act: "linen", top: bed.cover.height } };
    },
  };
}
