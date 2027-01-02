import { activity } from "./personal-activities.ts";
import type { World } from "./society-world.ts";
import type { Option } from "./personal-types.ts";

// Remember only one's own unfinished work. A return trip never checks
// whether the station or tools in the other room are still available.
// With time of one's own a meal or a visit to the toilet does not make anybody forget the film: the world keeps the work half an hour.
export function returnTrip(w:World,id:string,exits:readonly string[],diligence:number) {
  const now=w.seconds(), place=w.placeOf(id);
  if (place?.kind!=="home" || w.fixed(id)) return;
  const paused=w.workProgress.unfinished(id,place.id,now);
  for (const t of paused) {
    const to=t.zone ?? t.room;
    if (to===w.zoneOf(id) || !exits.includes(to) || !w.changes.free && now-t.at>90+600*diligence) continue;
    const kind=activity(t.action,"");
    if (kind) return {verb:"go",params:{to},goal:kind[0],drive:kind[1],finish:false,
      requiresSec:t.remainingSec,motive:"resume my "+t.action} satisfies Option;
  }
  return;
}
