// OSM contributors (ODbL), PBMP / P-LOD (CC BY) and the factual observations listed in
// docs/cities/ancient-street-kit.md. Offsets are reconstructions, not surveyed coordinates.
import { cityById } from "./city-registry.ts";
import type { CityMap } from "./city-map-data.ts";
import { waySidewalkKerbs } from "./city-map-way-width.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import type { KerbLine, StreetRecord, StreetSurvey } from "./ancient-street-sites.ts";

const stabia = "Via Stabiana", abundance = "Via dell'Abbondanza", augustali = "Via degli Augustali";
const lupanare = "Vicolo del Lupanare", foro = "Via del Foro", terme = "Via delle Terme";
const D = "Rocchio 2020 D", C = "Rocchio 2020 C";

// Baked OSM-to-P-LOD citywide affine (86 Fiorelli pairs, RMSE 1.22 m; see city-map-bake-pompeii-geo.ts).
export function osmToPlodPoint([x, z]: Point2): Point2 {
  return [
    1.0003935072 * x - 0.0015080701 * z - 0.0243154060,
    0.0021296539 * x + 0.9994665893 * z + 1.8800364565,
  ];
}

function records(): StreetRecord[] {
  const { projection } = cityById("pompeii");
  const crossing = (source: string, street: string, anchor: string, toward: StreetRecord["toward"], along: number,
    count: 1 | 2 | 3 | 4, status: StreetRecord["status"] = "reconstructed"): StreetRecord =>
    ({ source, kind: "crossing", street, anchor, toward, along, across: 0, count, height: .35, status });
  const atOsm = (lat: number, lon: number): Point2 => osmToPlodPoint(projection.point([lat, lon]));
  const atPlod = (lat: number, lon: number): Point2 => projection.point([lat, lon]);
  // IDs in scripts/pompeii-sources/street-furniture-*.json. Their status describes the
  // feature. It does not imply a surveyed position or arm on the 79 CE carriageway.
  const listed = (id: string, record: StreetRecord, status: StreetRecord["status"] = "excavated"): StreetRecord =>
    ({ ...record, catalogue: { id, status } });
  const row = (id: string, node: number, street: string, anchor: string, toward: StreetRecord["toward"], count: 1 | 2 | 3, height = .35) =>
    listed(id, { ...crossing("OSM node " + node, street, anchor, toward, 0, count, "guessed"), height },
      id === "ss-marina-gallo" ? "reconstructed" : "excavated");
  const fixture = (id: string, kind: "tower" | "drain" | "large-lacus", lat: number, lon: number,
    street: string, toward: StreetRecord["toward"], kerb: 1 | -1 | undefined, along = 0, height?: number, across?: number): StreetRecord =>
    listed(id, { source: id, kind, street, anchor: atOsm(lat, lon), toward, ...(kerb !== undefined && { kerb }), along, height,
      across: across ?? (kerb ?? 0) * (kind === "drain" ? .09 : .55), status: "guessed" });
  const fountain = (id: string, node: number, lat: number, lon: number, street: string, toward: StreetRecord["toward"],
    kerb: 1 | -1 | undefined, across?: number) =>
    listed(id, { source: "OSM node " + node, street, kind: "large-lacus", anchor: atOsm(lat, lon), toward,
      ...(kerb !== undefined && { kerb }), along: 0, across: across ?? (kerb ?? 0) * .45, status: "reconstructed" });
  return [
    row("ss-abbondanza-eumachia", 316434228, abundance, "Vicolo di Eumachia", "east", 3),
    row("ss-abbondanza-maschera", 316434233, abundance, "Vicolo della Maschera", "east", 3),
    row("ss-abbondanza-lupanare", 305070714, abundance, lupanare, "east", 3),
    row("ss-terme-tragic-poet", 316434143, terme, "Vicolo della Fullonica", "east", 3),
    row("ss-terme-consolare", 305071002, terme, "Via Consolare", "east", 3),
    row("ss-terme-farmacista", 318029330, terme, "Vicolo del Farmacista", "east", 2),
    row("ss-fortuna-fauno", 316434134, "Via della Fortuna", "Vicolo del Fauno", "east", 3),
    row("ss-fortuna-labirinto", 316434110, "Via della Fortuna", "Vicolo del Labirinto", "east", 3),
    row("ss-augustali-storto", 316434216, augustali, "Vicolo Storto", "east", 2, .32),
    row("ss-lupanare-balcone", 316434252, lupanare, "Vicolo del Balcone Pensile", "south", 1, .3),
    row("ss-lupanare-scheletri", 305071274, lupanare, "Vicolo degli Scheletri", "south", 1, .3),
    row("ss-consolare-modesto", 316434179, "Via Consolare", "Vicolo di Modesto", "north", 2),
    row("ss-consolare-mercurio", 318027893, "Via Consolare", "Vicolo di Mercurio", "north", 3),
    row("ss-consolare-narciso", 316434184, "Via Consolare", "Vicolo di Narciso", "north", 3),
    row("ss-soprastanti-terme", 318029550, "Vicolo dei Soprastanti", "Vicolo delle Terme", "west", 1, .3),
    row("ss-soprastanti-gallo", 316435912, "Vicolo dei Soprastanti", "Vicolo del Gallo", "east", 1, .3),
    row("ss-storto-panettiere", 316434735, "Vicolo Storto", "Vicolo del Panettiere", "north", 1, .3),
    row("ss-teatri-iside", 305071277, "Via dei Teatri", "Via del Tempio d'Iside", "south", 2),
    row("ss-marina-gallo", 322076394, "Via Marina", "Vicolo del Gigante", "east", 2),
    crossing(D, abundance, stabia, "east", 4.5, 3),
    crossing(D, stabia, abundance, "north", 4.5, 3),
    listed("ss-abbondanza-stabiana", crossing(D, stabia, abundance, "south", 5, 4)),
    listed("ss-stabiana-augustali", crossing(C, stabia, augustali, "north", 5, 3)),
    crossing(C, stabia, augustali, "south", 5, 3),
    crossing(C, augustali, stabia, "west", 4.4, 1),
    crossing(C, "Vicolo degli Augustali", stabia, "east", 4.4, 1),
    listed("ss-augustali-lupanare", { ...crossing("Rocchio 2020 B, OSM node 305071218", augustali, lupanare, "west", 0, 2), height: .32 }),
    crossing("Rocchio 2020, ch. 4, Mercurio", "Via della Fortuna", foro, "east", 5, 4),
    listed("ss-terme-fortuna-w", crossing("Rocchio 2020, ch. 4, Mercurio", terme, foro, "west", 5, 3)),
    crossing("Poehler and Crowther 2018, p. 591", abundance, foro, "east", 9, 3, "guessed"),
    listed("fountain-abbondanza-stabiana", { source: D, kind: "lacus", street: abundance, anchor: stabia, toward: "east",
      along: 3.1, across: .39, kerb: 1, status: "reconstructed" }),
    listed("wt-09-stabiana-abbondanza", { source: D, kind: "tower", height: 6, street: abundance, anchor: stabia, toward: "east",
      along: 4.54, across: .72, kerb: 1, status: "reconstructed" }),
    { source: "Jashemski J59f0343", kind: "drain", street: stabia, anchor: abundance, toward: "south",
      along: 4.4, across: .09, kerb: 1, status: "reconstructed" },
    listed("wt-08-stabiana-augustali", { source: C, kind: "tower", height: 6, street: stabia, anchor: augustali, toward: "north",
      along: 3.36, across: -.56, kerb: -1, status: "reconstructed" }),
    listed("fountain-osm-318622964", { source: C + ", OSM node 318622964", kind: "small-lacus", street: stabia, anchor: augustali, toward: "south",
      along: 6.2, across: -.22, kerb: -1, status: "reconstructed" }),
    fixture("drain-abbondanza-kerb-1", "drain", 40.74928, 14.48595, abundance, "east", -1),
    fixture("drain-terme-kerb-tragic", "drain", 40.75053, 14.48384, terme, "east", -1),
    // South kerb outlet on Via delle Terme fronting Forum Baths (VII.5.2, P-LOD frame).
    listed("drain-forum-baths-outlet", { source: "urn:p-lod:id:r7-i5-p2", kind: "drain", street: terme,
      anchor: atPlod(40.750587, 14.484096), toward: "east", along: 0, across: .09, kerb: 1, status: "reconstructed" }, "reconstructed"),
    listed("ss-mercurio-fullonica", { source: "ss-mercurio-fullonica", kind: "crossing", height: .35, count: 3, street: "Via di Mercurio",
      anchor: atOsm(40.75108, 14.48395), toward: "north", along: 0, across: 0, status: "guessed" }),
    fixture("drain-stabian-baths-outlet", "drain", 40.75015, 14.48785, stabia, "south", 1),
    fixture("wt-06-consolare-terme", "tower", 40.75045, 14.48333, "Via Consolare", "north", 1, -1.4, 5.8),
    fixture("wt-07-terme-foro", "tower", 40.75074, 14.48425, "Via della Fortuna", "east", -1, 1.0, 6),
    fixture("wt-10-abbondanza-forum", "tower", 40.74885, 14.48535, "Via delle Scuole", "south", undefined, -1.4, 5.5, 0.2),
    fixture("fountain-via-forno-modesto", "large-lacus", 40.75042, 14.48335, "Via Consolare", "north", -1, 0, undefined, -.45),
    fixture("fountain-via-terme-fortuna", "large-lacus", 40.750746, 14.484237, "Via della Fortuna", "east", -1, 0, undefined, -.45),
    fixture("fountain-abbondanza-eumachia", "large-lacus", 40.74931, 14.48607, "Vicolo di Eumachia", "south", 1, 0, undefined, .45),
    fountain("fountain-abbondanza-lupanare", 2029605937, 40.74959, 14.487161, abundance, "east", -1),
    fountain("fountain-osm-318028790", 318028790, 40.750467, 14.483309, "Via Consolare", "north", 1),
    fountain("fountain-osm-11082597289", 11082597289, 40.748967, 14.483624, "Vicolo del Gallo", "east", undefined, -.9),
    fountain("fountain-osm-318033591", 318033591, 40.748823, 14.485363, "Via delle Scuole", "south", undefined, 0),
    fountain("fountain-osm-8929076317", 8929076317, 40.750401, 14.48557, augustali, "east", -1),
    // Eastern Via dell'Abbondanza pilot corridor (I.4 to I.13 / IX.1 to II.1): excavated crossings, fountains and water towers.
    listed("ss-abbondanza-citarista", { source: "OSM node 316434253", kind: "crossing", street: abundance,
      anchor: atOsm(40.750261, 14.488776), toward: "east", along: 0, across: 0, count: 3, height: .35, status: "guessed" }),
    listed("ss-abbondanza-paquius", { source: "OSM node 305071055", kind: "crossing", street: abundance,
      anchor: atOsm(40.750546, 14.489412), toward: "east", along: 0, across: 0, count: 3, height: .35, status: "guessed" }),
    listed("ss-abbondanza-i8-i9", { source: "OSM Via dell'Abbondanza; Poehler 2017", kind: "crossing", street: abundance,
      anchor: atOsm(40.7509, 14.49022), toward: "east", along: 0, across: 0, count: 3, height: .35, status: "guessed" }),
    listed("ss-abbondanza-i12", { source: "OSM Via dell'Abbondanza; Poehler 2017", kind: "crossing", street: abundance,
      anchor: atOsm(40.75126, 14.49105), toward: "east", along: 0, across: 0, count: 3, height: .35, status: "guessed" }),
    listed("ss-abbondanza-nocera", { source: "OSM Via dell'Abbondanza; Poehler 2017", kind: "crossing", street: abundance,
      anchor: atOsm(40.7521, 14.49295), toward: "east", along: 0, across: 0, count: 3, height: .35, status: "guessed" }),
    fountain("fountain-osm-318033598", 318033598, 40.750571, 14.489369, abundance, "east", -1),
    fountain("fountain-osm-318033917", 318033917, 40.750937, 14.490247, abundance, "east", -1),
    fountain("fountain-osm-318033918", 318033918, 40.751275, 14.491046, abundance, "east", -1),
    fountain("fountain-via-nocera-abbondanza", 318032173, 40.752126, 14.492956, abundance, "east", -1),
    fixture("wt-11-abbondanza-e", "tower", 40.75056, 14.48938, abundance, "east", 1, 0, 5.8),
    fixture("wt-12-abbondanza-nocera", "tower", 40.75212, 14.49295, abundance, "east", 1, 0, 5.5),
  ];
}

