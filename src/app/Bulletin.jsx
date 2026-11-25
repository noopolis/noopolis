import * as React from "react";
import { createRoot } from "react-dom/client";
import { pageUrl } from "../routes.js";
import { downloadZip } from "../io.js";
import { Icon } from "./Controls.jsx";
import { Portrait } from "./Portrait.jsx";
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
} from "../bulletin-example.js";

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
    check:
      "Public history returned 200 to an anonymous reader on the version Spawnfile pins, Moltnet v0.1.19.",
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

function RoutePanel({ name }) {
  const r = routes[name];
  return (
    <article
      className="edition-route"
      id="edition-panel"
      role="tabpanel"
      aria-labelledby={"edition-tab-" + name}
      tabIndex={0}
    >
      <div className="edition-diagram">
        <div className="edition-heading">
          <h2>{r.title}</h2>
          <small>{r.owner}</small>
        </div>
        <ol className="edition-flow" style={{ "--stages": r.steps.length }}>
          {r.steps.map((step, i) => (
            <li className="edition-step" key={step.name}>
              <div className="edition-anchor">
                {step.person ? (
                  <span className="edition-face avatar">
                    <Portrait agent={step.person} />
                  </span>
                ) : (
                  <span className="edition-symbol">
                    <Icon name={step.symbol} />
                  </span>
                )}
                {i < r.steps.length - 1 && <i className="edition-wire" aria-hidden="true" />}
              </div>
              <b>{step.name}</b>
              <small>{step.detail}</small>
            </li>
          ))}
        </ol>
      </div>
      <div className="edition-reading">
        <p>{r.note}</p>
        <div className="edition-result">
          <b>
            <Icon name="check" />
            {name === "board" ? "Declaration checked" : "Local access test"}
          </b>
          <p>{r.check}</p>
        </div>
      </div>
      <details className="edition-source">
        <summary>
          <Icon name="code" />
          <span>{r.source}</span>
          <Icon name="down" />
        </summary>
        <pre>{yamlText(r.snippet).trimEnd()}</pre>
      </details>
    </article>
  );
}

function Bulletin() {
  const [active, setActive] = React.useState("follow");
  const tabs = React.useRef(null);
  const keys = Object.keys(routes);
  function navigate(event) {
    const i = keys.indexOf(active);
    const next = {
      ArrowRight: (i + 1) % keys.length,
      ArrowLeft: (i + keys.length - 1) % keys.length,
      Home: 0,
      End: keys.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setActive(keys[next]);
    tabs.current.children[next].focus();
  }
  return (
    <div className="edition">
      <header className="edition-bar">
        <span className="brand">
          <span className="brand-mark" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <b>Noopolis</b>
        </span>
        <a href={pageUrl("map")}>
          <Icon name="left" /> Back to builder
        </a>
      </header>
      <main className="edition-page">
        <div className="edition-mast">
          <div>
            <p>
              {newsroom} <span>/</span> Distribution example
            </p>
            <h1>Evening bulletin</h1>
          </div>
          <button
            className="button outline edition-download"
            type="button"
            data-source-download=""
            onClick={() => downloadZip("evening-bulletin-example.zip", bulletinFiles())}
          >
            <Icon name="export" /> Download example
          </button>
        </div>
        <div className="edition-layout">
          <section className="edition-routes" aria-label="Bulletin routes">
            <div
              className="edition-tabs"
              role="tablist"
              aria-label="Delivery method"
              ref={tabs}
              onKeyDown={navigate}
            >
              {keys.map((key) => (
                <button
                  type="button"
                  key={key}
                  id={"edition-tab-" + key}
                  role="tab"
                  data-route={key}
                  aria-controls="edition-panel"
                  aria-selected={key === active}
                  tabIndex={key === active ? 0 : -1}
                  onClick={() => setActive(key)}
                >
                  <Icon name={routes[key].icon} />
                  {routes[key].label}
                </button>
              ))}
            </div>
            <div id="edition-route">
              <RoutePanel key={active} name={active} />
            </div>
          </section>
          <aside className="edition-context">
            <h2>Who gets the news?</h2>
            <dl>
              <div>
                <dt>Publisher</dt>
                <dd>
                  {team("news-desk")} gives {producer.name} permission to post in {outlet.name}.
                </dd>
              </div>
              <div>
                <dt>Distributor</dt>
                <dd>
                  The room is the outlet. Add another organization when someone selects, translates or
                  delivers the stories.
                </dd>
              </div>
              <div>
                <dt>Readership</dt>
                <dd>
                  Access means a bot can read. A trace of it opening or quoting a particular story is evidence
                  it did.
                </dd>
              </div>
            </dl>
          </aside>
        </div>
        <section className="edition-cast">
          <h2>Bulletin crew and reader</h2>
          <ul>
            {bulletinSociety.people.map((p) => (
              <li key={p.id} className={"edition-bot" + (p.id === reader.id ? " edition-reader" : "")}>
                <span className="edition-portrait avatar">
                  <Portrait agent={p} />
                </span>
                <b>{p.name}</b>
                <span>{p.role}</span>
                <small>{team(p.teamIds[0])}</small>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}

export function mountBulletin() {
  document.title = "Evening bulletin | Noopolis";
  createRoot(document.getElementById("app")).render(<Bulletin />);
}
