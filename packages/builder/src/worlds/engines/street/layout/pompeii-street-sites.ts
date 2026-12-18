// OSM contributors (ODbL), PBMP / P-LOD (CC BY) and the factual observations listed in
// docs/cities/ancient-street-kit.md. Offsets are reconstructions, not surveyed coordinates.
import type { CityMap } from "./city-map-data.ts";
import { cityById } from "./city-registry.ts";
import { locateStreetSite, type StreetRecord, type StreetSurvey } from "./ancient-street-sites.ts";

const stabia = "Via Stabiana", abundance = "Via dell'Abbondanza", augustali = "Via degli Augustali";
const lupanare = "Vicolo del Lupanare", foro = "Via del Foro", terme = "Via delle Terme";
const D = "Rocchio 2020 D", C = "Rocchio 2020 C";
const cache = new WeakMap<CityMap, StreetSurvey>();

function records(): StreetRecord[] {
  const { projection } = cityById("pompeii");
  const crossing = (source: string, street: string, anchor: string, toward: StreetRecord["toward"], along: number,
    count: 1 | 2 | 3 | 4, status: StreetRecord["status"] = "reconstructed"): StreetRecord =>
    ({ source, kind: "crossing", street, anchor, toward, along, across: 0, count, status });
  const fountain = (id: number, lat: number, lon: number, street: string, toward: StreetRecord["toward"], kerb: 1 | -1): StreetRecord =>
    ({ source: "OSM node " + id, street, kind: "lacus", anchor: projection.point([lat, lon]), toward, kerb,
      along: 0, across: kerb * .45, status: "reconstructed" });
  // The source catalogue supplies the counts. OSM identifies a junction only.
  const row = (node: number, street: string, anchor: string, toward: StreetRecord["toward"], count: 1 | 2 | 3) =>
    crossing("OSM node " + node + ", Poehler 2017", street, anchor, toward, 0, count, "guessed");
  const fixture = (source: string, kind: "tower" | "drain" | "lacus", lat: number, lon: number,
    street: string, toward: StreetRecord["toward"], kerb: 1 | -1, along = 0): StreetRecord =>
    ({ source, kind, street, anchor: projection.point([lat, lon]), toward, kerb, along,
      across: kerb * (kind === "drain" ? .09 : .55), status: "guessed" });
  return [
    row(316434228, abundance, "Vicolo di Eumachia", "east", 3),
    row(316434233, abundance, "Vicolo della Maschera", "east", 3),
    row(305070714, abundance, lupanare, "east", 3),
    row(316434143, terme, "Vicolo della Fullonica", "east", 3),
    row(305071002, terme, "Via Consolare", "east", 3),
    row(318029330, terme, "Vicolo del Farmacista", "east", 2),
    row(316434134, "Via della Fortuna", "Vicolo del Fauno", "east", 3),
    row(316434110, "Via della Fortuna", "Vicolo del Labirinto", "east", 3),
    row(316434216, augustali, "Vicolo Storto", "east", 2),
    row(316434252, lupanare, "Vicolo del Balcone Pensile", "south", 1),
    row(305071274, lupanare, "Vicolo degli Scheletri", "south", 1),
    row(316434179, "Via Consolare", "Vicolo di Modesto", "north", 2),
    row(318027893, "Via Consolare", "Vicolo di Mercurio", "north", 3),
    row(316434184, "Via Consolare", "Vicolo di Narciso", "north", 3),
    row(318029550, "Vicolo dei Soprastanti", "Vicolo delle Terme", "west", 1),
    row(316435912, "Vicolo dei Soprastanti", "Vicolo del Gallo", "east", 1),
    row(316434735, "Vicolo Storto", "Vicolo del Panettiere", "north", 1),
    row(305071277, "Via dei Teatri", "Via del Tempio d'Iside", "south", 2),
    crossing(D, abundance, stabia, "east", 4.5, 3),
    crossing(D, stabia, abundance, "north", 4.5, 3),
    crossing(D, stabia, abundance, "south", 5, 4),
    crossing(C, stabia, augustali, "north", 5, 3),
    crossing(C, stabia, augustali, "south", 5, 3),
    crossing(C, augustali, stabia, "west", 4.4, 1),
    crossing(C, "Vicolo degli Augustali", stabia, "east", 4.4, 1),
    crossing("Rocchio 2020 B, OSM node 305071218", augustali, lupanare, "west", 0, 2, "reconstructed"),
    crossing("Rocchio 2020, ch. 4, Mercurio", "Via della Fortuna", foro, "east", 5, 4),
    crossing("Rocchio 2020, ch. 4, Mercurio", terme, foro, "west", 5, 3),
    crossing("Poehler and Crowther 2018, p. 591", abundance, foro, "east", 9, 3, "guessed"),
    { source: D, kind: "lacus", street: abundance, anchor: stabia, toward: "east",
      along: 3.1, across: .39, kerb: 1, status: "reconstructed" },
    { source: D, kind: "tower", street: abundance, anchor: stabia, toward: "east",
      along: 4.54, across: .72, kerb: 1, status: "reconstructed" },
    { source: "Jashemski J59f0343", kind: "drain", street: stabia, anchor: abundance, toward: "south",
      along: 4.4, across: .09, kerb: 1, status: "reconstructed" },
    { source: C, kind: "tower", street: stabia, anchor: augustali, toward: "north",
      along: 3.36, across: -.56, kerb: -1, status: "reconstructed" },
    { source: C + ", OSM node 318622964", kind: "small-lacus", street: stabia, anchor: augustali, toward: "south",
      along: 6.2, across: .22, kerb: 1, status: "reconstructed" },
    fixture("drain-abbondanza-kerb-1", "drain", 40.74928, 14.48595, abundance, "east", -1),
    fixture("drain-terme-kerb-tragic", "drain", 40.75053, 14.48384, terme, "east", -1),
    { source: "drain-forum-baths-outlet", kind: "drain", street: terme, anchor: "Vicolo della Fullonica",
      toward: "east", along: 7, across: .09, kerb: 1, status: "guessed" },
    { source: "ss-mercurio-fullonica", kind: "crossing", count: 3, street: "Via di Mercurio",
      anchor: projection.point([40.75108, 14.48395]), toward: "north", along: 0, across: 0, status: "guessed" },
    fixture("drain-stabian-baths-outlet", "drain", 40.75015, 14.48785, stabia, "south", 1),
    fixture("wt-06-consolare-terme", "tower", 40.75045, 14.48333, "Via Consolare", "north", 1, -3),
    fixture("wt-07-terme-foro", "tower", 40.75074, 14.48425, terme, "east", -1, -2.7),
    fixture("wt-10-abbondanza-forum", "tower", 40.74885, 14.48535, "Via delle Scuole", "south", -1),
    fixture("fountain-via-terme-fortuna", "lacus", 40.750746, 14.484237, terme, "east", -1),
    fixture("fountain-abbondanza-eumachia", "lacus", 40.74931, 14.48607, abundance, "east", -1, -2.6),
    fountain(2029605937, 40.7495895, 14.4871614, abundance, "east", -1),
    fountain(318028790, 40.7504671, 14.4833092, "Via Consolare", "north", 1),
    fountain(11082597289, 40.7489668, 14.4836236, "Vicolo del Gallo", "east", 1),
    fountain(318033591, 40.7488234, 14.4853632, "Via delle Scuole", "south", -1),
    fountain(8929076317, 40.7504011, 14.4855698, augustali, "east", -1),
  ];
}

