// Amsterdam NDSM Wharf society: places the cooperative studio (preserving every agent, team, story and tie from
// the former Common Ground preset) inside the real converted NDSM-loods shipyard hall in Amsterdam-Noord, connected
// to Amsterdam Centraal by the free GVB IJ ferry F4.
import { demo, teamFields, type Society, type Team } from "@noopolis/model";
import { cityTransitLineSpecs } from "../../worlds/contract/index.ts";

/** NDSM Wharf, Amsterdam: the cooperative engineering, design and field research studio in NDSM-loods across the IJ. */
export function amsterdamNdsmSociety(): Society {
  const base = demo();
  const ndsmDistrict: Team = {
    ...teamFields("ndsm-werf", "NDSM-werf", null, "coral"),
    groupType: "Circle",
    description: "Former shipyard in Amsterdam-Noord around NDSM-loods, Kraanspoor and the IJ waterfront.",
    dynamics: "Makers, engineers, designers and field researchers share the converted shipyard hall and waterfront.",
    mapSymbol: "district",
    localRoomServers: true,
    networks: [{
      id: "ndsm-wire",
      name: "NDSM wire",
      provider: "moltnet",
      server: {
        mode: "managed",
        listen: { bind: "127.0.0.1", port: 18888 },
        auth: { mode: "open", public_read: false },
        store: { kind: "memory" },
        human_ingress: false,
        direct_messages: false,
      },
      rooms: [
        { id: "ndsm-studio", members: ["ndsm-studio"], visibility: "private", write_policy: "members" },
        { id: "kraanspoor-archive", members: ["kraanspoor-archive"], visibility: "private", write_policy: "members" },
        { id: "timmerwerkplaats-cafe", members: ["timmerwerkplaats-cafe"], visibility: "private", write_policy: "members" },
        { id: "lasloods-hall", members: ["lasloods-hall"], visibility: "private", write_policy: "members" },
      ],
    }],
  };

  const centraalDistrict: Team = {
    ...teamFields("centraal-ij", "Centraal & IJ Waterfront", null, "blue"),
    groupType: "Circle",
    description: "Amsterdam Centraal ferry piers on the south bank of the IJ, departure point for the free GVB F4 ferry to NDSM.",
    dynamics: "Commuters and cyclists cross the IJ every fifteen minutes on the free GVB ferry.",
    mapSymbol: "district",
  };

  const studioOrg: Team = {
    ...teamFields("ndsm-studio", "NDSM Shipyard Studio", "ndsm-werf", "blue"),
    groupType: "Organization",
    description: "A cooperative studio for engineering, design and field research inside the converted NDSM-loods shipyard hall.",
    dynamics: "Engineering, Design and Field Research collaborate under the clerestory roof of NDSM-loods.",
    mapSymbol: "office",
    buildingUse: "workshop",
    cityDistrict: "ndsm-werf",
  };

  const companionPlaces: Team[] = [
    {
      ...teamFields("kraanspoor-archive", "Kraanspoor Neighbourhood Archive", "ndsm-werf", "green"),
      groupType: "Organization",
      description: "Waterfront design archive and reading room inside Kraanspoor over the IJ.",
      dynamics: "Researchers gather resident accounts and maps of Amsterdam-Noord.",
      mapSymbol: "office",
      buildingUse: "office",
      cityDistrict: "ndsm-werf",
    },
    {
      ...teamFields("timmerwerkplaats-cafe", "Timmerwerkplaats Canteen", "ndsm-werf", "gold"),
      groupType: "Organization",
      description: "Lunch counter and coffee tables beside the former shipyard carpentry hall.",
      dynamics: "Studio members meet over coffee between ferry crossings.",
      mapSymbol: "office",
      buildingUse: "cafe",
      cityDistrict: "ndsm-werf",
    },
    {
      ...teamFields("lasloods-hall", "Lasloods Prototyping Yard", "ndsm-werf", "coral"),
      groupType: "Organization",
      description: "Converted welding hall beside NDSM-loods used for exhibitions and physical models.",
      dynamics: "Designers test physical mockups and host open wharf sessions.",
      mapSymbol: "office",
      buildingUse: "workshop",
      cityDistrict: "ndsm-werf",
    },
    {
      ...teamFields("centraal-ferry", "Amsterdam Centraal Ferry Pier", "centraal-ij", "blue"),
      groupType: "Organization",
      description: "Amsterdam Centraal IJ-side terminal where the free GVB Ferry F4 departs for NDSM Wharf.",
      dynamics: "Cyclists and commuters board the free ferry across the IJ.",
      mapSymbol: "office",
      buildingUse: "depot",
      cityDistrict: "centraal-ij",
    },
  ];

  // Nest the original three cooperative teams inside NDSM Shipyard Studio (preserving ids, leads, descriptions, dynamics).
  const studioTeams: Team[] = base.teams.map((t) => ({
    ...t,
    parentId: "ndsm-studio",
    cityDistrict: "ndsm-werf",
  }));

  // Preserve every person, portrait, trait, story and goal; each waterfront place needs someone who works there.
  const alsoAt: Record<string, string> = { maya: "centraal-ferry", ada: "kraanspoor-archive", eli: "lasloods-hall", imani: "timmerwerkplaats-cafe" };
  const members = base.people.map((p) => (alsoAt[p.id] ? { ...p, teamIds: [...p.teamIds, alsoAt[p.id]!] } : p));
  // Update Maya's commute to the real free IJ ferry.
  const people = members.map((p) => {
    if (p.id === "maya") {
      return {
        ...p,
        trips: [
          {
            id: "morning-ferry",
            from: "centraal-ferry",
            to: "ndsm-studio",
            departure: "08:30",
            minutes: 20,
            mode: "Ferry",
            channels: ["GVB ferry display"],
          },
          {
            id: "evening-ferry",
            from: "ndsm-studio",
            to: "centraal-ferry",
            departure: "18:00",
            minutes: 20,
            mode: "Ferry",
            channels: ["GVB ferry display", "Social feed"],
          },
        ],
      };
    }
    if (p.id === "ada") {
      return {
        ...p,
        trips: [
          {
            id: "archive-visit",
            from: "ndsm-studio",
            to: "kraanspoor-archive",
            departure: "10:30",
            minutes: 10,
            mode: "Walk",
            channels: ["Wharf noticeboard"],
          },
          {
            id: "archive-return",
            from: "kraanspoor-archive",
            to: "ndsm-studio",
            departure: "14:00",
            minutes: 10,
            mode: "Walk",
            channels: ["Wharf noticeboard"],
          },
        ],
      };
    }
    return { ...p };
  });

  const transitLines = cityTransitLineSpecs("amsterdam-ndsm");
  return {
    id: "amsterdam-ndsm",
    name: "NDSM Wharf, Amsterdam",
    description: "A cooperative studio for engineering, design and field research inside the converted NDSM-loods shipyard hall in Amsterdam-Noord, reached by the free GVB ferry from Centraal.",
    prompt: "# NDSM Wharf, Amsterdam\n\nCooperative studio for engineering, design and field research in the converted NDSM-loods shipyard hall across the IJ from Amsterdam Centraal.\n",
    projectType: "society",
    sceneRenderer: "amsterdam",
    worldLayout: "amsterdam-ndsm",
    behavior: "behavior/amsterdam-cycle",
    population: "population/amsterdam-ndsm",
    liveWeather: { mode: "climate", preset: "amsterdam" },
    liveSession: {
      speed: 60,
      publicTransport: transitLines.length ? { lines: transitLines } : { buses: {}, rail: { mode: "train" } },
    },
    polities: [{ id: "amsterdam", name: "Gemeente Amsterdam" }],
    districts: [
      { id: "ndsm-werf", name: "NDSM-werf", polityId: "amsterdam" },
      { id: "centraal-ij", name: "Centraal & IJ Waterfront", polityId: "amsterdam" },
    ],
    teams: [ndsmDistrict, centraalDistrict, studioOrg, ...studioTeams, ...companionPlaces],
    people,
    relations: base.relations,
  };
}
