// Tokyo as a world-agnostic society: six central Edo-core districts (Kokyo, Marunouchi, Kanda, Nihonbashi, Ginza and
// Ningyocho), eighteen places anchored to real buildings and parks, and eighteen households whose daily routines
// cross avenues, rivers and viaducts.
import { applyBlueprint, minuteOf, teamFields } from "@noopolis/model";
import type { Person, PlaceAffordance, Society, Team, Trip } from "@noopolis/model";
import { cityTransitLineSpecs } from "../../worlds/contract/index.ts";

interface TokyoDistrict { id: string; name: string; streets: string; description: string }
interface TokyoPlace {
  id: string; name: string; district: string; use: string; outdoor?: true; school?: true;
  description: string; affordances: PlaceAffordance[];
}
type Stage = "A" | "C" | "S" | "E";
type Resident = [
  given: string, stage: Stage, role: string, place: string, mode: string, trait: string,
  shift?: [string, string] | undefined, travelTrait?: string | undefined,
];
interface Household { id: string; surname: string; district: string; address: string; members: Resident[] }

const hours = (open: string, close: string): [number, number] => [minuteOf(open), minuteOf(close)];
const offer = (kind: string, satisfies: string[], [open, close]: readonly [string, string], apparatus?: string): PlaceAffordance =>
  ({ kind, satisfies, hours: hours(open, close), ...(apparatus && { apparatus }) });
const work = (open: readonly [string, string], apparatus: string): PlaceAffordance => offer("work", ["work"], open, apparatus);
const day = ["08:00", "18:00"] as const;
const shop = ["07:00", "21:00"] as const;

export const tokyoDistricts: readonly TokyoDistrict[] = [
  { id: "kokyo", name: "Kokyo & Uchibori", streets: "Uchibori-dori and Sakuradamon",
    description: "The Imperial Palace moats, Edo Castle stone ramparts, black pine groves and ceremonial gates." },
  { id: "marunouchi", name: "Marunouchi & Otemachi", streets: "Marunouchi Naka-dori and Gyoko-dori",
    description: "Tokyo Station, Meiji Seimei Kan, the International Forum glass atrium and Hibiya Park." },
  { id: "kanda", name: "Kanda & Ochanomizu", streets: "Yasukuni-dori and Kanda-Sudacho",
    description: "Prewar merchant blocks, Jinbocho bookshops, university halls and the Kanda River gorge." },
  { id: "nihonbashi", name: "Nihonbashi & Yaesu", streets: "Chuo-dori and Eitai-dori",
    description: "Historic wholesalers, the Mitsui Main Building, financial offices and the zero-milestone bridge." },
  { id: "ginza", name: "Ginza & Higashi-Ginza", streets: "Chuo-dori and Harumi-dori",
    description: "Wako Clock Tower, Kabuki-za Theatre, boutique pencil towers and Yurakucho lantern alleys." },
  { id: "ningyocho", name: "Ningyocho & Kabutocho", streets: "Ningyocho-dori and Shin-Ohashi-dori",
    description: "Shitamachi residential blocks, family manshon, neighborhood sento and Amazake Yokocho shops." },
];