const district = new Map<string, number[]>([
  ["Vicolo dei Soprastanti", [192682742]], ["Vicolo Storto", [28777896]],
  [abundance, [192397270]], [stabia, [27783488]], [augustali, [192682739]], [lupanare, [27783566, 240573972]],
  [terme, [27783527]], ["Via della Fortuna", [192721901]], ["Via di Mercurio", [27783567, 192721907, 192721909]],
  ["Vicolo degli Augustali", [28976749]], ["Vicolo di Eumachia", [192697398]], ["Vicolo delle Terme", [28930564]],
  ["Via Consolare", [28894091]], ["Vicolo del Gallo", [28778056]], ["Vicolo di Modesto", [28777888, 28976031]],
]);
const kerbs: StreetSurvey["kerbs"] = (street, x, z) => {
  const ways = district.get(street);
  if (!ways || x < -225 || x > -7 || z < -12 || z > 141) return;
  return { source: "OSM way " + ways.join("/"), status: "reconstructed" };
};

export function streetSurvey(map: CityMap): StreetSurvey | undefined {
  if (map.city !== "pompeii") return undefined;
  let survey = cache.get(map);
  if (!survey) {
    const sites = records().flatMap(record => locateStreetSite(map, record) ?? []);
    survey = { sites, gauge: 1.35, kerbs };
    cache.set(map, survey);
  }
  return survey;
}
