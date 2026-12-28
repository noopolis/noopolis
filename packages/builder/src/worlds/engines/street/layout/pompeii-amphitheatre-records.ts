// One record per thing the Amphitheatre's crowd rests on that the viewer must not take for certain, in the same form as
// the theatre's (pompeii-theatre-records.ts). MAU = August Mau, Pompeii: Its Life and Art (1899 text), ch. XXX, public domain.
import type { TheatreRecord } from "./pompeii-theatre-records.ts";

const MAU = "Mau 1899 ch. XXX";

export const AMPHITHEATRE_RECORDS: readonly TheatreRecord[] = [
  {
    id: "audience", object: "Spectators", context: "Seats of the three ranges on a day of games", date: "AD 79", location: "Cavea",
    scale: "About 8,900 figures are drawn, one to 0.75 m of a row; the building held about 20,000", material: "Not applicable", surviving: "35 rows of seats, partly rebuilt",
    repairs: "Not applicable", source: `${MAU} pp. 212 to 218`,
    uncertainty: "The first range for officials is attested. How full a show was, who sat in the other ranges and the women in the topmost rows (the rule of Augustus for Rome) are inferred.",
    status: "inferred", label: "Spectators (inferred): a full day, fewer figures than the 20,000 it held",
  },
  {
    id: "corridor-doors", object: "Doors from the entrances into the vaulted corridor", context: "Way of the two lower ranges to their seats", date: "About 70 BC, with later strengthening",
    location: "Both sides of the north and south entrances", scale: "1.4 m wide, 2.1 m high (reconstructed)", material: "Brick arch in rubble masonry", surviving: "Corridor and entrances",
    repairs: "Vaults strengthened after the earthquake of AD 62", source: `${MAU} pp. 216 to 217`, uncertainty: "The corridor and its use are attested. Size and exact place of each door are reconstructed.",
    status: "reconstructed", label: "Corridor doors (reconstructed)",
  },
  {
    id: "awning", object: "Awning over the seats", context: "Promised in painted notices of games, and painted over one side of the bowl in the picture of the riot of AD 59", date: "First century AD", location: "Masts on the outer wall", scale: "Not recorded",
    material: "Linen, ropes, timber masts", surviving: "Notices and the stones that held the masts", repairs: "None recorded", source: `${MAU} p. 222`,
    uncertainty: "That there was an awning, on masts and over one side, is attested. The number of sails, their cut, the ropes and that the side was the sunny one are inferred.",
    status: "inferred", label: "Awning (inferred form): sails over the sunny side; notices and a painting attest it",
  },
  {
    id: "market", object: "Sellers, carts and soldiers round the building", context: "A day of games", date: "First century AD", location: "Open ground outside, and the aisles", scale: "13 stands, four carts, 36 sellers on the aisles (inferred)",
    material: "Timber, cloth", surviving: "A painting of the riot of AD 59 with stands under cloths, and painted permits for a seller's place", repairs: "Not applicable", source: MAU,
    uncertainty: "That there were stands outside is attested. How many, where, their goods, the sellers on the aisles, the carts and the soldiers are inferred.",
    status: "inferred", label: "Sellers and carts (inferred number and places): stands outside are in a painting",
  },
  {
    id: "fights", object: "Gladiators, umpires and hornblowers", context: "Procession, then fights in pairs", date: "First century AD", location: "Arena", scale: "Three pairs at a time (inferred)",
    material: "Not applicable", surviving: "Paintings, helmets and notices of games", repairs: "Not applicable", source: `${MAU} pp. 213 to 226`,
    uncertainty: "Procession, pairs, umpire with a staff and hornblower are attested. How many pairs fought at once, how long and where on the sand are inferred.",
    status: "inferred", label: "Fights (inferred): three pairs at a time; procession and pairs attested",
  },
];
