// Classical Athens (c. 400 BC) households (oikoi) and residents: citizens, citizen women, archons,
// prytaneis, metic merchants and bankers, Kerameikos potters, bronzesmiths, marble-workers, priests,
// priestesses, enslaved household/workshop workers and Scythian archers.

// Pattern determines authentic Athenian daily routine:
// - citizen: dawn Pnyx assembly -> morning Agora -> afternoon Palaistra -> evening symposium (selected hosts/guests)
// - magistrate: Bouleuterion/Royal Stoa/Areopagus -> Tholos public dining -> evening civic return
// - woman-oikos: stays in courtyard oikos; dawn Enneakrounos water or afternoon sanctuary offering
// - market-woman: morning Agora market stalls (attested poorer citizen/metic kapelides) -> home
// - slave-water: dawn Enneakrounos fountain house water-fetching -> oikos duties -> afternoon fountain run
// - artisan: morning workshop -> midday rest -> afternoon workshop (potters, bronzesmiths, marble-workers, mint, metics)
// - archer: Scythian archer sweeping Agora/Pnyx at dawn, patrolling Agora, watch at Dipylon Gate
// - priest: Acropolis/Hephaisteion morning rites, temple treasury duty, evening libation
export type RoutineKind = "citizen" | "magistrate" | "woman-oikos" | "market-woman" | "slave-water" | "artisan" | "archer" | "priest";

export type Resident = readonly [
  given: string,
  kind: RoutineKind,
  role: string,
  place: string,
  mode: "Walk" | "Horse" | "Cart",
  trait: string,
  civicRole?: "civilian" | "police" | "government" | "judge",
];

export interface AthensHousehold {
  id: string;
  oikos: string;
  district: string;
  address: string;
  symposiumHost?: true;
  members: readonly Resident[];
}

export const athensInterests: Record<string, readonly [string, string]> = {
  Orator: ["rehearsing assembly speeches", "win a motion on the Pnyx"],
  Philosopher: ["questioning craftsmen in the Stoa of Zeus", "test an argument over wine"],
  Host: ["mixing Chian wine for evening symposia", "gather friends in the andron"],
  Weaver: ["weaving saffron peploi on the loom", "prepare an offering for Athena"],
  Pious: ["tending the sanctuary altar and libations", "inspect the sacred vessels"],
  Juror: ["hearing suits in the Heliaia", "cast an honest bronze ballot"],
  Potter: ["throwing red-figure kraters on the wheel", "fire a clean kiln load before dusk"],
  Sculptor: ["carving Pentelic marble reliefs", "finish a votive stele"],
  Smith: ["pouring molten bronze at Kolonos", "forge a tripod for the Dionysia"],
  Banker: ["weighing owl tetradrachms at the trapezai", "settle a Piraeus shipping loan"],
  Merchant: ["haggling over Attic olive oil and figs", "clear the morning stall before noon"],
  Watchful: ["patrolling the Agora with a ruddled rope", "keep order at the Dipylon Gate"],
  Athlete: ["wrestling in the palaistra sand", "outlast every partner at the xystos"],
  Attentive: ["carrying cool spring water in a bronze-lipped hydria", "hear the latest news at Enneakrounos"],
};

