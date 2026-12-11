// One chapter of a city tour: what the camera follows and what the caption says, frame by frame, until the moment is
// over. A journey follows a vehicle to the stop where its riders get off, then whichever of them the frames show
// boarding another vehicle, and hands over once they get off again. Wall-clock time bounds each chapter.
import { normalizeLiveFrame } from "../../../core/index.ts";
import { agentCaption, capital, crowd, frameVehicles, namedAt, stopCaption, vehicleSubject, type Moment, type MomentKind, type MomentSubject, type MomentWorld } from "./city-moments.ts";

/** What a chapter shows now: `subject` null holds the camera where it is. */
export interface ChapterView { caption: string; subject: MomentSubject | null; done: boolean }
export interface Chapter { readonly kind: MomentKind; readonly key: string; step(frame: unknown, now: number): ChapterView }

const MIN_MS = 10000;
const MAX_MS: Readonly<Record<MomentKind, number>> = { board: 18000, chat: 15000, ride: 20000, commute: 18000, journey: 50000 };
// How long a finished moment stays on screen, and how long a journey waits for a rider to turn up on another vehicle.
const LINGER_MS = 3500, CHANGE_MS = 18000, UNDERGROUND_MS = 12000, HELD_MS = 8000;
// A rider seen aboard a vehicle further than this from where they got off is someone else under a reused crowd id:
// a change of line at one stop stays within it (Amsterdam Centraal's platforms to its tram stops are about 70 apart).
const CHANGE_NEAR = 100;
// A caption that tracks the ride changes at most this often, so it can be read.
const READ_MS = 4000;
const firstName = (name: string): string => name.split(/\s+/)[0] || name;