export const tokyoPlaces: readonly TokyoPlace[] = [
  // Kokyo & Uchibori
  { id: "otemon-gate", name: "Otemon East Gardens Gate", district: "kokyo", use: "museum",
    description: "Historic Edo Castle main barbican guarding the Imperial Palace East Gardens.",
    affordances: [offer("social", ["social", "leisure"], ["09:00", "17:00"], "ideological"), work(["08:30", "17:30"], "governance")] },
  { id: "kokyo-gaien", name: "Kokyo Gaien Pine Lawn", district: "kokyo", use: "park", outdoor: true,
    description: "Sweeping gravel esplanade and black pine groves beside Nijubashi and the inner moats.",
    affordances: [offer("social", ["social", "leisure"], ["00:00", "24:00"])] },
  { id: "sakuradamon", name: "Sakuradamon Gatehouse", district: "kokyo", use: "city-hall",
    description: "Monumental 1663 Edo Castle gatehouse spanning the Sakuradabori moat.",
    affordances: [offer("errands", ["errands", "leisure"], ["08:00", "20:00"], "governance"), work(day, "governance")] },
  // Marunouchi & Otemachi
  { id: "tokyo-station", name: "Tokyo Station Marunouchi", district: "marunouchi", use: "depot",
    description: "Tatsuno Kingo's 1914 red-brick station hall serving Shinkansen and JR commuter lines.",
    affordances: [work(["05:00", "24:00"], "economic"), offer("errands", ["errands", "shopping"], ["06:00", "23:00"], "economic")] },
  { id: "meiji-seimei-kan", name: "Meiji Seimei Kan", district: "marunouchi", use: "bank",
    description: "1934 classical limestone hall facing Babasaki-bori moat with its marble banking gallery.",
    affordances: [offer("bank", ["bank", "errands"], ["09:00", "17:00"], "economic"), work(day, "economic")] },
  { id: "tokyo-international-forum", name: "Tokyo International Forum", district: "marunouchi", use: "museum",
    description: "Boat-shaped 60 m steel-and-glass atrium hosting civic forums, concerts and exhibitions.",
    affordances: [offer("social", ["social", "leisure"], ["09:00", "22:00"], "ideological"), work(["08:30", "21:00"], "ideological")] },
  { id: "hibiya-park", name: "Hibiya Park", district: "marunouchi", use: "park", outdoor: true,
    description: "Tokyo's first Western-style municipal park with fountains, lawns and shaded paths.",
    affordances: [offer("social", ["social", "leisure"], ["00:00", "24:00"])] },
  // Kanda & Ochanomizu
  { id: "jinbocho-books", name: "Jinbocho Bookshop & Press", district: "kanda", use: "press",
    description: "Secondhand bookshop and neighborhood printer along Yasukuni-dori.",
    affordances: [work(["09:00", "20:00"], "ideological"), offer("shopping", ["shopping", "errands"], ["10:00", "19:30"], "economic")] },
  { id: "ochanomizu-school", name: "Ochanomizu Academy", district: "kanda", use: "school", school: true,
    description: "Neighborhood school on the Surugadai bluff overlooking the Kanda River gorge.",
    affordances: [offer("teach", ["teach"], ["08:00", "16:30"], "ideological"), work(["07:45", "17:30"], "ideological")] },
  { id: "kanda-izakaya", name: "Kanda Guard-Under Izakaya", district: "kanda", use: "cafe",
    description: "Lantern-lit yakitori counter tucked beneath the brick JR viaduct arches.",
    affordances: [offer("eating", ["eating", "hunger", "social"], ["17:00", "23:30"], "economic"), work(["16:00", "23:30"], "economic")] },
  // Nihonbashi & Yaesu
  { id: "mitsui-honkan", name: "Mitsui Main Building", district: "nihonbashi", use: "bank",
    description: "1929 neoclassical granite hall in Muromachi anchoring Japan's historic financial quarter.",
    affordances: [offer("bank", ["bank", "errands"], ["09:00", "17:00"], "economic"), work(day, "economic")] },
  { id: "nihonbashi-clinic", name: "Nihonbashi Clinic", district: "nihonbashi", use: "clinic",
    description: "Community medical clinic serving Chuo-ku office workers and long-time residents.",
    affordances: [offer("care", ["care"], ["08:30", "19:00"], "governance"), work(["08:00", "19:00"], "governance")] },
  { id: "yaesu-market", name: "Nihonbashi Shinise Market", district: "nihonbashi", use: "market",
    description: "Traditional dried-bonito, nori, tea and confectionery shops near Nihonbashi Bridge.",
    affordances: [offer("store_goods", ["store_goods", "shopping"], shop, "economic"),
      offer("eating", ["eating", "hunger"], ["08:00", "20:00"], "economic"), work(shop, "economic")] },
  // Ginza & Higashi-Ginza
  { id: "ginza-wako", name: "Ginza Wako Clock Tower", district: "ginza", use: "market",
    description: "1932 curved granite horology house at Ginza 4-chome crossing.",
    affordances: [offer("shopping", ["shopping", "errands"], ["10:30", "19:00"], "economic"), work(["09:30", "19:30"], "economic")] },
  { id: "kabukiza", name: "Kabuki-za Theatre", district: "ginza", use: "theater",
    description: "Momoyama-revival kabuki playhouse with revolving stage and hanamichi runway.",
    affordances: [offer("social", ["social", "leisure"], ["11:00", "21:30"], "ideological"), work(["10:00", "22:00"], "ideological")] },
  { id: "yurakucho-yokocho", name: "Yurakucho Gaddoshita", district: "ginza", use: "cafe",
    description: "Narrow brick-arch lantern alley of ramen counters and evening izakaya by the tracks.",
    affordances: [offer("eating", ["eating", "hunger", "social"], ["11:30", "23:30"], "economic"), work(["11:00", "23:30"], "economic")] },
  // Ningyocho & Kabutocho
  { id: "ningyocho-school", name: "Nihonbashi Primary School", district: "ningyocho", use: "school", school: true,
    description: "Chuo-ku neighborhood school serving families in Ningyocho and Kayabacho.",
    affordances: [offer("teach", ["teach"], ["08:00", "16:00"], "ideological"), work(["07:45", "17:00"], "ideological")] },
  { id: "ningyocho-sento", name: "Ningyocho Sento & Tea House", district: "ningyocho", use: "baths",
    description: "Shitamachi public bathhouse and kissaten where elders and commuters unwind.",
    affordances: [offer("rest", ["rest", "leisure", "social"], ["14:00", "23:00"], "economic"), work(["13:00", "23:00"], "economic")] },
];