// A kerb way supports the street's reconstruction when the median distance
// of its surveyed vertices to that carriageway is at most 6 m. The references
// describe the street, not the precise span or joints of an individual block.
function edge(ways: number[], kerbWays: number[] = []) {
  return { source: "OSM way " + ways.join("/"), status: "reconstructed" as const,
    references: kerbWays.map(way => "kerb-osm-way-" + way) };
}
const district = new Map([
  ["Vicolo della Fullonica", edge([735025750], [1193903547])],
  ["Vicolo del Gigante", edge([27783557], [1193903550])],
  [foro, edge([28778151], [1193903553])],
  ["Vicolo del Balcone Pensile", edge([28777967], [1193903589, 1193903590])],
  ["Via del Tempio d'Iside", edge([192398222], [1193903600])],
  ["Vicolo delle Pareti Rosse", edge([28777948], [1360681018])],
  ["Vicolo dei Soprastanti", edge([192682742], [1193903549, 1193903551, 1193903552])],
  ["Vicolo Storto", edge([28777896])],
  [abundance, edge([192397270], [1193903591, 1193903592, 1193903593, 1193903602, 1193903603, 1193903604, 1193903606])],
  [stabia, edge([27783488], [1193903576, 1193903577, 1193903578])],
  [augustali, edge([192682739], [1193903554, 1193903555, 1193903556, 1193903557, 1193903573, 1193903575])],
  [lupanare, edge([27783566, 240573972])],
  [terme, edge([27783527], [1193903544, 1193903572])],
  ["Via della Fortuna", edge([192721901], [1193903558, 1193903559, 1193903561])],
  ["Via di Mercurio", edge([27783567, 192721907, 192721909], [1193903540])],
  ["Vicolo degli Augustali", edge([28976749], [1193903579])],
  ["Vicolo di Eumachia", edge([192697398], [1193903605])],
  ["Vicolo delle Terme", edge([28930564])],
  ["Via Consolare", edge([28894091], [1193903567, 1193903571])],
  ["Vicolo del Gallo", edge([28778056])],
  ["Vicolo di Modesto", edge([28777888, 28976031], [1193903545])],
]);
const kerbs: StreetSurvey["kerbs"] = (street, x, z) => {
  if (street === abundance && x >= -225 && x <= 200 && z >= -75 && z <= 141) return district.get(abundance);
  if (x < -225 || x > -7 || z < -12 || z > 141) return;
  return district.get(street);
};

