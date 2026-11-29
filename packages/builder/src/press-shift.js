import { teamFields } from "./model.js";
import { configureWeather } from "./simulation.js";
import { yamlText } from "./project-config.js";
import { streetContext } from "./street-paths-context.js";
import { installStreetNavigation } from "./street-navigation.js";
import { installPedestrianNavigation } from "./street-pedestrian-navigation.js";
import { streetWorldSource } from "./street-world-source.js";

export function pressShift() {
  const group = (id, name, use, color) => ({
    ...teamFields(id, name, null, color), groupType: "Organization", mapSymbol: "office", buildingUse: use,
  });
  const agent = (id, name, role, team) => ({ id, name, role, teamIds: [team], traits: [], tools: [],
    story: role === "Editor" ? "Pica-4 runs the early copy desk." : "Spool-8 opens the print works across the street.",
    goal: "Get the morning edition into print.", instructions: "Coordinate through the morning desk room." });
  const variable = (fed_by) => ({ scope: "global", initial: 0, range: "0..1", ...(fed_by ? { fed_by } : {}) });
  const once = (when, ...actions) => ({ when, fire: "once", do: actions });
  const change = (variable, value) => ({ action: "variable:set", variable, value });
  const decision = (id, agent, tick, action) => ({ id, agent, tick, choices: [{ weight: 1, action }] });
  const say = (text) => ({ type: "say", network: "daily", room: "newsroom", text });
  const world = {
    simfile_version: "0.1", name: "press-shift", spawnfile: "./Spawnfile", clock: { seed: "first-edition", tick: "1m" },
    places: { desk: { label: "Copy desk" }, press: { label: "Print works" } },
    presence: { mara: "desk", kit: "desk" },
    routes: { crossing: { from: "desk", to: "press", travel_ticks: 4, mode: "walk" } },
    variables: { dispatch: variable("kit"), press_button: variable("kit"), at_press: variable(), printed: variable(),
      local_minute: { scope: "global", initial: 420, range: "0..1440" } },
    generators: { local_clock: { kind: "deterministic", variable: "local_minute", set_eq: "mod(420 + t / 60, 1440)" } },
    rules: {
      cross_to_press: once({ variable: "dispatch", above: 0.5 }, { action: "move", agent: "kit", to: "press", route: "crossing" }),
      press_arrival: once({ event: "presence.arrived", actor: "kit", target: "press" }, change("at_press", 1)),
      print_edition: once({ all: [{ event: "world.act", actor: "kit", target: "press_button" }, { variable: "press_button", above: 0.5 },
        { variable: "at_press", above: 0.5 }] }, change("printed", 1),
        { action: "moltnet:dm", to: "agent:mara", content: "Print works finished the first edition." }),
    },
  };
  const project = {
    id: "press-shift", name: "Press shift", description: "Two newsroom agents trade messages, cross the street and print the morning edition.",
    sceneRenderer: "city", teams: [group("desk", "Copy desk", "office", "blue"), group("press", "Print works", "press", "gold")],
    people: [agent("mara", "Pica-4", "Editor", "desk"), agent("kit", "Spool-8", "Press operator", "press")],
    relations: [{ id: "edition", from: "mara", to: "kit", type: "Works with", note: "They prepare the first edition together." }],
    networks: [{ id: "daily", provider: "moltnet", server: { mode: "managed", url: "http://127.0.0.1:48164",
      listen: { bind: "127.0.0.1", port: 48164 }, store: { kind: "memory" }, auth: { mode: "open" } },
      rooms: [{ id: "newsroom", name: "Morning desk", visibility: "private", write_policy: "members", members: ["desk", "press"] }] }],
    liveSession: { ticks: 30, startMinute: 420, checks: [
      { variable: "printed", risesAbove: 0.5, agent: "kit", place: "press" },
    ] },
    worldFiles: { Simfile: yamlText(world) },
    liveDecisions: [
      decision("editor-brief", "mara", 0, say("The first edition is ready for the press.")),
      { ...decision("operator-reply", "kit", 1, say("Copy received. I have the morning plates.")),
        when: { message: { network: "daily", room: "newsroom", from: "mara" } } },
      decision("leave-desk", "kit", 2, { type: "set", variable: "dispatch", value: 1 }),
      decision("operate-press", "kit", 8, { type: "set", variable: "press_button", value: 1 }),
      { ...decision("rain-check", "mara", 9, say("Rain at the desk. Keep the bundles under cover.")),
        when: { variable: "weather_rain", above: 0.5 } },
    ],
  };
  const streets = streetContext(project), session = {};
  installStreetNavigation(world, session, streets, false);
  installPedestrianNavigation(project, world, session, streets);
  project.worldFiles.Simfile = streetWorldSource(world);
  configureWeather(project, { mode: "scripted", interval: 3 });
  return project;
}
