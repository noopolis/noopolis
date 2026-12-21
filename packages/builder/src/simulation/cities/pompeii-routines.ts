// Role-differentiated, staggered AD 79 daily and night trip builder for named Pompeii residents.
// Historical rhythm follows Martial Epigrams 4.8 (salutatio, business, prandium, eighth-hour baths, cena),
// CIL IV, Ellis 2018 (thermopolia/bars), Tabula Heracleensis and Poehler 2017 (nocturnal freight).
// Per-person hashed departure offsets, dwell durations and chained errands are modeled inferences to avoid
// synchronized waves and mechanical back-and-forth loops.
import { minuteOf } from "@noopolis/model";
import type { Person, Trip } from "@noopolis/model";
import { pompeiiPlace } from "./pompeii-places.ts";
import type { PompeiiHousehold, PompeiiResident, ShiftKind } from "./pompeii-residents.ts";

const channels: Record<string, string> = {
  Walk: "Wall programmata and fountain talk",
  Cart: "Gate toll board and cart ruts",
  Horse: "Forum courier post",
};

const middaySpots: Record<string, string> = {
  "regio-vii": "vii-5-17-thermopolium",
  "regio-viii": "vii-13-24-taberna-sabinus",
  "regio-vi": "vii-2-33-thermopolium",
  "regio-i": "thermopolium-placidus",
  "regio-ii": "thermopolium-placidus",
  "regio-ix": "ix-2-25-caupona-thyrsus",
};
const bathVenues = ["stabian-baths", "forum-baths", "palaestra-grande", "amphitheatre"] as const;
const pureBaths = ["stabian-baths", "forum-baths"] as const;
const civicStops = ["forum-pompeii", "basilica", "curia", "viii-3-32-comitium", "vii-7-31-mensa-ponderaria", "building-of-eumachia"] as const;
const templeStops = ["temple-of-jupiter", "temple-of-apollo", "vii-9-2-temple-of-vespasian", "vii-9-3-public-lares", "vii-4-1-fortuna-augusta", "viii-1-3-temple-of-venus"] as const;
const gladiatorStops = ["quadriporticus", "palaestra-grande", "amphitheatre", "stabian-baths"] as const;
export const pompeiiEveningVenues = [
  "vii-5-17-thermopolium", "vii-9-33-thermopolium", "vii-2-33-thermopolium", "vii-12-15-caupona-paris",
  "vii-1-45-hospitium-sittius", "vii-13-24-taberna-sabinus", "vii-11-11-hospitium",
  "ix-2-25-caupona-thyrsus", "thermopolium-placidus", "caupona-asellina", "vii-12-18-lupanar",
] as const;
const watchCheckpoints = ["forum-pompeii", "vii-5-17-thermopolium", "vii-13-24-taberna-sabinus", "vii-9-33-thermopolium", "macellum", "vii-1-45-hospitium-sittius"] as const;
const fountainStops = ["castellum-aquae", "stabian-baths", "forum-baths", "fullonica-stephanus", "forum-pompeii"] as const;
const marketStops = [
  "macellum", "vii-7-29-forum-holitorium", "building-of-eumachia", "vii-5-17-thermopolium",
  "vii-9-33-thermopolium", "vii-2-33-thermopolium", "vii-9-55-fish-taberna", "vii-4-20-wine-taberna", "forum-pompeii",
] as const;
const deliveryStops = [
  "bakery-modestus", "vii-2-20-bakery-priscus", "vii-2-3-bakery-proculus", "vii-12-13-bakery-sabinus",
  "vi-8-21-fullonica-hypsaeus", "vii-4-24-oil-press", "macellum", "stabian-baths", "vii-9-33-thermopolium",
] as const;
const freightEast = ["foro-boario-vineyard", "palaestra-grande", "thermopolium-placidus", "fullonica-stephanus"] as const;
const freightWest = ["castellum-aquae", "bakery-modestus", "vii-2-20-bakery-priscus", "vii-7-29-forum-holitorium", "macellum"] as const;