// OSM barrier=kerb ways 1193903553 and 1193903600 on pedestrian streets.
// Rebase each polyline at the common street node in the baked map. Do not
// fabricate a continuous sidewalk or a matching kerb on the opposite side.
function lines(map: CityMap): KerbLine[] {
  const { projection } = cityById("pompeii");
  const surveyed = (street: string, junction: Point2, vertices: Point2[]): KerbLine[] => {
    const [x, z] = projection.point(junction);
    const ways = map.ways.filter(way => way.name === street);
    if (ways.some(way => waySidewalkKerbs(way).some(Boolean))) return [];
    const distance = (p: Point2) => Math.hypot(p[0] - x, p[1] - z);
    const start = ways.flatMap(way => way.points).sort((a, b) => distance(a) - distance(b))[0];
    if (!start || distance(start) > 2.5) return [];
    return [{ street, points: vertices.map(ll => {
      const [u, v] = projection.point(ll);
      return [u + start[0] - x, v + start[1] - z];
    }) }];
  };
  return [
    ...surveyed(foro, [40.7507113, 14.4842367], [
      [40.7506157, 14.4843592], [40.7506094, 14.4843623], [40.7505362, 14.4843977],
      [40.7504396, 14.484443], [40.7503772, 14.4844723], [40.7503392, 14.4844908],
      [40.7503406, 14.4844968], [40.7503141, 14.4845098], [40.7502427, 14.4845413],
      [40.7501866, 14.484565], [40.7501813, 14.4845686],
    ]),
    ...surveyed("Via del Tempio d'Iside", [40.7490105, 14.4875642], [
      [40.7493165, 14.488347], [40.7493247, 14.4883389], [40.7491778, 14.4880292], [40.7490408, 14.487714],
    ]),
  ];
}

export const pompeiiStreetData = { records, gauge: 1.35, kerbs, lines };
