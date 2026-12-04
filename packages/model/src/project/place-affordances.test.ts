import assert from "node:assert/strict";
import { test } from "vitest";
import {
  affordancesSatisfying,
  canonicalPlaceId,
  commonArea,
  emptySociety,
  isAffordanceOpen,
  isOpen,
  PLACE_NEEDS,
  placeAffordances,
  placePurpose,
  resolvePlaceAffordances,
  serves,
  teamFields,
  validateSociety,
  type CorridorEdge,
  type PlaceAffordance,
  type PolityStub,
  type RealmStub,
  type Society,
} from "../index.ts";

function makeSociety(name: string): Society {
  return { ...emptySociety(name), id: name.toLowerCase().replace(/[^a-z0-9]+/g, "-") };
}

test("cafe defaults satisfy multiple needs (hunger and social) within declared open hours", () => {
  const society = makeSociety("Canal Town");
  society.teams.push({
    ...teamFields("corner-cafe", "Corner Cafe"),
    groupType: "Organization",
    mapSymbol: "office",
    buildingUse: "cafe",
  });
  validateSociety(society);

  const affordances = resolvePlaceAffordances(society, "corner-cafe");
  const purpose = placePurpose({ use: "cafe" });

  assert.ok(affordances.length >= 1);
  assert.ok(affordancesSatisfying(affordances, "hunger").length > 0);
  assert.ok(affordancesSatisfying(affordances, "social").length > 0);
  assert.ok(serves({ use: "cafe" }, "hunger", 600));
  assert.ok(serves({ use: "cafe" }, "social", 600));
  assert.equal(serves({ use: "cafe" }, "hunger", 360), false);
  assert.equal(serves({ use: "cafe" }, "social", 1320), false);
  assert.deepEqual(purpose.hours, ["07:00", "21:00"]);
  assert.ok(purpose.needs.includes("hunger"));
  assert.ok(purpose.needs.includes("social"));
  assert.ok(purpose.needs.every((need) => PLACE_NEEDS.includes(need)));
});

test("store_goods (granary and warehouse) stays strictly separate from bank (currency accounts)", () => {
  const society = makeSociety("Trade Town");
  society.teams.push(
    { ...teamFields("grain-store", "North Granary"), groupType: "Organization", mapSymbol: "office", buildingUse: "granary" },
    { ...teamFields("city-bank", "City Bank"), groupType: "Organization", mapSymbol: "office", buildingUse: "bank" },
  );
  validateSociety(society);

  const granary = resolvePlaceAffordances(society, "grain-store");
  const bank = resolvePlaceAffordances(society, "city-bank");
  const warehouse = placeAffordances({ use: "warehouse" });

  assert.ok(affordancesSatisfying(granary, "store_goods").length > 0);
  assert.equal(affordancesSatisfying(granary, "bank").length, 0);
  assert.ok(affordancesSatisfying(warehouse, "store_goods").length > 0);
  assert.equal(affordancesSatisfying(warehouse, "bank").length, 0);

  assert.ok(affordancesSatisfying(bank, "bank").length > 0);
  assert.equal(affordancesSatisfying(bank, "store_goods").length, 0);
});

