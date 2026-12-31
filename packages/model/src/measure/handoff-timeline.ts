import type { handoffContext } from "./handoff-context.ts";

export function handoffTimeline<T>(context: ReturnType<typeof handoffContext>,
  pair: (event: { earlier: number; t: number }, label: string) => T) {
  return [
    ...context.offers.map(r => pair({ earlier: r.t, t: r.pickup?.t ?? r.t },
      r.agent + " offered " + r.item + " to " + r.to + " · " + (r.pickup ? "taken in " + r.pickup.delaySec + "s" : r.status)
      + " · " + r.words.length + " nearby spoken starts" + (r.fullWindow ? "" : " (partial window)"))),
    ...context.mentions.filter(r => r.request || !r.adjacent.length).map(r => {
      const delay = r.request?.pickupSec ?? r.request?.firstOfferSec ?? r.request?.firstReturnSec ?? 0;
      return pair({ earlier: r.t, t: r.t + delay }, r.agent + " · " + r.cue + " wording · "
        + (r.request ? "object unspecified" : "no nearby direct offer")
        + (r.request?.firstReturnSec != null ? " · return phrase +" + r.request.firstReturnSec + "s" : "")
        + (r.request?.firstOfferSec != null ? " · offer +" + r.request.firstOfferSec + "s" : ""));
    }),
    ...context.presentations.map(r => pair({ earlier: r.t, t: r.t }, r.agent + " · named item “" + r.item + "” · "
      + (r.offers.length ? r.offers.map(o => o.item + " offered to " + o.to
        + (o.order === "unknown" ? "" : " " + o.order + " the line") + " · "
        + (o.labelIncludesWord ? "word in label" : "word absent from label") + " · " + o.status).join(" / ")
        : "no corresponding direct offer at that time"))),
  ];
}
