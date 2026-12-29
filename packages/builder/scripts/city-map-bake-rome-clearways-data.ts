// Where the drawn streets of AD 320 Rome leave the line the houses were laid along, so no street runs into a wall or a
// pier. The house lots keep the lines of the street files (city-map-bake-rome-*-streets.ts), so no house, tint or tree
// changes its index. Points are scene units, lengths metres, angles degrees from +x to +z (rectRing).
import type { P } from "./city-map-geometry.ts";

/** Street nodes that move, for every street that meets there. */
export const MOVED_NODES: readonly (readonly [from: P, to: P])[] = [
  // Forum and Velia: clear of the Temple of Saturn, the Domus Tiberiana and the Temple of Venus and Roma.
  [[-42.5, -15.3], [-45.5, -16.5]], [[-17.3, 55.5], [-17.3, 52.5]], [[86.4, 60.2], [84, 64]], [[127.9, 61.1], [124.8, 63]], [[113.3, 84.7], [112.5, 86.2]],
  // The arcade of the Arcus Neroniani: the ridge road and its lanes meet south of it.
  [[364.6, 330.9], [363.5, 336.5]], [[478.6, 287.9], [479.6, 291.5]],
  // Two lanes end at the door of the Castra Nova, not inside.
  [[715.3, 340.2], [715.5, 344.6]], [[715, 340.2], [715.5, 344.6]],
];

/** Streets that take another line between two of their points: `points` replace the ones from index `from` to `to`, both included. */
export interface Reroute { way: number; name?: string; from: number; to: number; points: readonly P[] }
export const REROUTES: readonly Reroute[] = [
  // Via Sacra between the Atrium Vestae and the Horrea Piperataria, along the south side of the Temple of Venus and
  // Roma, then round the Meta Sudans.
  { way: 0, name: "Via Sacra", from: 6, to: 6, points: [[118, 88.4], [169.8, 109.3], [177.7, 111.6], [180.1, 105.7], [186, 103.3]] },
  { way: 0, name: "Via Sacra", from: 3, to: 3, points: [[72, 43], [78, 57], [84, 64]] },
  { way: 11, from: 0, to: 0, points: [[191.9, 117.5], [194.3, 111.6], [191.9, 105.7], [186, 103.3]] },
  { way: 12, from: 0, to: 0, points: [[186, 119.9], [191.9, 117.5]] },
  { way: 98, from: 0, to: 2, points: [[177.7, 111.6], [180.1, 117.5], [186, 119.9]] },
  // Argiletum in the middle between the Curia Julia and the Basilica Aemilia.
  { way: 5, name: "Argiletum", from: 1, to: 1, points: [[7.3, -11.2], [12.9, -21.7], [30, -35.3]] },
  // Round the corners of single buildings.
  { way: 10, from: 0, to: 0, points: [[179.7, -115.7], [165.3, -119.5], [166.1, -125.5], [168.7, -132], [171.5, -142]] },
  { way: 17, name: "Clivus Scauri", from: 1, to: 1, points: [[204.6, 282.8], [214, 268.5], [240.5, 271.3]] },
  { way: 20, name: "Vicus Iugarius", from: 0, to: 0, points: [[-53.6, 0.9], [-95, 25.2], [-108.4, 35.8], [-122, 41.1]] },
  { way: 24, from: 3, to: 3, points: [[91.5, 318.2], [123.9, 335.6]] },
  { way: 28, from: 0, to: 0, points: [[-162.4, 64.8], [-202, 58], [-212.2, 57.2], [-222, 54.6]] },
  { way: 42, from: 1, to: 1, points: [[-126.9, -94.6], [-123, -85.5]] },
  { way: 59, name: "Via Portuensis", from: 3, to: 3, points: [[-313, 240.4], [-331.1, 256.9]] },
  { way: 72, from: 2, to: 2, points: [[-352, 500.4], [-374.9, 495.2]] },
  { way: 75, name: "Clivus Publicius", from: 1, to: 1, points: [[-91.6, 385.1], [-116.8, 387]] },
  { way: 77, from: 0, to: 0, points: [[-91.6, 385.1], [-76.8, 403.1]] },
  { way: 116, from: 4, to: 4, points: [[924.2, -58.6]] },
  // The Clivus Scauri south of the Case Romane, and from the Arcus Dolabellae round the end of the arcade.
  { way: 85, name: "Clivus Scauri", from: 4, to: 4, points: [[346, 322.5], [363.5, 336.5]] },
  { way: 85, name: "Clivus Scauri", from: 1, to: 1, points: [[212.5, 291.5], [238, 295.8]] },
  // The ridge road beside the arcade, 9 m south of its piers' line, to the Via Caelimontana.
  { way: 88, from: 1, to: 4, points: [[405.9, 325], [439.4, 299.2], [479.6, 291.5], [611, 245.6], [622.6, 243.7]] },
  { way: 106, name: "Via Labicana", from: 2, to: 2, points: [[1040.1, 55.4]] },
  // Via Appia square under the aqueduct before the Arch of Drusus.
  { way: 92, name: "Via Appia", from: 4, to: 4, points: [[551.5, 850.5], [557.8, 866.3]] },
  // The street beside it leaves the fork with the Via Latina; it crossed both roads just beyond.
  { way: 97, from: 0, to: 0, points: [[484.8, 751.6]] },
  // The lane behind the wall from Porta Metronia starts inside the wall.
  { way: 94, from: 0, to: 0, points: [[461, 471.1], [456.8, 464], [463, 458.3]] },
  { way: 117, from: 0, to: 0, points: [[864.3, -229.5], [864.5, -215]] },
];