test("multi-function Babylonian temple declares sanctuary, store_goods, teach, adjudicate and work on one place", () => {
  const templeAffordances: PlaceAffordance[] = [
    { kind: "worship", satisfies: ["worship", "social"], hours: [300, 1320], apparatus: "ideological", doctrine: "esagila-marduk" },
    { kind: "store_goods", satisfies: ["store_goods"], hours: [420, 1080], apparatus: "economic", doctrine: "esagila-marduk" },
    { kind: "teach", satisfies: ["teach", "school"], hours: [480, 960], apparatus: "ideological", doctrine: "esagila-marduk" },
    { kind: "adjudicate", satisfies: ["adjudicate"], hours: [540, 900], apparatus: "repressive", doctrine: "esagila-marduk" },
    { kind: "work", satisfies: ["work"], hours: [360, 1200], apparatus: "ideological", doctrine: "esagila-marduk" },
  ];
  const society = makeSociety("Babylon");
  society.realms = [{ id: "euphrates-plain", name: "Euphrates Floodplain", kind: "terrestrial" }];
  society.polities = [{ id: "babylonian-crown", name: "Kingdom of Babylon", realmId: "euphrates-plain" }];
  society.teams.push({
    ...teamFields("esagila", "Esagila Temple Complex"),
    groupType: "Organization",
    mapSymbol: "office",
    buildingUse: "temple",
    affordances: templeAffordances,
  });
  validateSociety(society);

  const resolved = resolvePlaceAffordances(society, "esagila");
  assert.equal(resolved.length, 5);
  for (const need of ["worship", "store_goods", "teach", "adjudicate", "work"]) {
    assert.ok(affordancesSatisfying(resolved, need).length > 0, "expected temple to satisfy " + need);
  }
  assert.equal(affordancesSatisfying(resolved, "bank").length, 0);

  // Per-affordance open windows: at 06:00 (360) sanctuary and work are open, court and granary are closed.
  assert.equal(affordancesSatisfying(resolved, "worship", 360).length, 1);
  assert.equal(affordancesSatisfying(resolved, "work", 360).length, 1);
  assert.equal(affordancesSatisfying(resolved, "store_goods", 360).length, 0);
  assert.equal(affordancesSatisfying(resolved, "adjudicate", 360).length, 0);

  // At 10:00 (600) all five functions are open simultaneously.
  for (const need of ["worship", "store_goods", "teach", "adjudicate", "work"]) {
    assert.equal(affordancesSatisfying(resolved, need, 600).length, 1, need + " should be open at 10:00");
  }

  // Institutional doctrine and apparatus survive round-trip.
  const roundTripped = validateSociety(JSON.parse(JSON.stringify(society)));
  const court = resolvePlaceAffordances(roundTripped, "esagila").find((a) => a.kind === "adjudicate");
  assert.equal(court?.apparatus, "repressive");
  assert.equal(court?.doctrine, "esagila-marduk");
});

test("explicit empty affordances ([]) is authoritative and suppresses registry defaults", () => {
  const society = makeSociety("Silent Ward");
  society.teams.push({
    ...teamFields("shuttered-cafe", "Shuttered Cafe"),
    groupType: "Organization",
    mapSymbol: "office",
    buildingUse: "cafe",
    affordances: [],
  });
  society.outdoorPlaces = [
    { id: "fenced-park", kind: "park", name: "Fenced Park", district: society.id, affordances: [] },
  ];
  validateSociety(society);

  assert.deepEqual(resolvePlaceAffordances(society, "shuttered-cafe"), []);
  assert.deepEqual(resolvePlaceAffordances(society, "shared_room_shuttered-cafe"), []);
  assert.deepEqual(resolvePlaceAffordances(society, commonArea("shuttered-cafe")), []);
  assert.deepEqual(resolvePlaceAffordances(society, "fenced-park"), []);

  const purpose = placePurpose({ use: "cafe", affordances: [] });
  assert.deepEqual(purpose.affordances, []);
  assert.deepEqual(purpose.needs, []);
  assert.equal(isOpen({ use: "cafe", affordances: [] }, 600), false);
  assert.equal(serves({ use: "cafe", affordances: [] }, "hunger"), false);
});

