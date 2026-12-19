// Test data only: Amsterdam with Canal Hardware, the shop the V33 board's Place, Visitor history and What if screens
// show. It is the route recheck's proven fixture (the Kalverstraat market copied as a shop in Centrum that sells and
// employs from 09:00 to 18:00, Gerrit Brouwer on its staff), with the shop as Gerrit's workplace and the clock
// opening at 08:30, so a short run records him arriving for work and two residents arriving as customers.
import { validateSociety, type Society } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";

export const CANAL_HARDWARE = "canal-hardware";

export function canalHardware(): Society {
  const city = validateSociety(registryDocument("society/amsterdam"));
  const market = city.teams.find((team) => team.id === "kalverstraat-market");
  if (!market) throw Error("Amsterdam has no Kalverstraat market to copy");
  const shop = {
    ...market, id: CANAL_HARDWARE, name: "Canal Hardware", parentId: "centrum", cityDistrict: "centrum",
    description: "A canal-side hardware shop selling hand tools, timber fasteners and bicycle repair supplies.",
    affordances: (market.affordances ?? []).filter((a) => a.kind === "store_goods" || a.kind === "work").map((a) => ({ ...a, hours: [540, 1080] as [number, number] })),
  };
  // Gerrit works here; Wim Jansen and Hendrik Smit, retirees with no tie to the shop, go there first instead of their
  // mid-morning outing, so the run records two visitors beside the staff.
  const errands: Record<string, string> = { "Gerrit Brouwer": "08:40", "Wim Jansen": "08:35", "Hendrik Smit": "08:35" };
  const people = city.people.map((person) => {
    const departure = errands[person.name];
    if (!departure) return person;
    const trips = (person.trips ?? []).map((trip) => trip.id === "out" ? { ...trip, to: CANAL_HARDWARE, departure }
      : trip.id === "back" ? { ...trip, from: CANAL_HARDWARE } : trip);
    return person.name !== "Gerrit Brouwer" ? { ...person, trips } : { ...person, teamIds: [...person.teamIds, CANAL_HARDWARE], work: CANAL_HARDWARE, trips };
  });
  return validateSociety({ ...city, teams: [...city.teams, shop], people, liveSession: { ...city.liveSession, startMinute: 510 } });
}