export function storyChapter(moment: Moment, world: MomentWorld, start: number, prefix = ""): Chapter {
  const { kind, key } = moment;
  let caption = prefix + moment.caption, subject: MomentSubject | null = moment.subject, endAt = Infinity, early = false;
  // A vehicle leaving the drawn city ends its moment at once (`early`): past the edge there is only empty track.
  const over = (now: number): boolean => now >= start + MAX_MS[kind] || (now >= endAt && (early || now >= start + MIN_MS));
  const finish = (now: number, linger = LINGER_MS): void => { endAt = Math.min(endAt, now + linger); };
  const view = (now: number): ChapterView => ({ caption, subject, done: over(now) });

  if (kind === "board") {
    // The vehicle comes in to the stop the moment names, stands while riders swap (counted from who leaves and joins
    // it), then pulls away. Stops on the way there pass without a word.
    const target = key.slice(("board/" + moment.subject.id + "/").length);
    let at: string | undefined, last: ReadonlySet<string> | undefined, off = 0, on = 0, told = false, byName = false;
    return { kind, key, step(frame, now) {
      const v = frameVehicles(frame, world).find(item => item.id === moment.subject.id);
      // Gone, or out of sight (a train the view stops drawing at its platform): nothing left to watch.
      if (!v || v.hidden) { early = true; finish(now, 0); return view(now); }
      if (endAt !== Infinity) return view(now); // it left the stop: nothing after that belongs to this moment
      const line = vehicleSubject(world, v).name, there = v.stop === target;
      // Riders swap while it stands there; a frame may only show the swap as it leaves, so that frame counts too.
      if (there || at) {
        at ??= world.stop(v.service, target) ?? "the stop";
        if (last) for (const id of last) if (!v.riders.includes(id)) off++;
        if (last) for (const id of v.riders) if (!last.has(id)) on++;
        const named = there ? namedAt(v, target, normalizeLiveFrame(frame)?.agents ?? [], world) : { on: [], off: [] };
        // Someone the frame names, once seen, keeps the caption.
        if (named.on.length + named.off.length || (!byName && off + on)) { caption = stopCaption(line, at, named, off, on); told = true; }
        byName ||= named.on.length + named.off.length > 0;
      }
      if (at && !there) {
        // Once it leaves, the camera rides along a moment longer; with no swap to tell, the caption says it left. A
        // train bound off the map is seen off for a moment only, before it leaves the drawn city.
        if (!told) caption = capital(line) + " pulls away from " + at;
        finish(now, v.nextStop && world.edge(v.service, v.nextStop) ? 1500 : LINGER_MS + 1500);
      }
      last = new Set(v.riders);
      return view(now);
    } };
  }
  if (kind === "chat") return { kind, key, step: (_frame, now) => view(now) };
  let lead = prefix;
  const opening = moment.caption;
  if (kind === "ride" || kind === "commute") return { kind, key, step(frame, now) {
    const agent = normalizeLiveFrame(frame)?.agents.find(a => a.id === moment.subject.id);
    const line = agent && agentCaption(agent, world);
    const place = agent?.place ? world.place(agent.place) : undefined;
    // The handover's lead-in ("Meanwhile, ") stays only on the line it opened with.
    if (line && line !== opening) lead = "";
    if (line) { caption = lead + line; endAt = Infinity; }
    // A stop between two rides is a change, not the end of the trip.
    else if (place?.use === "transit") caption = firstName(moment.subject.name) + " changes at " + place.name;
    else if (endAt === Infinity) {
      caption = firstName(moment.subject.name) + (place ? " arrives at " + place.name : " arrives");
      finish(now);
    }
    return view(now);
  } };

  // A journey: the first vehicle, the riders it set down, then the one of them seen aboard another.
  let leg = moment.subject.id, aboard = new Set<string>(), rider: string | undefined, firstOff = 0;
  // Past the edge of the map a vehicle's riders are no longer the ones it carried out: the journey is over.
  let held = false, waiting = "", waitedAt = "", stopName: string | undefined, boardedAt: string | undefined, left = false, offX = NaN, offZ = NaN, shownAt = 0, offService = "";
  const off = new Set<string>();
  return { kind, key, step(frame, now) {
    const vehicles = frameVehicles(frame, world), v = vehicles.find(item => item.id === leg);
    if (!rider) {
      if (v?.hidden) { early = true; finish(now, 0); return view(now); }
      // Riders still aboard as it heads for the edge of the map leave town: it is seen off while it is in view.
      if (!firstOff && (!v || left || (v.stop ? world.edge(v.service, v.stop) : !!v.nextStop && world.edge(v.service, v.nextStop)))) {
        if (v && !left) caption = capital(vehicleSubject(world, v).name) + " takes them out of town";
        left = early = true;
        finish(now, v ? 1500 : 0);
        return view(now);
      }
      // Who gets off, counted while the vehicle stands at the stop where the first of them did.
      if (v && (!firstOff || v.stop)) {
        const current = new Set(v.riders);
        for (const id of aboard) if (!current.has(id)) off.add(id);
        aboard = current;
        if (off.size && !firstOff) {
          firstOff = now;
          stopName = v.stop ? world.stop(v.service, v.stop) : undefined;
          offX = v.x;
          offZ = v.z;
          offService = v.service;
        }
        if (firstOff) caption = crowd(off.size, "get off", "gets off") + (stopName ? " at " + stopName : "");
      }
      // Once the vehicle pulls away, the camera rides along with it until one of them turns up on another. One bound off
      // the map is gone in a moment: the camera moves to the street vehicle standing nearest the platform, where a
      // change is likely, and with none there the moment is over.
      if (firstOff && !v?.stop && leg) {
        if (v?.nextStop && world.edge(v.service, v.nextStop)) {
          held = true;
          const near = vehicles.filter(w => w.stop && !w.hidden && w.mode !== "train" && w.mode !== "subway" && w.service !== offService && Math.hypot(w.x - offX, w.z - offZ) < CHANGE_NEAR)
            .sort((a, b) => Math.hypot(a.x - offX, a.z - offZ) - Math.hypot(b.x - offX, b.z - offZ))[0];
          subject = near ? vehicleSubject(world, near) : null;
          waiting = near?.id ?? "";
          if (!near) { early = true; finish(now, 0); }
        } else if (v && stopName) caption = capital(vehicleSubject(world, v).name) + " pulls away from " + stopName;
        leg = "";
      }
      // The caption tells what the vehicle the camera waits by does.
      const by = waiting ? vehicles.find(w => w.id === waiting) : undefined;
      if (by && !rider) {
        const name = capital(vehicleSubject(world, by).name), at = by.stop ? world.stop(by.service, by.stop) : undefined;
        if (at) { caption = name + " waits at " + at; waitedAt = at; }
        // It leaves without them: the camera does not chase it across town.
        else if (waitedAt) { caption = name + " pulls away from " + waitedAt; waiting = ""; early = true; finish(now, 1500); }
      }
      // A change to a street vehicle the camera can follow beats one below ground, which it takes only after a while.
      const changes = firstOff ? vehicles.filter(w => w.id !== leg && w.service !== offService && !!w.stop && !world.edge(w.service, w.stop) && Math.hypot(w.x - offX, w.z - offZ) < CHANGE_NEAR &&
        w.riders.some(id => off.has(id))) : [];
      // On a platform the train has left there is little to watch: the wait for a change is shorter.
      const next = changes.find(w => !w.hidden) ?? (now - firstOff > (held ? HELD_MS / 2 : UNDERGROUND_MS) ? changes[0] : undefined);
      if (next) {
        rider = next.riders.find(id => off.has(id));
        leg = next.id;
        shownAt = now;
        const label = vehicleSubject(world, next).name;
        boardedAt = (next.stop && world.stop(next.service, next.stop)) || stopName;
        caption = next.underground ? "One of them heads down to " + label : "One of them changes to " + label + (boardedAt ? " at " + boardedAt : "");
        if (next.hidden) finish(now, 5000);
        else subject = vehicleSubject(world, next);
      } else if (firstOff && now - firstOff > (held ? HELD_MS : CHANGE_MS)) finish(now, 0);
      return view(now);
    }
    if (!v || !v.riders.includes(rider)) {
      if (endAt === Infinity) {
        // Gone from the vehicle where they got on is no trip to tell; anywhere else they got off there.
        const at = v?.stop ? world.stop(v.service, v.stop) : undefined;
        if (v?.stop && world.edge(v.service, v.stop)) caption = capital(vehicleSubject(world, v).name) + " takes them out of town";
        else if (at && at !== boardedAt) caption = "They get off at " + at;
        finish(now);
      }
    } else if (now - shownAt >= READ_MS && !v.hidden) {
      const next = v.nextStop ? world.stop(v.service, v.nextStop) : undefined;
      const leaving = !!v.nextStop && world.edge(v.service, v.nextStop);
      if (leaving) caption = capital(vehicleSubject(world, v).name) + " takes them out of town";
      else if (next) caption = "They ride " + vehicleSubject(world, v).name + " toward " + next;
      shownAt = now;
      if (leaving || (v.stop && world.edge(v.service, v.stop))) { early = true; finish(now, 1500); }
    }
    return view(now);
  } };
}