const clock = (minute: number): string => {
  const m = ((minute % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
};

function hashOf(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return h >>> 0;
}
const jitter = (id: string, salt: string, min: number, max: number): number =>
  min + (hashOf(id + ":" + salt) % (max - min + 1));
const pickStop = (pool: readonly string[], id: string, salt: string, exclude: readonly string[]): string | undefined => {
  const choices = pool.filter((p) => !exclude.includes(p));
  return choices.length ? choices[hashOf(id + ":" + salt) % choices.length] : undefined;
};

const trip = (id: string, from: string, to: string, minute: number, mode: string, minutes: number, party?: string): Trip =>
  ({ id, from, to, departure: clock(minute), mode, minutes, channels: [channels[mode] ?? "Wall programmata and fountain talk"], ...(party && { party }) });

const travelMinutes = (mode: string, same: boolean): number => same ? 8 : mode === "Horse" ? 10 : mode === "Cart" ? 18 : 14;

export interface PompeiiDay {
  person: Person;
  stage: PompeiiResident[1];
  home: PompeiiHousehold;
  place: string;
  mode: "Walk" | "Cart" | "Horse";
  shift: [number, number];
  shiftKind: ShiftKind;
}

type RoleGroup = "magistrate" | "baker" | "craft" | "priest" | "steward" | "gladiator" | "domestic";
function roleGroup(role: string, stage: PompeiiResident[1]): RoleGroup {
  const r = role.toLowerCase();
  if (r.includes("decurion") || r.includes("duovir") || r.includes("aedile") || r.includes("advocate") || r.includes("scribe")
    || r.includes("banker") || r.includes("overseer") || r.includes("inspector") || r.includes("broker") || r.includes("flamen")) return "magistrate";
  if (r.includes("baker") || r.includes("miller") || r.includes("bread")) return "baker";
  if (r.includes("priest") || r.includes("acolyte") || r.includes("choir")) return "priest";
  if (r.includes("gladiator") || r.includes("lanista") || r.includes("usher") || r.includes("theatre")) return "gladiator";
  if (r.includes("steward") || r.includes("housekeeper") || r.includes("water") || r.includes("fountain")
    || r.includes("stoker") || r.includes("attendant") || r.includes("clerk") || r.includes("procurator")) return "steward";
  if (stage === "C" || r.includes("matrona") || r.includes("domina") || r.includes("daughter") || r.includes("pupil")) return "domestic";
  return "craft";
}

export function pompeiiRoutine(day: PompeiiDay, modeRank: number, eveningVenue: string | undefined): Trip[] {
  const { person, stage, home, place, mode, shift: [rawStart, rawEnd], shiftKind } = day;
  const id = person.id;
  const same = (target: string) => pompeiiPlace(target).district === home.district;
  const lastEnd = (list: readonly Trip[]): number =>
    list.length ? minuteOf(list[list.length - 1]!.departure) + (list[list.length - 1]!.minutes ?? 10) : 0;

  if (shiftKind === "night-watch") {
    const post1 = pickStop(watchCheckpoints, id, "w1", [place]) ?? "forum-pompeii";
    const post2 = pickStop(watchCheckpoints, id, "w2", [place, post1]) ?? "vii-9-33-thermopolium";
    const post3 = pickStop(watchCheckpoints, id, "w3", [place, post2]) ?? "macellum";
    const dawn = 372 + jitter(id, "wd", 0, 34);
    const dusk = 1098 + jitter(id, "we", 0, 44);
    const r1 = dusk + 78 + jitter(id, "wr1", 0, 26);
    const r2 = r1 + 74 + jitter(id, "wr2", 0, 32);
    const r3 = Math.min(1365, r2 + 58 + jitter(id, "wr3", 0, 24));
    return [
      trip("morning-roll", home.id, place, dawn, "Walk", 10),
      trip("midday-rest", place, home.id, dawn + 115 + jitter(id, "wmr", 0, 30), "Walk", 10),
      trip("dusk-watch-out", home.id, place, dusk, "Walk", 10),
      trip("night-round-1", place, post1, r1, "Walk", 10),
      trip("night-round-2", post1, post2, r2, "Walk", 10),
      trip("night-round-3", post2, post3, r3, "Walk", 10),
      trip("watch-return", post3, home.id, Math.min(1415, r3 + 34 + jitter(id, "wret", 0, 18)), "Walk", 10),
    ];
  }

  if (shiftKind === "night-carter") {
    const supply = place === "macellum" ? "vii-7-29-forum-holitorium" : "macellum";
    const predawn = 262 + jitter(id, "nc1", 0, 36);
    const nightOut = 1288 + jitter(id, "nc2", 0, 38);
    const deliverAt = nightOut + 28 + jitter(id, "nc3", 0, 14);
    return [
      trip("predawn-cart-out", home.id, place, predawn, "Cart", 16),
      trip("predawn-cart-home", place, home.id, predawn + 48 + jitter(id, "nc4", 0, 22), "Cart", 16),
      trip("night-cart-out", home.id, supply, nightOut, "Cart", 16),
      trip("night-cart-deliver", supply, place, deliverAt, "Cart", 16),
      trip("night-cart-home", place, home.id, Math.min(1418, deliverAt + 38 + jitter(id, "nc5", 0, 20)), "Cart", 16),
    ];
  }

  if (shiftKind === "evening") {
    const market = pickStop(marketStops, id, "ev-m", [place]) ?? "macellum";
    const trips: Trip[] = [];
    if (market !== place) {
      const mOut = 435 + jitter(id, "ev-mo", 0, 88);
      const mStay = 34 + jitter(id, "ev-ms", 0, 34);
      trips.push(
        trip("morning-supply-out", home.id, market, mOut, "Walk", travelMinutes("Walk", same(market))),
        trip("morning-supply-home", market, home.id, mOut + mStay, "Walk", travelMinutes("Walk", same(market))),
      );
    }
    const shiftOut = Math.max(lastEnd(trips) + 25, rawStart + jitter(id, "ev-so", -18, 22));
    const shiftEnd = Math.min(1415, rawEnd + jitter(id, "ev-se", -16, 20));
    trips.push(
      trip("evening-shift-out", home.id, place, shiftOut, "Walk", travelMinutes("Walk", same(place))),
      trip("evening-shift-home", place, home.id, shiftEnd, "Walk", travelMinutes("Walk", same(place))),
    );
    return trips;
  }

  const group = roleGroup(person.role, stage);
  const start = Math.max(265, rawStart + jitter(id, "st", -10, 14));
  const end = rawEnd + jitter(id, "en", -14, 18);
  const trips: Trip[] = [trip("out", home.id, place, start, mode, travelMinutes(mode, same(place)))];
  let current = place;

  // Dawn bread deliveries for early bakers (06:18-07:05) and dawn fountain/market runs for early stewards.
  if (mode === "Walk" && start <= 360 && (group === "baker" || group === "steward")) {
    const dawnPool = group === "baker" ? marketStops : fountainStops;
    const dawnTarget = pickStop(dawnPool, id, "dawn", [place, home.id]);
    const dawnOut = Math.max(lastEnd(trips) + 18, 378 + jitter(id, "do", 0, 32));
    const dawnLeg = travelMinutes("Walk", same(dawnTarget ?? place));
    const dawnStay = 14 + jitter(id, "ds", 0, 18);
    if (dawnTarget && dawnOut + 2 * dawnLeg + dawnStay < 495) {
      trips.push(
        trip("dawn-errand-out", place, dawnTarget, dawnOut, "Walk", dawnLeg),
        trip("dawn-errand-back", dawnTarget, place, dawnOut + dawnLeg + dawnStay, "Walk", dawnLeg),
      );
    }
  }

  if (start <= 560 && end >= 740) {
    const isCart = mode === "Cart", isHorse = mode === "Horse";
    if (isCart || isHorse) {
      const eastPlace = (freightEast as readonly string[]).includes(place) || place === "quadriporticus";
      const farPool = eastPlace ? freightWest : freightEast;
      const baseTimes = isCart ? [518, 578, 634, 692] : [526, 588, 646, 704];
      const leg = isCart ? 10 : 8;
      baseTimes.forEach((base, r) => {
        const depart = base + jitter(id, "fr" + r, 0, 28);
        const dwell = (isCart ? 10 : 8) + jitter(id, "fd" + r, 0, 14);
        const target = farPool[(hashOf(id + ":ft" + r) + modeRank + r) % farPool.length];
        if (!target || target === place || depart + 2 * leg + dwell >= end - 24) return;
        if (depart <= lastEnd(trips) + 6) return;
        trips.push(
          trip("freight-" + r + "-out", place, target, depart, mode, leg),
          trip("freight-" + r + "-back", target, place, depart + leg + dwell, mode, leg),
        );
      });
    } else {
      const pool = group === "magistrate" ? civicStops
        : group === "priest" ? [...templeStops, "forum-pompeii", "macellum"]
        : group === "steward" ? [...fountainStops, ...marketStops]
        : group === "gladiator" ? gladiatorStops
        : group === "baker" || group === "craft" ? deliveryStops
        : [...templeStops, ...marketStops];
      const t1 = pickStop(pool, id, "m1", [place, home.id]);
      const t2 = pickStop(group === "magistrate" ? marketStops : pool, id, "m2", [place, home.id, t1 ?? ""]);
      const d1 = Math.max(lastEnd(trips) + 22, 505 + jitter(id, "md1", 0, 72));
      const leg1 = travelMinutes("Walk", same(t1 ?? place));
      const stay1 = 16 + jitter(id, "ms1", 0, 26);
      if (t1 && d1 + leg1 + stay1 + 24 < end - 30) {
        trips.push(trip("morning-errand-1-out", current, t1, d1, "Walk", leg1));
        current = t1;
        const chained = hashOf(id + ":chain") % 2 === 0 && t2 && t2 !== t1;
        if (chained) {
          const d2 = d1 + leg1 + stay1;
          const leg2 = travelMinutes("Walk", same(t2));
          const stay2 = 16 + jitter(id, "ms2", 0, 24);
          if (d2 + leg2 + stay2 + leg2 < end - 24) {
            trips.push(
              trip("morning-errand-2-chain", current, t2, d2, "Walk", leg2),
              trip("morning-errand-return", t2, place, d2 + leg2 + stay2, "Walk", travelMinutes("Walk", same(place))),
            );
            current = place;
          } else {
            trips.push(trip("morning-errand-1-back", current, place, d1 + leg1 + stay1, "Walk", leg1));
            current = place;
          }
        } else {
          trips.push(trip("morning-errand-1-back", current, place, d1 + leg1 + stay1, "Walk", leg1));
          current = place;
          const d2 = Math.max(lastEnd(trips) + 24, 608 + jitter(id, "md2", 0, 68));
          const leg2 = travelMinutes("Walk", same(t2 ?? place));
          const stay2 = 15 + jitter(id, "ms2", 0, 24);
          if (t2 && d2 + 2 * leg2 + stay2 < end - 24) {
            trips.push(
              trip("morning-errand-2-out", place, t2, d2, "Walk", leg2),
              trip("morning-errand-2-back", t2, place, d2 + leg2 + stay2, "Walk", leg2),
            );
          }
        }
      }
    }
  }

  const lunch = middaySpots[pompeiiPlace(place).district];
  const wantsLunch = stage === "A" && lunch && lunch !== place && start <= 600 && end >= 830 && (hashOf(id + ":pr") % 5 !== 0);
  if (wantsLunch) {
    const lunchOut = Math.max(lastEnd(trips) + 18, 710 + jitter(id, "lo", 0, 74));
    const lunchStay = 28 + jitter(id, "ls", 0, 28);
    if (lunchOut + lunchStay + 20 < end) {
      trips.push(
        trip("prandium", place, lunch, lunchOut, "Walk", 8),
        trip("back-from-prandium", lunch, place, lunchOut + lunchStay, "Walk", 8),
      );
    }
  }

  const bathPool = group === "magistrate" || group === "domestic" ? pureBaths : bathVenues;
  const bath = pickStop(bathPool, id, "bath", [place, home.id]) ?? "stabian-baths";
  const wantsBath = (stage === "A" || stage === "E") && end <= 990 && place !== bath && (hashOf(id + ":bt") % 3 !== 1);
  const homeArrival = wantsBath ? end + 82 + jitter(id, "bs", 0, 48) : end;
  if (wantsBath) {
    const bathMode = mode === "Cart" ? "Walk" : mode;
    const leg = travelMinutes(bathMode, same(bath));
    trips.push(
      trip("thermae-out", place, bath, Math.max(lastEnd(trips) + 16, end), bathMode, leg),
      trip("home-after-thermae", bath, home.id, Math.max(lastEnd(trips) + 82, homeArrival), bathMode, leg),
    );
  } else {
    trips.push(trip("back", place, home.id, Math.max(lastEnd(trips) + 16, end), mode, travelMinutes(mode, same(place))));
  }

  if (eveningVenue && end <= 1000) {
    const latePatron = hashOf(id + ":late") % 4 === 0;
    const minAfterHome = lastEnd(trips) + 32 + jitter(id, "egap", 0, 34);
    const eveStart = latePatron
      ? Math.max(minAfterHome, 1212 + jitter(id, "el", 0, 56))
      : Math.max(minAfterHome, 1082 + jitter(id, "ee", 0, 68));
    const stay = 68 + jitter(id, "es", 0, 52);
    if (eveStart + stay < 1415) {
      const leg = travelMinutes("Walk", same(eveningVenue));
      trips.push(
        trip("evening-out", home.id, eveningVenue, eveStart, "Walk", leg),
        trip("evening-home", eveningVenue, home.id, eveStart + stay, "Walk", leg),
      );
    }
  }
  return trips;
}