test("resolvePlaceAffordances strips shared_room_ and /common anchors cleanly without English name heuristics", () => {
  const society = makeSociety("Canal Quarter");
  society.teams.push(
    { ...teamFields("west-ward", "West Ward"), groupType: "Circle", mapSymbol: "district" },
    { ...teamFields("canal-house", "Canal House", "west-ward", "gold"), groupType: "Household", mapSymbol: "house" },
    { ...teamFields("north-cafe", "De Gouden Kop", "west-ward", "coral"), groupType: "Organization", mapSymbol: "office", buildingUse: "cafe" },
    { ...teamFields("plain-office", "Coffee House Holdings", "west-ward", "blue"), groupType: "Organization", mapSymbol: "office" },
    { ...teamFields("ward-school", "De Linden", "west-ward", "green"), groupType: "Organization", mapSymbol: "school" },
  );
  society.people.push({
    id: "anouk",
    name: "Anouk",
    role: "Resident",
    story: "",
    goal: "",
    instructions: "",
    teamIds: ["canal-house", "plain-office"],
    tools: [],
    trips: [
      {
        id: "morning-coffee",
        from: commonArea("canal-house"),
        to: commonArea("north-cafe"),
        departure: "08:00",
        minutes: 15,
        mode: "Walk",
        channels: [],
      },
    ],
  });
  society.liveSession = {
    anchors: {
      "canal-stop": commonArea("north-cafe"),
    },
  };
  society.outdoorPlaces = [{ id: "canal-park", kind: "park", name: "Oosterpark", district: "west-ward" }];
  validateSociety(society);

  assert.equal(canonicalPlaceId("shared_room_canal-house"), "canal-house");
  assert.equal(canonicalPlaceId("canal-house/common"), "canal-house");

  // Household resolves identically across id, /common, shared_room_, collision _area suffix, and shared room label.
  for (const key of [
    "canal-house",
    "canal-house/common",
    "shared_room_canal-house",
    "shared_room_canal-house_area",
    "Canal House living room",
  ]) {
    const affs = resolvePlaceAffordances(society, key);
    assert.ok(affordancesSatisfying(affs, "home").length > 0, key + " should resolve to home");
    assert.ok(affordancesSatisfying(affs, "energy").length > 0, key + " should satisfy energy");
    assert.ok(affordancesSatisfying(affs, "hunger").length > 0, key + " should satisfy hunger");
  }

  // Non-English cafe name resolves via buildingUse across shared_room_, /common and liveSession.anchors.
  for (const key of ["north-cafe", "north-cafe/common", "shared_room_north-cafe", "canal-stop"]) {
    const affs = resolvePlaceAffordances(society, key);
    assert.ok(affordancesSatisfying(affs, "hunger").length > 0, key + " should satisfy hunger");
    assert.ok(affordancesSatisfying(affs, "social").length > 0, key + " should satisfy social");
  }

  // English name ("Coffee House Holdings") does NOT trick the resolver into treating an office as a cafe.
  const office = resolvePlaceAffordances(society, "plain-office");
  assert.ok(affordancesSatisfying(office, "work").length > 0);
  assert.equal(affordancesSatisfying(office, "hunger").length, 0);

  // School resolves via mapSymbol, park via outdoorPlaces, district and unknown places resolve to [].
  assert.ok(affordancesSatisfying(resolvePlaceAffordances(society, "ward-school"), "teach").length > 0);
  assert.ok(affordancesSatisfying(resolvePlaceAffordances(society, "canal-park"), "leisure").length > 0);
  assert.deepEqual(resolvePlaceAffordances(society, "west-ward"), []);
  assert.deepEqual(resolvePlaceAffordances(society, "missing-place"), []);
  assert.deepEqual(resolvePlaceAffordances(society, ""), []);
});

test("Gobekli Tepe stub fixture supports 0 polities, walk-only corridor and hilltop sanctuary", () => {
  const realms: RealmStub[] = [
    { id: "upper-mesopotamia", name: "Upper Mesopotamia", kind: "terrestrial" },
  ];
  const polities: PolityStub[] = [];
  const corridors: CorridorEdge[] = [
    {
      id: "limestone-ridge-path",
      fromPlaceId: "valley-camp",
      toPlaceId: "gobekli-tepe",
      kind: "hilltop_trail",
      allowedModes: ["Walk"],
    },
  ];
  const society: Society = {
    ...makeSociety("Anatolian Highlands"),
    realms,
    polities,
    corridors,
    teams: [
      {
        ...teamFields("valley-camp", "Seasonal Valley Camp"),
        groupType: "Household",
        mapSymbol: "house",
      },
      {
        ...teamFields("gobekli-tepe", "Hilltop Sanctuary"),
        groupType: "Organization",
        affordances: [
          {
            kind: "sanctuary",
            satisfies: ["worship", "social"],
            apparatus: "ideological",
            doctrine: "pre-pottery-neolithic",
          },
          {
            kind: "eating",
            satisfies: ["hunger", "social"],
          },
        ],
      },
    ],
  };

  const validated = validateSociety(JSON.parse(JSON.stringify(society)));
  assert.equal(validated.realms?.length, 1);
  assert.equal(validated.polities?.length, 0);
  assert.deepEqual(validated.corridors?.[0]?.allowedModes, ["Walk"]);

  const sanctuary = resolvePlaceAffordances(validated, "gobekli-tepe");
  assert.equal(sanctuary.length, 2);
  assert.ok(affordancesSatisfying(sanctuary, "worship", 120).length === 1);
  assert.ok(affordancesSatisfying(sanctuary, "hunger", 1200).length === 1);
  const [primary] = sanctuary;
  assert.ok(primary);
  assert.equal(isAffordanceOpen(primary, 0), true);
});

test("schema validation rejects malformed affordances and stub seams", () => {
  const badHours = makeSociety("Bad Hours");
  badHours.teams.push({
    ...teamFields("broken", "Broken"),
    affordances: [{ kind: "work", satisfies: ["work"], hours: [-10, 1500] }],
  });
  assert.throws(() => validateSociety(badHours));

  const badCorridor = makeSociety("Bad Corridor");
  badCorridor.corridors = [{ id: "", fromPlaceId: "a", toPlaceId: "b", kind: "path" }];
  assert.throws(() => validateSociety(badCorridor));
});