const placeMap = new Map(tokyoPlaces.map((p) => [p.id, p]));
const tokyoPlace = (id: string): TokyoPlace => placeMap.get(id)!;
const pupil = (given: string, school: string, mode: string, trait: string, travelTrait?: string): Resident =>
  [given, "C", "Pupil", school, mode, trait, undefined, travelTrait];

const households: readonly Household[] = [
  // Marunouchi & Otemachi
  { id: "home-takahashi", surname: "Takahashi", district: "marunouchi", address: "Marunouchi 2-chome", members: [
    ["Kenji", "A", "Station dispatcher", "tokyo-station", "Walk", "Methodical", ["06:30", "15:30"], "Transit commuter"],
    ["Yuko", "A", "Curator", "tokyo-international-forum", "Walk", "Observant", undefined, "Transit commuter"],
    pupil("Haruto", "ochanomizu-school", "Bus", "Curious", "Transit commuter"),
  ] },
  { id: "home-sato", surname: "Sato", district: "marunouchi", address: "Otemachi 1-chome", members: [
    ["Hiroshi", "A", "Banker", "meiji-seimei-kan", "Walk", "Methodical", undefined, "Prefers walking"],
    ["Naomi", "A", "Doctor", "nihonbashi-clinic", "Walk", "Patient", undefined, "Transit commuter"],
    pupil("Aoi", "ochanomizu-school", "Bus", "Inventive", "Transit commuter"),
  ] },
  { id: "home-kobayashi", surname: "Kobayashi", district: "marunouchi", address: "Yurakucho 1-chome", members: [
    ["Daichi", "A", "Izakaya chef", "yurakucho-yokocho", "Walk", "Sociable", ["11:00", "21:00"], "Never drives"],
    ["Mika", "A", "Watchmaker", "ginza-wako", "Walk", "Methodical", ["09:30", "19:00"], "Never drives"],
    ["Toshio", "E", "Garden volunteer", "otemon-gate", "Walk", "Patient", undefined, "Transit commuter"],
  ] },
  // Kokyo & Uchibori
  { id: "home-nakamura", surname: "Nakamura", district: "kokyo", address: "Uchibori-dori", members: [
    ["Shigeru", "A", "Gate warden", "otemon-gate", "Walk", "Observant", ["08:30", "17:00"], "Prefers walking"],
    ["Keiko", "A", "Archivist", "jinbocho-books", "Bicycle", "Curious", undefined, "Transit commuter"],
    pupil("Ren", "ochanomizu-school", "Walk", "Playful", "Transit commuter"),
  ] },
  { id: "home-ito", surname: "Ito", district: "kokyo", address: "Sakuradamon", members: [
    ["Masaru", "A", "Civic officer", "sakuradamon", "Walk", "Practical", undefined, "Prefers walking"],
    ["Fumiko", "A", "Accountant", "meiji-seimei-kan", "Walk", "Methodical", undefined, "Transit commuter"],
    ["Kazuo", "E", "Docent", "tokyo-international-forum", "Walk", "Sociable", undefined, "Transit commuter"],
  ] },
  { id: "home-watanabe", surname: "Watanabe", district: "kokyo", address: "Chiyoda 1-chome", members: [
    ["Takashi", "A", "Train conductor", "tokyo-station", "Bicycle", "Methodical", ["06:00", "14:30"], "Transit commuter"],
    ["Eri", "A", "Stagehand", "kabukiza", "Bus", "Inventive", ["10:00", "19:30"], "Transit commuter"],
    pupil("Mei", "ochanomizu-school", "Walk", "Curious", "Transit commuter"),
  ] },
  // Kanda & Ochanomizu
  { id: "home-tanaka", surname: "Tanaka", district: "kanda", address: "Kanda-Sudacho 1-chome", members: [
    ["Akira", "A", "Bookseller", "jinbocho-books", "Walk", "Curious", undefined, "Never drives"],
    ["Haruka", "A", "Teacher", "ochanomizu-school", "Walk", "Patient", ["07:45", "16:30"], "Transit commuter"],
    pupil("Sota", "ochanomizu-school", "Walk", "Playful", "Never drives"),
  ] },
  { id: "home-suzuki", surname: "Suzuki", district: "kanda", address: "Uchi-Kanda 2-chome", members: [
    ["Koji", "A", "Yakitori master", "kanda-izakaya", "Walk", "Sociable", ["16:00", "23:00"], "Never drives"],
    ["Ayako", "A", "Nurse", "nihonbashi-clinic", "Bicycle", "Patient", undefined, "Transit commuter"],
    ["Riku", "S", "Student", "ochanomizu-school", "Walk", "Inventive", undefined, "Bike lover"],
  ] },
  { id: "home-yamamoto", surname: "Yamamoto", district: "kanda", address: "Kanda-Jinbocho 2-chome", members: [
    ["Noboru", "E", "Retired printer", "jinbocho-books", "Walk", "Methodical", undefined, "Never drives"],
    ["Sachiko", "E", "Tea instructor", "ningyocho-sento", "Bus", "Sociable", undefined, "Transit commuter"],
    ["Yuta", "A", "Event producer", "tokyo-international-forum", "Bicycle", "Inventive", ["07:45", "17:00"], "Transit commuter"],
  ] },
  // Nihonbashi & Yaesu
  { id: "home-kato", surname: "Kato", district: "nihonbashi", address: "Nihonbashi-Muromachi 2-chome", members: [
    ["Shinji", "A", "Bank clerk", "mitsui-honkan", "Walk", "Methodical", undefined, "Never drives"],
    ["Megumi", "A", "Grocer", "yaesu-market", "Walk", "Sociable", ["07:30", "17:30"], "Prefers walking"],
    pupil("Hina", "ningyocho-school", "Walk", "Curious", "Never drives"),
  ] },
  { id: "home-yoshida", surname: "Yoshida", district: "nihonbashi", address: "Yaesu 1-chome", members: [
    ["Ryo", "A", "Shinkansen engineer", "tokyo-station", "Walk", "Practical", ["07:00", "16:00"], "Transit commuter"],
    ["Chika", "A", "Pharmacist", "nihonbashi-clinic", "Walk", "Observant", undefined, "Never drives"],
    pupil("Kaito", "ningyocho-school", "Walk", "Playful", "Transit commuter"),
  ] },
  { id: "home-yamada", surname: "Yamada", district: "nihonbashi", address: "Kyobashi 2-chome", members: [
    ["Taro", "A", "Wholesale merchant", "yaesu-market", "Bicycle", "Practical", undefined, "Bike lover"],
    ["Satomi", "A", "Sales advisor", "ginza-wako", "Walk", "Observant", ["10:00", "19:00"], "Transit commuter"],
    ["Hideo", "E", "Bridge historian", "mitsui-honkan", "Walk", "Curious", undefined, "Transit commuter"],
  ] },
  // Ginza & Higashi-Ginza
  { id: "home-sasaki", surname: "Sasaki", district: "ginza", address: "Ginza 4-chome", members: [
    ["Jun", "A", "Clock technician", "ginza-wako", "Walk", "Methodical", ["09:30", "18:30"], "Never drives"],
    ["Reina", "A", "Costume designer", "kabukiza", "Walk", "Inventive", ["10:30", "20:00"], "Never drives"],
    pupil("Yuna", "ningyocho-school", "Bus", "Playful", "Transit commuter"),
  ] },
  { id: "home-matsumoto", surname: "Matsumoto", district: "ginza", address: "Higashi-Ginza 4-chome", members: [
    ["Kazuki", "A", "Theatre manager", "kabukiza", "Walk", "Sociable", ["10:00", "21:00"], "Never drives"],
    ["Aya", "A", "Analyst", "mitsui-honkan", "Bus", "Methodical", ["07:45", "17:00"], "Transit commuter"],
    ["Mina", "S", "Arts student", "tokyo-international-forum", "Walk", "Curious", undefined, "Transit commuter"],
  ] },
  { id: "home-inoue", surname: "Inoue", district: "ginza", address: "Ginza 2-chome", members: [
    ["Goro", "A", "Ramen cook", "yurakucho-yokocho", "Walk", "Practical", ["11:00", "21:30"], "Never drives"],
    ["Tomoko", "A", "Civic clerk", "sakuradamon", "Bus", "Observant", ["07:45", "17:00"], "Transit commuter"],
    ["Yoshiko", "E", "Theatre patron", "kabukiza", "Walk", "Sociable", undefined, "Prefers walking"],
  ] },
  // Ningyocho & Kabutocho
  { id: "home-kimura", surname: "Kimura", district: "ningyocho", address: "Nihonbashi-Ningyocho 2-chome", members: [
    ["Futoshi", "A", "Sento keeper", "ningyocho-sento", "Walk", "Sociable", ["13:00", "22:30"], "Never drives"],
    ["Mayumi", "A", "Teacher", "ningyocho-school", "Walk", "Patient", ["07:45", "16:30"], "Prefers walking"],
    pupil("Kenshin", "ningyocho-school", "Walk", "Curious", "Never drives"),
  ] },
  { id: "home-hayashi", surname: "Hayashi", district: "ningyocho", address: "Nihonbashi-Kabutocho", members: [
    ["Makoto", "A", "Bond trader", "mitsui-honkan", "Walk", "Methodical", ["07:45", "17:00"], "Transit commuter"],
    ["Risa", "A", "Baker", "yaesu-market", "Bicycle", "Practical", ["07:00", "16:00"], "Bike lover"],
    pupil("Sakura", "ningyocho-school", "Walk", "Inventive", "Never drives"),
  ] },
  { id: "home-shimizu", surname: "Shimizu", district: "ningyocho", address: "Nihonbashi-Kayabacho 1-chome", members: [
    ["Osamu", "A", "Bus driver", "tokyo-station", "Bus", "Sociable", ["07:30", "17:00"], "Transit commuter"],
    ["Noriko", "A", "Clinic receptionist", "nihonbashi-clinic", "Walk", "Patient", undefined, "Transit commuter"],
    ["Tetsuo", "E", "Bathhouse regular", "ningyocho-sento", "Walk", "Observant", undefined, "Never drives"],
  ] },
];

