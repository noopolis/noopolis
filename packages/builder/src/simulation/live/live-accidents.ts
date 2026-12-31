// Only the session decides which drivers hit, when the road closes and what other residents learn.
import { streetAccidents, type RoadAccident } from "../../worlds/contract/index.ts";
import { mergeRoadChanges, type RoadChange } from "@noopolis/model";
import type { ThroughFlow, SessionInput, SessionTrafficMeta, SimEvent, SimSample } from "./live-types.ts";

export function liveAccidents(input: SessionInput, meta: SessionTrafficMeta | undefined, schedule: (changes: RoadChange[]) => void) {
  const { settings, seed = "noopolis", minutesPerTick = 1 / 60 } = input, config = settings.accidents;
  if (!config || !meta) return;
  const plan = streetAccidents(meta, config, seed, settings.startMinute, minutesPerTick * 60);
  if (!plan) return;
  const sections = new Set(input.roadSections);
  let last: ThroughFlow | undefined;
  let from = -1, active: RoadAccident[] = [];
  let edits = mergeRoadChanges(input.roadChanges);
  // A road can have both a user closure and a police cordon. Restore only what the latter changed.
  const restore = ({ section, clear }: RoadAccident): RoadChange[] => clear < settings.ticks
    ? [{ tick: clear, section, closed: edits.findLast(e => e.section === section && e.tick <= clear)?.closed ?? false }] : [];
  function roads(changes: RoadChange[]) {
    edits = mergeRoadChanges(edits, changes);
    const result = changes.map(change => active.some(a => change.section === a.section && change.tick >= Math.ceil(a.contact) && change.tick < a.clear)
      ? { ...change, closed: true } : change);
    return mergeRoadChanges(result, active.flatMap(a => changes.some(c => c.section === a.section && c.tick <= a.clear) ? restore(a) : []));
  }
  const observe = (sample: SimSample, events: SimEvent[]) => {
    const flow = sample.flows?.through;
    if (!flow) return;
    if (flow.from !== from) {
      from = flow.from;
      active = active.filter(a => a.clear >= from);
      for (const accident of plan(flow, sample.flows!.byProfile)) {
        const { section, contact, clear } = accident, tick = Math.ceil(contact);
        if (!sections.has(section) || tick <= sample.tick || sample.closedSections?.includes(section)
          || active.some(a => a.section === section && a.clear >= tick)) continue;
        if (tick < settings.ticks) {
          const covered = edits.filter(e => e.section === section && e.tick > tick && e.tick < clear);
          schedule([{ tick, section, closed: true }, ...covered.map(e => ({ ...e, closed: true })), ...restore(accident)]);
        }
        active.push(accident);
      }
    }
    const accidents = active.filter(a => a.clear >= sample.tick && a.tick - sample.tick <= Math.max(3, 60 / (60 * minutesPerTick)));
    if (!last || last.from !== from || accidents.length !== last.road!.accidents.length || accidents.some((a, i) => last!.road!.accidents[i] !== a))
      last = { ...flow, road: { seed, start: 0, city: config.city, accidents } };
    sample.flows!.through = last;
    for (const a of accidents) if (Math.ceil(a.contact) === sample.tick) {
      const content = "Traffic accident on " + a.street;
      const minute = (settings.startMinute + a.contact * minutesPerTick) % 1440;
      events.push({ kind: "road.accident", event_id: "accident/" + a.seed, payload: { tick: sample.tick, content, value: { at: a.impact, minute } } });
    }
  };
  return Object.assign(observe, { roads });
}
