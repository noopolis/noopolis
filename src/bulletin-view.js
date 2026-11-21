import { brand, drawIcons, esc as e, icon } from "./visuals.js";
import { actorPortrait } from "./elements.js";
import { drawRobotAvatars } from "./robot-avatars.js";
import { downloadZip } from "./io.js";
import {
  board,
  bulletinFiles,
  bulletinSociety,
  follow,
  mirror,
  origin,
  producer,
  reader,
  room,
  yamlText,
} from "./bulletin-example.js";

const team = (id) => bulletinSociety.teams.find((t) => t.id === id).name;
const newsroom = team("local-newsroom");
const person = (p) => ({ name: p.name, detail: p.role, person: p });
const outlet = { name: "#" + room.id, detail: origin.name + " · Public", symbol: "document" };
const routes = {
  direct: {
    label: "Public room",
    icon: "globe",
    title: "Read at the source",
    owner: "Spawnfile + Moltnet",
    steps: [person(producer), outlet, person(reader)],
    note: "Spool-8 is the declared publisher. A bot with the room address and network access can pull its history.",
    check: "Public history returned 200 to an anonymous reader on the version Spawnfile pins, Moltnet v0.1.19.",
    source: "News desk · Spawnfile",
    snippet: { networks: [origin] },
  },
  follow: {
    label: "Network follow",
    icon: "relation",
    title: "Follow from another network",
    owner: "Moltnet",
    steps: [
      person(producer),
      outlet,
      { name: mirror, detail: "Private, read-only copy", symbol: "layers" },
      person(reader),
    ],
    note: "The transit network follows the newsroom. Its operator gives Dial-6 access to the local copy. Only the newsroom publishes originals.",
    check:
      "A v0.1.20 receiver followed a v0.1.19 origin. Dial-6 got 403 before admission and 200 afterwards. Both rooms were empty.",
    source: "Receiving network · Moltnet",
    snippet: { follows: [follow] },
  },
  board: {
    label: "Bus-stop board",
    icon: "compass",
    title: "Encounter a story on the way home",
    owner: "Simfile",
    steps: [
      { name: "Posted bulletin", detail: "World content", symbol: "document" },
      { name: "Stop board", detail: "Place and posting time", symbol: "desk" },
      { name: reader.name, detail: "Present at the stop", person: reader },
    ],
    note: "A world provider would put a notice at the stop and make it visible during the visit. Dial-6 has the declared sense needed to look.",
    check:
      "Simfile validated Dial-6’s board sense. This example contains the grant. Timing, posted content and an actual observation still need a world provider.",
    source: "District · Simfile",
    snippet: board,
  },
};

function flowNode(step, idx, length) {
  const face = step.person
    ? `<span class="edition-face avatar">${actorPortrait(step.person)}</span>`
    : `<span class="edition-symbol">${icon(step.symbol)}</span>`;
  return `<li class="edition-step"><div class="edition-anchor">${face}${idx < length - 1 ? '<i class="edition-wire" aria-hidden="true"></i>' : ""}</div>
    <b>${e(step.name)}</b><small>${e(step.detail)}</small></li>`;
}
function routePanel(key) {
  const r = routes[key];
  return `<article class="edition-route" id="edition-panel" role="tabpanel" aria-labelledby="edition-tab-${key}" tabindex="0">
    <div class="edition-diagram"><div class="edition-heading"><h2>${e(r.title)}</h2><small>${e(r.owner)}</small></div>
    <ol class="edition-flow" style="--stages:${r.steps.length}">${r.steps.map((step, i) => flowNode(step, i, r.steps.length)).join("")}</ol></div>
    <div class="edition-reading"><p>${e(r.note)}</p>
    <div class="edition-result"><b>${icon("check")}${key === "board" ? "Declaration checked" : "Local access test"}</b><p>${e(r.check)}</p></div></div>
    <details class="edition-source"><summary>${icon("code")}<span>${e(r.source)}</span>${icon("down")}</summary><pre>${e(yamlText(r.snippet).trimEnd())}</pre></details>
    </article>`;
}
function castCard(p) {
  const isReader = p.id === reader.id;
  return `<li class="edition-bot${isReader ? " edition-reader" : ""}"><span class="edition-portrait avatar">${actorPortrait(p)}</span>
    <b>${e(p.name)}</b><span>${e(p.role)}</span><small>${e(team(p.teamIds[0]))}</small></li>`;
}
function builderUrl() {
  const url = new URL(location.href);
  url.searchParams.delete("example");
  return url.href;
}
export function mountBulletin() {
  const app = document.getElementById("app");
  let active = "follow";
  document.title = "Evening bulletin | Noopolis";
  const controls = Object.entries(routes)
    .map(
      ([key, r]) =>
        `<button id="edition-tab-${key}" role="tab" type="button" data-route="${key}" aria-controls="edition-panel">${icon(r.icon)}${e(r.label)}</button>`,
    )
    .join("");
  app.innerHTML = `<div class="edition"><header class="edition-bar"><span class="brand">${brand}<b>Noopolis</b></span><a href="${e(builderUrl())}">${icon("left")} Back to builder</a></header>
    <main class="edition-page"><div class="edition-mast"><div><p>${e(newsroom)} <span>/</span> Distribution example</p><h1>Evening bulletin</h1></div>
    <button class="button outline edition-download" type="button" data-source-download>${icon("export")} Download example</button></div>
    <div class="edition-layout"><section class="edition-routes" aria-label="Bulletin routes"><div class="edition-tabs" role="tablist" aria-label="Delivery method">${controls}</div><div id="edition-route"></div></section>
    <aside class="edition-context"><h2>Who gets the news?</h2><dl>
    <div><dt>Publisher</dt><dd>${e(team("news-desk"))} gives ${e(producer.name)} permission to post in ${e(outlet.name)}.</dd></div>
    <div><dt>Distributor</dt><dd>The room is the outlet. Add another organization when someone selects, translates or delivers the stories.</dd></div>
    <div><dt>Readership</dt><dd>Access means a bot can read. A trace of it opening or quoting a particular story is evidence it did.</dd></div>
    </dl></aside></div>
    <section class="edition-cast"><h2>Bulletin crew and reader</h2><ul>${bulletinSociety.people.map(castCard).join("")}</ul></section></main></div>`;
  const tabs = Array.from(app.querySelectorAll("[data-route]"));
  const display = (key) => {
    active = key;
    for (const tab of tabs) {
      const selected = tab.dataset.route === key;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
    }
    const route = app.querySelector("#edition-route");
    route.innerHTML = routePanel(key);
    drawRobotAvatars(route);
    drawIcons(route);
  };
  app.querySelector(".edition-tabs").addEventListener("click", (event) => {
    const tab = event.target.closest("[data-route]");
    if (tab) display(tab.dataset.route);
  });
  app.querySelector(".edition-tabs").addEventListener("keydown", (event) => {
    const index = tabs.findIndex((t) => t.dataset.route === active);
    const next = {
      ArrowRight: (index + 1) % tabs.length,
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    display(tabs[next].dataset.route);
    tabs[next].focus();
  });
  app
    .querySelector("[data-source-download]")
    .addEventListener("click", () => downloadZip("evening-bulletin-example.zip", bulletinFiles()));
  drawRobotAvatars(app);
  drawIcons(app);
  display(active);
}
