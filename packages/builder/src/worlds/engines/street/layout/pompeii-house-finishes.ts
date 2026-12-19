import type { AncientPalette } from "../../../shared/layout/index.ts";

// Named material keys match the ancient finishes palette. Before a textured renderer is attached,
// the same faces still carry the unlit source pigments, including the neutral plaster at VII.12.18.
export const houseFinishes = {
  "#b58670":"cocciopesto", "#ede0c9":"tesserae", "#392e26":"tesserae", "#453c32":"tesserae", "#574335":"tesserae",
  "#958778":"greyTuff", "#837765":"greyTuff", "#ae6650":"latericium", "#c47855":"latericium",
  "#e2b474":"plaster", "#e8d2ac":"plaster", "#d6b398":"plaster", "#d7c09c":"sarno", "#a65238":"terracotta",
  "#e5c290":"plaster", "#ad5136":"plaster", "#9e3824":"plaster", "#632b21":"plaster",
  "#c47437":"plaster", "#973322":"plaster", "#812d23":"plaster", "#b44129":"plaster",
  "#c9b191":"sarno", "#a89a87":"basalt", "#aa8f73":"yellowTuff", "#928374":"greyTuff",
  "#ba6947":"latericium", "#af6843":"latericium", "#aa6340":"latericium", "#995641":"latericium",
  "#b55d3b":"terracotta", "#b7653d":"terracotta", "#c5834f":"terracotta", "#af866c":"terracotta",
  "#e5cfac":"limestone", "#f4e3bf":"whiteMarble", "#eee1c6":"whiteMarble", "#ddd4ba":"colouredMarble",
  "#b29479":"colouredMarble", "#807570":"colouredMarble", "#ac6d4c":"colouredMarble",
  "#73432d":"timber", "#774529":"timber", "#885034":"timber", "#b58555":"timber",
  "#716862":"basalt", "#ae722f":"bronze", "#bc8442":"bronze", "#a19581":"incertum",
  "#d88654":"terracotta", "#713523":"terracotta", "#7f3928":"terracotta", "#965f35":"terracotta",
  "#d59664":"terracotta", "#704d32":"terracotta", "#e9ad74":"terracotta", "#755e59":"colouredMarble",
  "#e4b45c":"plaster", "#773326":"plaster", "#362829":"tesserae", "#ad753a":"bronze",
  "#c6784b":"latericium", "#96634e":"latericium", "#746756":"greyTuff", "#958376":"basalt", "#a3988a":"basalt",
} as const satisfies AncientPalette;

// Floors of the Tragic Poet. The black and white mosaics of the fauces (cave canem), atrium, tablinum and the dining room
// on the peristyle are attested (Mau 1899, ch. XL, see pompeii-floors.ts); every other room is reconstructed signinum.
const mosaic = new Set(["1","3","8","15"]);
export const poetFloors = Object.fromEntries(["1","2a","2b","3","4","5","6a","6b","6c","6d","7","8","9","12","13","15","16","17"]
  .map(room => ["r6-i8-p5/"+room+"/floor",mosaic.has(room) ? "#ede0c9" : "#b58670"]));