const channels: Record<string, string> = {
  Walk: "Chome noticeboard", Bicycle: "Street corner board", Bus: "Toei bus display", Car: "Station taxi rank",
};
const lunchSpots: Record<string, string> = {
  kokyo: "kokyo-gaien", marunouchi: "hibiya-park", kanda: "jinbocho-books",
  nihonbashi: "yaesu-market", ginza: "yurakucho-yokocho", ningyocho: "yaesu-market",
};
const evenings = ["yurakucho-yokocho", "kanda-izakaya", "kabukiza", "ningyocho-sento"];
const afternoons = ["kokyo-gaien", "hibiya-park", "ningyocho-sento", "ginza-wako"];

const clock = (minute: number): string => {
  const m = ((minute % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
};
const slug = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const trip = (id: string, from: string, to: string, minute: number, mode: string, minutes: number, party?: string): Trip =>
  ({ id, from, to, departure: clock(minute), mode, minutes, channels: [channels[mode] ?? "Chome noticeboard"], ...(party && { party }) });

const defaultShift = (stage: Stage, index: number): [number, number] => {
  if (stage === "C") return [480 + (index % 3) * 5, 930 + (index % 2) * 10];
  if (stage === "S") return [525 + (index % 2) * 15, 1050];
  if (stage === "E") return [570 + (index % 3) * 10, 750 + (index % 2) * 15];
  return [460 + (index % 4) * 10, 1040 + (index % 3) * 15];
};
const travelMinutes = (mode: string, same: boolean): number => same ? 10 : mode === "Bicycle" ? 15 : mode === "Walk" ? 22 : 25;
const sideMode = (stage: Stage, mode: string, same: boolean): string =>
  same ? "Walk" : mode !== "Walk" ? mode : stage === "E" || stage === "C" ? "Bus" : "Bicycle";

interface Day { person: Person; stage: Stage; home: Household; place: string; mode: string; shift: [number, number] }

function group(id: string, name: string, parentId: string | null, color: string, groupType: string, description: string, dynamics: string): Team {
  return { ...teamFields(id, name, parentId, color), groupType, description, dynamics };
}

function districtRooms(district: Team, groups: Team[]): void {
  district.localRoomServers = true;
  district.networks = [{
    id: "tokyo-wire", name: "Chome wire", provider: "moltnet",
    server: {
      mode: "managed", listen: { bind: "127.0.0.1", port: 18886 },
      auth: { mode: "open", public_read: false }, store: { kind: "memory" },
      human_ingress: false, direct_messages: false,
    },
    rooms: groups.map((g) => ({ id: g.id, members: [g.id], visibility: "private", write_policy: "members" })),
  }];
}

/** Tokyo: six central districts, eighteen places and eighteen households on the real Tokyo map. */
export function tokyoSociety(): Society {
  const s: Society = {
    id: "tokyo", name: "Tokyo", projectType: "society", description: "",
    liveSession: { speed: 60, simSecondsPerTick: 20, publicTransport: { lines: cityTransitLineSpecs("tokyo") } },
    liveWeather: { mode: "climate", preset: "tokyo" },
    teams: [], people: [], relations: [], outdoorPlaces: [],
    polities: [{ id: "tokyo-metropolis", name: "Tokyo Metropolis" }],
    districts: tokyoDistricts.map(({ id, name }) => ({ id, name, polityId: "tokyo-metropolis" })),
    prompt: "# Tokyo\n\nSix central districts of Tokyo: Kokyo, Marunouchi, Kanda, Nihonbashi, Ginza and Ningyocho. " +
      "Residents belong to a household and a daytime place. Use private local rooms for those memberships.\n",
  };
  for (const d of tokyoDistricts)
    s.teams.push(group(d.id, d.name, null, "blue", "Circle", d.description + " Streets along " + d.streets + ".",
      "Neighbors share the avenues, alleys and stations of this ward."));
  for (const place of tokyoPlaces) {
    if (place.outdoor) s.outdoorPlaces?.push({ id: place.id, name: place.name, kind: "park", district: place.district, affordances: structuredClone(place.affordances) });
    else s.teams.push({
      ...group(place.id, place.name, place.district, place.school ? "green" : "coral", "Organization", place.description,
        place.school ? "Pupils and teachers coordinate the school day." : "Colleagues share updates and run the workplace."),
      mapSymbol: place.school ? "school" : "office", ...(!place.school && { buildingUse: place.use }), cityDistrict: place.district,
      affordances: structuredClone(place.affordances),
    });
  }
  const days: Day[] = [];
  for (const home of households) {
    s.teams.push(group(home.id, home.surname + " household", home.district, "gold", "Household",
      "A family of " + home.members.length + " in " + home.address + ".", "Family members share daily plans and neighborhood news."));
    const members: Day[] = home.members.map(([given, stage, role, place, mode, trait, shift, travelTrait], m) => {
      const name = given + " " + home.surname, site = tokyoPlace(place), child = stage === "C";
      const person: Person = {
        id: slug(name), name, role, householdRole: child ? "child" : "adult", teamIds: [home.id, place], tools: [],
        traits: travelTrait ? [trait, travelTrait] : [trait],
        story: name + " lives in " + home.address + " and " + (child ? "attends " + site.name : "works as " + role.toLowerCase() + " at " + site.name) + ".",
        goal: "Keep daily routines on time across central Tokyo.",
        instructions: "Use your household room for family matters and your " + site.name + " room for daytime matters.",
        runtime: { name: "picoclaw" },
      };
      return { person, stage, home, place, mode, shift: shift ? [minuteOf(shift[0]), minuteOf(shift[1])] : defaultShift(stage, days.length + m) };
    });
    const head = members.find((d) => d.stage === "A") ?? members[0];
    if (head) for (const d of members) if (d !== head)
      s.relations.push({ id: "tie-" + head.person.id + "-" + d.person.id, from: head.person.id, to: d.person.id,
        type: d.stage === "C" ? "Cares for" : "Is family of", note: "Members of the " + home.surname + " household." });
    days.push(...members);
  }
  households.forEach((home, h) => {
    const members = days.filter((d) => d.home === home);
    const going = h % 2 ? members.filter((d) => d.stage === "A" && d.shift[1] <= 1110) : [];
    const venue = evenings[Math.floor(h / 2) % evenings.length] ?? "yurakucho-yokocho";
    for (const day of members) {
      const idx = days.indexOf(day), same = (id: string) => tokyoPlace(id).district === home.district;
      const [start, end] = day.shift;
      const trips = [trip("out", home.id, day.place, start, day.mode, travelMinutes(day.mode, same(day.place)))];
      const lunch = lunchSpots[tokyoPlace(day.place).district];
      if (day.stage === "A" && lunch && idx % 3 === 0 && start <= 720 && end >= 840)
        trips.push(trip("lunch", day.place, lunch, 740, "Walk", 10), trip("back-from-lunch", lunch, day.place, 790, "Walk", 10));
      trips.push(trip("back", day.place, home.id, end, day.mode, travelMinutes(day.mode, same(day.place))));
      if (day.stage === "E" && end <= 900 && idx % 2 === 0) {
        const spot = afternoons[idx % afternoons.length] ?? "kokyo-gaien", there = sideMode(day.stage, day.mode, same(spot));
        trips.push(trip("afternoon-out", home.id, spot, 870, there, travelMinutes(there, same(spot))),
          trip("afternoon-home", spot, home.id, 975, there, travelMinutes(there, same(spot))));
      }
      if (going.includes(day)) {
        const there = same(venue) ? "Walk" : "Bus", party = going.length > 1 ? home.id + "-evening" : undefined;
        trips.push(trip("evening-out", home.id, venue, 1200 + (h % 3) * 10, there, travelMinutes(there, same(venue)), party),
          trip("evening-home", venue, home.id, 1340, there, travelMinutes(there, same(venue)), party));
      }
      day.person.trips = trips;
    }
  });
  s.people = days.map((d) => d.person);
  for (const district of s.teams.filter((t) => !t.parentId))
    districtRooms(district, s.teams.filter((t) => t.parentId === district.id));
  s.description = s.people.length + " residents in " + households.length + " households across Marunouchi, Nihonbashi, Ginza, " +
    "Kanda, Ningyocho and Kokyo. Follow commutes, school runs, konbini stops and yokocho evenings.";
  applyBlueprint(s, s, "tokyo");
  s.population = "population/tokyo-chiyoda-chuo";
  return s;
}