export const athensHouseholds: readonly AthensHousehold[] = [
  { id: "oikos-kallias", oikos: "Kallias of Kydathenaion", district: "acropolis-kydathenaion", address: "Kydathenaion Road 12", symposiumHost: true, members: [
    ["Kallias", "citizen", "Wealthy citizen & symposium host", "pnyx", "Horse", "Host", "civilian"],
    ["Kleoboule", "woman-oikos", "Mistress of the oikos", "erechtheion", "Walk", "Weaver"],
    ["Kleinias", "citizen", "Ephebe & palaistra athlete", "palaistra", "Walk", "Athlete"],
    ["Syra", "slave-water", "Enslaved household attendant", "enneakrounos", "Walk", "Attentive"],
  ] },
  { id: "oikos-lysistrate", oikos: "Lysistrate of the Eteoboutadai", district: "acropolis-kydathenaion", address: "Street of the Tripods 4", members: [
    ["Lysistrate", "priest", "Priestess of Athena Polias", "erechtheion", "Walk", "Pious", "government"],
    ["Euthyphro", "priest", "Temple treasurer (Tamias)", "parthenon", "Walk", "Pious"],
    ["Ktesias", "priest", "Acropolis gate warden", "propylaia", "Walk", "Watchful"],
    ["Doris", "slave-water", "Enslaved sanctuary attendant", "enneakrounos", "Walk", "Attentive"],
  ] },
  { id: "oikos-philon", oikos: "Archon Philon", district: "acropolis-kydathenaion", address: "Kydathenaion Road 24", members: [
    ["Philon", "magistrate", "Archon Basileus", "royal-stoa", "Walk", "Orator", "judge"],
    ["Melitta", "woman-oikos", "Citizen wife", "parthenon", "Walk", "Weaver"],
    ["Agathon", "citizen", "Tragic chorus poet", "theatre-dionysos", "Walk", "Host"],
    ["Ion", "citizen", "Rhapsode & choral master", "odeion-pericles", "Walk", "Orator"],
  ] },
  { id: "oikos-kriton", oikos: "Prytanis Kriton", district: "agora", address: "South Agora Street 8", members: [
    ["Kriton", "magistrate", "Councillor (Bouleutes & Prytanis)", "new-bouleuterion", "Walk", "Orator", "government"],
    ["Damon", "magistrate", "Prytanis hearth steward", "tholos", "Walk", "Host", "government"],
    ["Phainarete", "woman-oikos", "Midwife & citizen wife", "enneakrounos", "Walk", "Attentive"],
    ["Krito-son", "citizen", "Citizen attending Boule & Palaistra", "palaistra", "Walk", "Philosopher"],
  ] },
  { id: "oikos-pasion", oikos: "Pasion the Banker", district: "agora", address: "South Agora Street 14", members: [
    ["Pasion", "artisan", "Metic banker (Trapezites)", "south-stoa-i", "Walk", "Banker"],
    ["Archippe", "woman-oikos", "Metic household manager", "enneakrounos", "Walk", "Weaver"],
    ["Phormion", "artisan", "Bank clerk & freedman", "south-stoa-i", "Walk", "Banker"],
  ] },
  { id: "oikos-chares", oikos: "Chares of Kolonos", district: "agora", address: "West Agora Street 6", members: [
    ["Chares", "artisan", "Master bronzesmith", "kolonos-foundry", "Walk", "Smith"],
    ["Aristomache", "market-woman", "Agora ribbon & bread seller (Kapelis)", "agora-square", "Walk", "Merchant"],
    ["Sosias", "artisan", "Enslaved foundry worker", "kolonos-foundry", "Cart", "Smith"],
  ] },
  { id: "oikos-lykon", oikos: "Lykon of the Mint", district: "agora", address: "South Agora Street 22", members: [
    ["Lykon", "artisan", "Mint overseer", "mint", "Walk", "Banker", "government"],
    ["Manes", "artisan", "Public slave at the Mint", "mint", "Walk", "Smith"],
    ["Thratta", "slave-water", "Enslaved household water-carrier", "enneakrounos", "Walk", "Attentive"],
  ] },
  { id: "oikos-nikias", oikos: "Nikias of Melite", district: "pnyx-melite", address: "Melite Lane 5", symposiumHost: true, members: [
    ["Nikias", "citizen", "Assembly orator & citizen", "pnyx", "Walk", "Orator"],
    ["Myrrhine", "woman-oikos", "Citizen wife of Melite", "parthenon", "Walk", "Weaver"],
    ["Chairephon", "citizen", "Philosopher of the Stoa", "stoa-zeus", "Walk", "Philosopher"],
    ["Kallisto", "slave-water", "Enslaved maidservant", "enneakrounos", "Walk", "Attentive"],
  ] },
  { id: "oikos-kephalos", oikos: "Kephalos of Syracuse", district: "pnyx-melite", address: "Peiraic Road 11", members: [
    ["Kephalos", "artisan", "Metic merchant & shield-maker", "south-stoa-i", "Cart", "Merchant"],
    ["Polemarchos", "artisan", "Metic workshop heir", "stoa-poikile", "Walk", "Philosopher"],
    ["Philoumene", "market-woman", "Metic spice & oil vendor", "agora-square", "Walk", "Merchant"],
  ] },
  { id: "oikos-praxias", oikos: "Praxias the Sculptor", district: "pnyx-melite", address: "Street of the Marble Workers 9", members: [
    ["Praxias", "artisan", "Marble sculptor", "melite-marble-works", "Walk", "Sculptor"],
    ["Klea", "woman-oikos", "Artisan wife", "enneakrounos", "Walk", "Weaver"],
    ["Dromon", "artisan", "Enslaved stone-dresser", "melite-marble-works", "Cart", "Sculptor"],
  ] },
  { id: "oikos-strepsiades", oikos: "Strepsiades of Kollytos", district: "pnyx-melite", address: "Kollytos Lane 7", members: [
    ["Strepsiades", "magistrate", "Citizen dikastes (Juror)", "heliaia", "Walk", "Juror", "judge"],
    ["Pheidippides", "citizen", "Cavalry youth (Hippeus)", "palaistra", "Horse", "Athlete"],
    ["Nausikaa", "market-woman", "Garlic & fig seller", "agora-square", "Walk", "Merchant"],
  ] },
  { id: "oikos-nikosthenes", oikos: "Nikosthenes the Potter", district: "kerameikos", address: "Kerameikos Potters Street 4", members: [
    ["Nikosthenes", "artisan", "Master red-figure potter", "kerameikos-pottery", "Walk", "Potter"],
    ["Makron", "artisan", "Vase painter (Metic)", "kerameikos-pottery", "Walk", "Potter"],
    ["Xanthias", "artisan", "Enslaved kiln-stoker", "kerameikos-pottery", "Cart", "Potter"],
    ["Chloe", "slave-water", "Enslaved clay & water carrier", "enneakrounos", "Walk", "Attentive"],
  ] },
  { id: "oikos-toxaris", oikos: "Scythian Archers' Quarters", district: "kerameikos", address: "Panathenaic Way 3", members: [
    ["Toxaris", "archer", "Scythian archer (Public slave)", "dipylon-gate", "Walk", "Watchful", "police"],
    ["Skythes", "archer", "Scythian archer of the Agora", "dipylon-gate", "Walk", "Watchful", "police"],
    ["Anacharsis", "archer", "Scythian gate warden", "pompeion", "Walk", "Watchful", "police"],
  ] },
  { id: "oikos-timotheos", oikos: "Timotheos the Trainer", district: "kerameikos", address: "Kerameikos Potters Street 16", members: [
    ["Timotheos", "artisan", "Palaistra paidotribes (Trainer)", "palaistra", "Walk", "Athlete"],
    ["Euphiletos", "citizen", "Citizen & Areopagus witness", "areopagus", "Walk", "Juror"],
    ["Glykera", "woman-oikos", "Citizen wife", "hephaisteion", "Walk", "Pious"],
  ] },
];

export const athensTies: readonly (readonly [string, string, string])[] = [
  ["oikos-kallias", "oikos-nikias", "Regular symposium hosts and political allies across Kydathenaion and Melite."],
  ["oikos-pasion", "oikos-kephalos", "Metic business partners financing trade down the Long Walls to Piraeus."],
  ["oikos-chares", "oikos-nikosthenes", "Fellow craftsmen supplying bronze and red-figure wares to the Agora."],
  ["oikos-lysistrate", "oikos-philon", "Coordinate Acropolis sacrifices and the Panathenaic festival calendar."],
];
