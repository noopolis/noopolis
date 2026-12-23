// The open ground between the blocks of the AD 320 Esquiline: the lanes that lead into it, the last reach of the Republican
// wall and the areas whose left-over ground is parcelled out (city-map-bake-rome-infill.ts). Points are scene units.
import type { P } from "./city-map-geometry.ts";

/** Lanes through ground no plate gives a street for; reconstructed and unnamed. A footway is a garden path. */
export const INFILL_LANES: readonly { kind: "street" | "footway"; widthM: number; points: readonly P[] }[] = [
  // Over the Oppian between the Baths of Trajan and the Sette Sale, down to the lane of the Iseum.
  { kind: "street", widthM: 4.5, points: [[436.3, -6.9], [436.8, 14.5], [469, 15.4], [469, 74.5], [488.2, 74.5]] },
  { kind: "footway", widthM: 3, points: [[469, 15.4], [469, -137]] },
  // Through the gap in the Republican wall between the lane of the Sette Sale and the Via Merulana.
  { kind: "street", widthM: 4.5, points: [[513.6, -3.5], [545, 0], [578, 9], [601.7, 12.6]] },
  // Behind the houses of the Via Tiburtina, along the arches of the Aqua Iulia.
  { kind: "footway", widthM: 3, points: [[620.6, -137.7], [645.2, -136.2], [691.6, -129], [726.4, -141.2], [735.6, -140], [755.4, -162.3], [778.3, -181.9]] },
  // Into the blocks north of the Via Labicana and of the valley road.
  { kind: "footway", widthM: 3, points: [[794.6, -72.2], [826.9, -64.5], [859.3, -45.3]] },
  { kind: "footway", widthM: 3, points: [[947, 73.6], [937.5, 63.8], [903.6, 56.5], [865.2, 50.6], [844.6, 41.7]] },
];

/** The Republican wall south of the hall of Maecenas (Lanciani Tavole 23 and 30), broken where a lane goes through. */
export const SERVIAN_WALL_OPPIAN_LINE: readonly P[] = [[545.3, -26.6], [540.4, -17.6], [534.8, -10.6], [533.4, -3.7], [532.1, 3.3], [529.8, 11.4], [527.6, 19.3]];
export const SERVIAN_WALL_OPPIAN_GAP: P = [532.8, -1.4];

/** Where the left-over ground is parcelled out: the Subura, the Oppian, the Cispian and the plateau up to the city wall. */
export const INFILL_AREAS: readonly (readonly P[])[] = [
  [[102, -238], [283, -275], [480, -278], [849, -250], [860, -238], [985, -110], [1030, 10], [1020, 45], [1165, 155], [1095, 230], [1000, 246],
    [930, 215], [905, 150], [640, 205], [480, 190], [290, 175], [300, 60], [180, 40], [150, -40], [102, -70]],
];
