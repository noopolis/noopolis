import { teamFields } from "../core/index.js";
import { summitWorld } from "./summit-worlds.js";
import {
  edition,
  newsWeek,
  newsroomPacket,
  programme,
  publicBriefs,
  sherpas,
  euBrief,
  topics,
} from "./summit-archive.js";

const wire = "summit-wire";
const room = (id, members) => ({ id, members, visibility: "private", write_policy: "members" });
function network(rooms) {
  return {
    id: wire,
    name: "Summit wire",
    provider: "moltnet",
    server: {
      mode: "managed",
      listen: { bind: "127.0.0.1", port: 18881 },
      auth: { mode: "open", public_read: false },
      store: { kind: "memory" },
      human_ingress: false,
      direct_messages: false,
    },
    rooms,
  };
}
function wireAgent(p, rooms) {
  p.surfaces = { moltnet: [{ network: wire, rooms: Object.fromEntries(rooms.map((r) => [r, { wake: "mentions" }])) }] };
  p.runtime = { name: "daimon", options: { engine: "codex", codex_policy: "workspace-no-network" } };
}
function role(id, name, role, team, instructions) {
  return {
    id,
    name,
    role,
    teamIds: [team],
    tools: [],
    instructions,
    story: "An authored simulation role in the Évian newsroom replay.",
    goal: instructions,
  };
}
function tie(s, from, type, to, note) {
  s.relations.push({ id: from + "-to-" + to, from, to, type, note });
}
export function isSummitReplay(s) {
  return s?.newsReplay?.edition === edition;
}
export function leadersIn(s) {
  return (s?.newsReplay?.leaders || [])
    .map((id) => s.people.find((p) => p.id === id))
    .filter((p) => p && Object.hasOwn(publicBriefs, p.teamIds[0]));
}
function withInterests(markdown = "", section) {
  const rest = markdown.replace(/(?:^|\n)## Simulation interests\n[\s\S]*?(?=\n## |$)/u, "").trimEnd();
  return (rest ? rest + "\n\n" : "") + section + "\n";
}
export function setInterests(s, groupId, keys) {
  if (!Object.hasOwn(publicBriefs, groupId)) return;
  const brief = publicBriefs[groupId];
  const scopes = [groupId, "commission-" + groupId];
  const selected = [...new Set(keys)].filter((k) => Object.hasOwn(topics, k));
  const section =
    "## Simulation interests\n\n" +
    (selected.map((k) => topics[k][0]).join(" · ") || "No interests selected.") +
    "\n\nScenario assumptions. Public background dated " + brief.date + ". [" +
    brief.title +
    "](" +
    brief.url +
    ")";
  for (const g of s.teams.filter((g) => scopes.includes(g.id))) g.prompt = withInterests(g.prompt, section);
  for (const p of s.people.filter((p) => scopes.includes(p.teamIds[0]))) {
    p.seed = withInterests(p.seed, section);
  }
  s.newsReplay.interests[groupId] = selected;
}
export function evianReplay() {
  const s = summitWorld("G7", {
    date: "15 June 2026",
    leaders: { "United Kingdom": "Keir Starmer" },
    nationalSource: "[Évian programme](" + programme + ")",
    membershipSource: "[Pre-summit sherpa meeting](" + sherpas + ")",
    euSources: ["[EU pre-summit briefing](" + euBrief + ")"],
  });
  const delegations = s.teams.slice();
  const leaders = s.people.slice();
  Object.assign(s, {
    id: "evian-newsroom",
    name: "G7 newsroom replay",
    description: "Évian, 15 June 2026. Use a week of news to forecast what the leaders will say.",
    newsReplay: {
      edition,
      cutoff: "2026-06-15",
      archive: structuredClone(newsWeek),
      leaders: leaders.map((p) => p.id),
      interests: {},
      forecasts: {},
    },
    prompt:
      "# Évian G7 simulation\n\nIt is 15 June 2026. The input window closed at the end of 14 June UTC. The newsroom issues a brief from its local archive. A delegation representative selects reports, a policy commission prepares advice and its leader drafts a possible public statement. Keep all discussion on the simulation's local wire. Cite dispatch IDs and mark predictions as hypothetical.\n\n[Programme](" +
      programme +
      ") · [Sherpa preparations](" +
      sherpas +
      ")\n",
  });
  const press = {
    ...teamFields("newsroom", "Summit newsroom", null, "coral"),
    summitRole:"press",
    groupType: "Organization",
    description: "A simulated newsroom reporting on the seven days before Évian.",
    mode: "hierarchical",
    leadId: "wire-editor",
    dynamics:
      "The archive reporter checks dates and sources. The editor sends attributed dispatches to the delegation representatives.",
    localRoomServers: true,
    networks: [network([room("press", ["wire-editor", "archive-reporter"])])],
    position: { x: 0, y: 0 },
  };
  const reporter = role(
    "archive-reporter",
    "Archive reporter",
    "News reporter",
    press.id,
    "Read the eight archived dispatches. Check the publication day and send selected facts with their GDELT record IDs to the wire editor.",
  );
  const editor = role(
    "wire-editor",
    "Wire editor",
    "News editor",
    press.id,
    "Check the reporter’s source and issue a short news brief on the private press wire for the summit representatives.",
  );
  reporter.seed = newsroomPacket();
  editor.seed = newsroomPacket();
  wireAgent(reporter, ["press"]);
  wireAgent(editor, ["press"]);
  s.teams.unshift(press);
  s.people.push(reporter, editor);
  tie(s, reporter.id, "Files with", editor.id, "File verified reports from the preceding week.");
  for (const [i, g] of delegations.entries()) {
    const groupLeaders = leaders.filter((p) => p.teamIds[0] === g.id),
      desk = "desk-" + g.id,
      commission = "commission-" + g.id;
    const rep = role(
      "sherpa-" + g.id,
      g.name + " sherpa",
      "Delegation representative",
      g.id,
      "Select relevant news from the press wire and brief the delegation’s policy commission. Identify an unresolved question and cite the dispatch IDs.",
    );
    const analyst = role(
      "rapporteur-" + g.id,
      g.name + " rapporteur",
      "Policy rapporteur",
      commission,
      "Assess the representative’s brief against the delegation’s published priorities. Send a recommendation and its uncertainty to the leader through the delegation room.",
    );
    const commissionTeam = {
      ...teamFields(commission, "Policy commission", g.id, "gold"),
      groupType: "Team",
      mode: "hierarchical",
      leadId: analyst.id,
      description: "A modeled advisory group for the " + g.name + " delegation.",
      dynamics: "The rapporteur weighs the evidence and offers a recommendation. The leader chooses what to say.",
      localRoomServers: true,
      networks: [network([room(desk, [analyst.id])])],
    };
    g.position = { x: ((i + 1) % 3) * 585, y: Math.floor((i + 1) / 3) * 560 };
    g.dynamics += " The sherpa reads the press wire and passes a brief to the modeled policy commission.";
    g.localRoomServers = true;
    g.networks = [network([room("press", [rep.id]), room(desk, [rep.id, ...groupLeaders.map((p) => p.id)])])];
    const brief = publicBriefs[g.id];
    wireAgent(rep, ["press", desk]);
    wireAgent(analyst, [desk]);
    s.teams.push(commissionTeam);
    s.people.push(rep, analyst);
    tie(s, editor.id, "Briefs", rep.id, "The representative receives the editor’s dated wire brief.");
    tie(s, rep.id, "Consults", analyst.id, "Select a dispatch for an assessment.");
    for (const p of groupLeaders) {
      delete p.position;
      p.goal = "Draft a hypothetical summit statement after considering the commission’s advice.";
      p.instructions =
        "Read the local delegation room, weigh the advice and draft a possible statement in your own simulation words. Name the supporting dispatch and keep uncertain claims explicit.";
      wireAgent(p, [desk]);
      tie(s, analyst.id, "Advises", p.id, "The policy commission advises the leader on the prepared statement.");
    }
    setInterests(s, g.id, brief.themes);
  }
  return s;
}

// A transparent, deterministic benchmark. Only the pre-summit archive and editable interests enter the ranking.
export function forecastBrief(s, leader) {
  const group = leader.teamIds[0],
    interests = (s.newsReplay.interests[group] || []).filter((k) => Object.hasOwn(topics, k));
  const archive = s.newsReplay.archive;
  const signals = archive.map((n) => ({ story: n, relevance: n.themes.filter((k) => interests.includes(k)).length }));
  const picked = signals
    .filter((n) => n.relevance > 0)
    .sort((a, b) => b.relevance - a.relevance || b.story.day.localeCompare(a.story.day))
    .slice(0, 2)
    .map((s) => s.story);
  const evidence = picked.length ? picked : archive.slice(-2);
  const ranking = Object.keys(topics).map((key) => ({
    key,
    weight: (interests.includes(key) ? 3 : 0) + evidence.filter((n) => n.themes.includes(key)).length,
  }));
  const chosen = ranking
    .filter((r) => r.weight > 0)
    .sort((a, b) => b.weight - a.weight || a.key.localeCompare(b.key))
    .slice(0, 2)
    .map((r) => r.key);
  return {
    themes: chosen,
    evidence: evidence.map((n) => n.id),
    representative: evidence.map((n) => n.title + " (" + n.day + ")").join(". ") + ".",
    commission: "Advise the delegation to " + chosen.map((k) => topics[k][1]).join(" and ") + ".",
    statement: "Our priorities are to " + chosen.map((k) => topics[k][1]).join(" and ") + ".",
  };
}
