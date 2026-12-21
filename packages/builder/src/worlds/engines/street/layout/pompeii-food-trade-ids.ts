// Parcels that belong to the food-trade lane (bakeries, bars, inns, brothels), by P-LOD id. The work and leisure
// lane never furnishes them as workshops, even when its trade table or its generic rule would match.
// Sources: scripts/pompeii-sources/shops-bakeries.json and shops-thermopolia.json (P-LOD CC BY, Wikidata CC0,
// OSM ODbL; ids from plod_id, or from the address when the record has none), the food places of the society
// (src/simulation/cities/pompeii-places.ts), and two food-lane domus hybrids with mills (r6-i13-p6, r7-i4-p29).
// pompeii-work-leisure-r3.test.ts re-reads the JSON files and fails if any listed parcel is missing here.
export const POMPEII_FOOD_TRADE_PIDS: ReadonlySet<string> = new Set([
  "r1-i1-p1", "r1-i1-p2", "r1-i1-p9", "r1-i2-p1", "r1-i2-p8", "r1-i2-p11", "r1-i2-p13", "r1-i2-p14",
  "r1-i2-p17", "r1-i2-p18", "r1-i2-p20", "r1-i2-p21", "r1-i2-p29", "r1-i3-p2", "r1-i3-p11", "r1-i3-p22",
  "r1-i3-p27", "r1-i3-p28", "r1-i4-p3", "r1-i4-p11", "r1-i4-p13", "r1-i4-p27", "r1-i7-p8", "r1-i7-p14",
  "r1-i8-p7", "r1-i8-p8", "r1-i8-p9", "r1-i9-p4", "r1-i10-p13", "r1-i11-p1", "r1-i11-p11", "r1-i12-p2",
  "r1-i12-p3", "r1-i12-p5", "r1-i13-p16", "r1-i14-p15", "r2-i1-p1", "r2-i1-p6", "r2-i2-p1", "r2-i2-p3",
  "r2-i3-p5", "r2-i4-p7", "r2-i8-p2", "r3-i6-p1", "r3-i6-p6", "r3-i10-p6", "r3-i11-p1", "r5-i1-p1",
  "r5-i1-p13", "r5-i2-p3", "r5-i2-p13", "r5-i2-p19", "r5-i3-p8", "r5-i4-p7", "r6-i1-p2", "r6-i1-p5",
  "r6-i1-p17", "r6-i2-p1", "r6-i2-p6", "r6-i3-p3", "r6-i3-p20", "r6-i4-p8", "r6-i5-p15", "r6-i6-p4",
  "r6-i6-p17", "r6-i6-p21", "r6-i8-p8", "r6-i8-p9", "r6-i10-p1", "r6-i10-p3", "r6-i13-p6", "r6-i13-p17",
  "r6-i14-p1", "r6-i14-p32", "r6-i14-p44", "r6-i15-p16", "r6-i16-p2", "r6-i16-p12", "r6-i16-p40", "r6-i17-p4",
  "r7-i1-p32", "r7-i1-p36", "r7-i1-p39", "r7-i1-p45", "r7-i2-p3", "r7-i2-p20", "r7-i2-p22", "r7-i2-p33",
  "r7-i2-p44", "r7-i3-p1", "r7-i3-p9", "r7-i3-p26", "r7-i4-p4", "r7-i4-p16", "r7-i4-p29", "r7-i5-p14",
  "r7-i5-p17", "r7-i6-p20", "r7-i6-p23", "r7-i6-p34", "r7-i7-p9", "r7-i7-p18", "r7-i9-p22", "r7-i9-p33",
  "r7-i9-p57", "r7-i11-p1", "r7-i11-p11", "r7-i11-p13", "r7-i12-p11", "r7-i12-p13", "r7-i12-p15", "r7-i12-p18",
  "r7-i12-p34", "r7-i13-p20", "r7-i13-p24", "r7-i15-p5", "r7-i15-p10", "r7-i16-p7", "r7-i16-p9", "r8-i3-p15",
  "r8-i4-p27", "r8-i5-p20", "r9-i1-p3", "r9-i1-p6", "r9-i1-p8", "r9-i1-p13", "r9-i1-p15", "r9-i2-p25",
  "r9-i3-p12", "r9-i3-p13", "r9-i7-p13", "r9-i7-p23", "r9-i7-p24", "r9-i7-p25", "r9-i7-p26", "r9-i9-p1",
  "r9-i11-p2", "r9-i12-p7", "r9-i14-p1",
]);