/** Gates that stood turned the wrong way in their wall, or beside their street: the centre and the bearing they take. */
export const TURNED: readonly { building: number; name: string; at?: P; deg: number; w: number; d: number }[] = [
  { building: 6437, name: "Porta Naevia", deg: -28, w: 18, d: 8 },
  { building: 6460, name: "Porta Trigemina", at: [-201.2, 327.4], deg: 33.5, w: 22, d: 9 },
  { building: 6446, name: "Arco di San Lazzaro", deg: 19, w: 14, d: 6.5 },
  { building: 6497, name: "Porta Appia", at: [561.3, 883.5], deg: -20, w: 34, d: 16 },
  { building: 6500, name: "Porta Asinaria", deg: -21, w: 26, d: 14 },
  { building: 7257, name: "Porta Tiburtina", deg: 53, w: 18, d: 9 },
];

/** The tomb of Eurysaces stands between the two passages of the Porta Praenestina, not in front of the northern one. */
export const MOVED_BUILDINGS: readonly { building: number; name: string; by: P }[] = [
  { building: 7267, name: "Tomb of Eurysaces", by: [0.45, 1.16] },
];

/** Wall pieces that crossed a street beside their gate: the ends they take. A second line stands as a piece of its own. */
export const WALL_ENDS: readonly { building: number; name: string; from: P; to: P; more?: readonly [P, P] }[] = [
  { building: 114, name: "Aurelian Wall North Bank", from: [-522, 21.8], to: [-606, 12.6] },
  { building: 116, name: "Aurelian Wall Janiculum North", from: [-665.6, 122.8], to: [-824.3, 181.6] },
  { building: 6502, name: "Aurelian Wall Caelian", from: [568.8, 881], to: [608.5, 862.7], more: [[544.5, 892], [553.8, 887]] },
];

/** The clear openings of a gate or arch: [centre along the gate, clear width], and half its depth. `approachM` shortens the
 *  straight way in where something else stands close. A gate laid after the last lots is found by its name alone. */
export interface Passage { building?: number; name: string; openings: readonly (readonly [number, number])[]; depthM: number; approachM?: number }
export const PASSAGES: readonly Passage[] = [
  { building: 83, name: "Arcus Novus of Diocletian", openings: [[0, 5]], depthM: 3.3 },
  { building: 84, name: "Arch of Claudius", openings: [[0, 5]], depthM: 3.3 },
  { building: 112, name: "Porta Aurelia", openings: [[0, 12]], depthM: 3.8 },
  { building: 113, name: "Porta Portuensis", openings: [[-5.3, 8.3], [5.3, 8.3]], depthM: 3.8 },
  { building: 6437, name: "Porta Naevia", openings: [[0, 8.9]], depthM: 3.2 },
  { building: 6446, name: "Arco di San Lazzaro", openings: [[0, 6.9]], depthM: 3 },
  { building: 6460, name: "Porta Trigemina", openings: [[0, 4.8]], depthM: 3.2 },
  { building: 6461, name: "Porta Ostiensis", openings: [[5.3, 8.3]], depthM: 3.9 },
  { building: 6482, name: "Arcus Dolabellae et Silani", openings: [[0, 5.1]], depthM: 3, approachM: 2 },
  { building: 6491, name: "Porta Capena", openings: [[0, 6.4]], depthM: 3.2 },
  { building: 6494, name: "Arch of Drusus", openings: [[0, 4.8]], depthM: 3.2 },
  { building: 6497, name: "Porta Appia", openings: [[-7.8, 13.2]], depthM: 4 },
  { building: 6498, name: "Porta Latina", openings: [[0, 11.8]], depthM: 3.9 },
  { building: 6499, name: "Porta Metronia", openings: [[0, 6.8]], depthM: 3.8 },
  { building: 6500, name: "Porta Asinaria", openings: [[-5.3, 8.3], [5.3, 8.3]], depthM: 3.9 },
  { building: 7226, name: "Arch of Constantine", openings: [[0, 6.1]], depthM: 4.9 },
  { building: 7256, name: "Porta Praenestina", openings: [[-7.5, 5.4], [7.5, 5.4]], depthM: 3.6 },
  { building: 7257, name: "Porta Tiburtina", openings: [[0, 8.9]], depthM: 3.8 },
  { name: "Porta Collina", openings: [[0, 5.4]], depthM: 3.1 },
  { name: "Porta Viminalis", openings: [[0, 5.4]], depthM: 3.1 },
  { name: "Porta Pinciana", openings: [[0, 7.9]], depthM: 3.8 },
  { name: "Porta Salaria", openings: [[0, 8.9]], depthM: 3.9 },
  { name: "Porta Nomentana", openings: [[0, 8.9]], depthM: 3.9 },
  { name: "Arcus Gordiani", openings: [[0, 6]], depthM: 3.5 },
];

/** Aqueduct arcades drawn with a pier every 9.8 m or less (at least 8 bays a piece): a street crosses in the middle of a bay. */
export const ARCADES: ReadonlySet<string> = new Set(["Arcus Neroniani", "Arcus Antoniniani", "Aqua Virgo"]);
