// Named material keys match the ancient finishes palette. Before a textured renderer is attached,
// the same faces still carry the unlit source pigments, including the neutral plaster at VII.12.18.
export const houseFinishes = {
  "#e5c290":"plaster", "#ad5136":"plaster", "#9e3824":"plaster", "#632b21":"plaster",
  "#c47437":"plaster", "#973322":"plaster", "#812d23":"plaster", "#b44129":"plaster",
  "#c9b191":"sarno", "#a89a87":"basalt", "#aa8f73":"yellowTuff", "#928374":"greyTuff",
  "#ba6947":"latericium", "#af6843":"latericium", "#aa6340":"latericium", "#995641":"latericium",
  "#b55d3b":"terracotta", "#b7653d":"terracotta", "#c5834f":"terracotta", "#af866c":"terracotta",
  "#e5cfac":"limestone", "#f4e3bf":"whiteMarble", "#eee1c6":"whiteMarble", "#ddd4ba":"colouredMarble",
  "#b29479":"colouredMarble", "#807570":"colouredMarble", "#ac6d4c":"colouredMarble",
  "#73432d":"timber", "#774529":"timber", "#885034":"timber", "#b58555":"timber",
  "#716862":"basalt", "#ae722f":"bronze", "#bc8442":"bronze", "#a19581":"incertum",
} as const;

// Reconstructed floor substrates. Individual mosaic panels can replace these through the same ID.
export const poetFloors = Object.fromEntries(["2a","2b","4","9","12","13","14","16","17"]
  .map(room => ["r6-i8-p5/"+room+"/floor","#af866c"]));
