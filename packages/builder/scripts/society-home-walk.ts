import { openPlanHome } from "@noopolis/model";
import { homeDistance, homeDuration } from "./society-indoor-walk.ts";
import type { World, WorldPlace } from "./society-world.ts";
import type { Acted } from "./society-world-types.ts";
import { homeRoomOf, type HomeRoom } from "./society-home-rooms.ts";
import { entryObservation } from "./society-room-contacts.ts";

interface Walk {
  personalChoice?:Record<string,unknown>;
  world: World;
  interruptTask?: (agent:string,why:string)=>void;
  acted: Acted;
  wake: (agent: string, why: string) => void;
  onSpot?: (agent: string, place: string, room: string) => void;
  /** Somebody reached a door and found it shut. Nobody was told before. */
  onDoorShut?: (agent: string, why: string) => void;
}

/** Nobody can see through a door. Whoever sets out for a bathroom in use walks there, and learns it on arrival.
 * The first actual arrival takes a free room. */
function throughDoor(options: Walk, id: string, place: WorldPlace, room: string | undefined, enter: (walked: boolean, seconds:number) => string): string {
  const { world } = options, me = world.of(id);
  const distance=homeDistance(world.zoneOf(id),room ?? "",openPlanHome(place.setup));
  const seconds=homeDuration(!!options.personalChoice && world.changes.walks,distance,world.walkMps(id));
  const ahead = [...world.roomWalks].some(([other, walk]) => other !== id && typeof walk === "object" && walk.destination === room && world.placeOf(other) === place);
  if (room !== "bathroom" || !ahead && !world.bathroomTaken(id)) return enter(false,seconds);
  const { spot, outside } = me;
  me.sitting = false;
  world.offers = world.offers.filter(offer => offer.from !== id && offer.to !== id);
  world.roomWalks.set(id, { start: world.seconds(), seconds, destination: room,
    active: () => world.placeOf(id) === place && me.spot === spot && me.outside === outside && !world.sleeping(id),
    settle(cancelled) {
      if (cancelled) return;
      const shut = world.bathroomRefusal(id);
      world.log("door", { agent: id, place: place.id, room, ok: !shut });
      world.notify(id, shut ?? enter(true,seconds), shut ? "door shut" : "moved room");
      if (shut) options.onDoorShut?.(id, "go: " + shut);
    } });
  if (world.changes.rules>=11) options.interruptTask?.(id,"moved to the door");
  world.log("approach", { agent: id, place: place.id, to: room, walkSec: seconds });
  options.acted(id, "walks to the " + room);
  return "You start walking to the " + room + ". About " + seconds + "s to get there.";
}

function cross(options:Walk,id:string,place:WorldPlace,destination:string,seconds:number) {
  const {world}=options,start=world.seconds();
  if (!options.personalChoice || !world.changes.walks) world.roomWalks.set(id,start);
  else world.roomWalks.set(id,{start,seconds,destination,
    active:()=>world.placeOf(id)===place && !world.sleeping(id), settle(){}});
}

function travelFields(options:Walk,seconds:number,timed:boolean) {
  return {...(timed && {durationSec:seconds}),...(options.personalChoice && options.world.changes.walks && {walkSec:seconds})};
}

export function walkIntoRoom(options: Walk, id: string, place: WorldPlace, room: HomeRoom): string {
  const { world } = options, me = world.of(id);
  if (world.zoneOf(id) === room && !me.outside && me.spot !== "doorway") return "You are already in the " + room + ".";
  return throughDoor(options, id, place, room, (walked,seconds) => {
    const before = world.roomOf(id);
    if (!walked) cross(options,id,place,room,seconds);
    Object.assign(me, { spot: room, since: world.time(), outside: false, sitting: false });
    world.offers = world.offers.filter(offer => offer.from !== id && offer.to !== id);
    if (!walked && world.changes.rules>=11) options.interruptTask?.(id,"moved room");
    world.log("spot", { agent: id, place: place.id, spot: room, room: world.roomOf(id), ...travelFields(options,seconds,!walked),
      ...entryObservation(world, id, before) });
    options.onSpot?.(id, place.id, room);
    options.acted(id, "walks into the " + room);
    const present = [...world.state.keys()].filter(other => other !== id && world.placeOf(other) === place && world.zoneOf(other) === room);
    for (const other of present) if (!world.sleeping(other)) options.wake(other, "entered room");
    const here = present.map(other => world.nameOf(other) + (world.sleeping(other) ? " (asleep)" : ""));
    return "You walk into the " + room + "." + (here.length ? " Here: " + here.join(", ") + "." : " Nobody else is in here.");
  });
}

export function walkToSpot(options: Walk, id: string, place: WorldPlace, spot: string): string {
  const { world } = options, me = world.of(id);
  if (me.spot === spot && !me.outside) return "You are already at the " + spot + ".";
  const zone = homeRoomOf(place.kind, spot), changed = !!zone && zone !== world.zoneOf(id);
  return throughDoor(options, id, place, changed ? zone : undefined, (walked,seconds) => {
    const before = world.roomOf(id), timed = changed && !walked;
    if (timed) cross(options,id,place,zone,seconds);
    Object.assign(me, { spot, since: world.time(), outside: place.setup.spots.find(entry => entry.name === spot)?.outside === true, sitting: false });
    world.offers = world.offers.filter(offer => offer.from !== id && offer.to !== id);
    if (!walked && world.changes.rules>=11) options.interruptTask?.(id,"moved spot");
    const room = world.roomOf(id);
    world.log("spot", { agent: id, place: place.id, spot, ...(room && { room }), ...(changed && travelFields(options,seconds,timed)), ...entryObservation(world, id, before) });
    options.onSpot?.(id, place.id, world.zoneOf(id) ?? spot);
    options.acted(id, "goes to the " + spot);
    return "You are at the " + spot + ".";
  });
}
