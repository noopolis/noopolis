// The evening bulletin page: three ways one newsroom story reaches a reader, with the declarations behind each.
import * as React from "react";
import type { Person } from "@noopolis/model";
import { downloadZip, loadExportTools } from "../../simulation/export/index.ts";
import { Icon } from "../../ui/components.ts";
import type { IconName } from "../../ui/index.ts";
import { AppLink, pageUrl, Portrait } from "../shared/index.ts";
import { bulletinExample, bulletinFiles, yamlText } from "../../simulation/catalog/index.ts";

// One stage on a route: an agent with its portrait, or a place with a symbol.
type Step = { name: string; detail: string } & ({ person: Person } | { symbol: IconName });
interface Route {
  label: string;
  icon: IconName;
  title: string;
  owner: string;
  steps: Step[];
  note: string;
  check: string;
  source: string;
  snippet: unknown;
}
type RouteName = "direct" | "follow" | "board";

const person = (p: Person): Step => ({ name: p.name, detail: p.role, person: p });

// The page's routes, worked out from the Times Square example the first time the page draws.
interface BulletinPage { team: (id: string | undefined) => string; outlet: Step; routes: Record<RouteName, Route> }
let page: BulletinPage | undefined;
function bulletinPage(): BulletinPage {
  if (page) return page;
  const { society, origin, room, producer, follow, mirror, board, reader } = bulletinExample();
  const team = (id: string | undefined): string => society.teams.find((t) => t.id === id)?.name ?? "";
  const outlet: Step = { name: "#" + room.id, detail: origin.name + " · Public", symbol: "document" };
  const routes: Record<RouteName, Route> = {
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
  return page = { team, outlet, routes };
}

function RoutePanel({ name }: { name: RouteName }): React.JSX.Element {
  const r = bulletinPage().routes[name];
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
        <ol className="edition-flow" style={{ "--stages": r.steps.length } as React.CSSProperties}>
          {r.steps.map((step, i) => (
            <li className="edition-step" key={step.name}>
              <div className="edition-anchor">
                {"person" in step ? (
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

const keys: RouteName[] = ["direct", "follow", "board"];

export function Bulletin(): React.JSX.Element {
  const { team, outlet, routes } = bulletinPage();
  const { society, producer, reader } = bulletinExample();
  const [active, setActive] = React.useState<RouteName>("follow");
  const tabs = React.useRef<HTMLDivElement>(null);
  function navigate(event: React.KeyboardEvent<HTMLDivElement>): void {
    const i = keys.indexOf(active);
    const moves: Record<string, number> = {
      ArrowRight: (i + 1) % keys.length,
      ArrowLeft: (i + keys.length - 1) % keys.length,
      Home: 0,
      End: keys.length - 1,
    };
    const next = moves[event.key];
    const key = next === undefined ? undefined : keys[next];
    if (next === undefined || !key) return;
    event.preventDefault();
    setActive(key);
    const tab = tabs.current?.children[next];
    if (tab instanceof HTMLElement) tab.focus();
  }
  return (
    <div className="edition">
      <header className="edition-bar">
        <span className="brand">
          <b>Noopolis</b>
        </span>
        <AppLink href={pageUrl("map")}>
          <Icon name="left" /> Back to builder
        </AppLink>
      </header>
      <main className="edition-page">
        <div className="edition-mast">
          <div>
            <p>
              {team("local-newsroom")} <span>/</span> Distribution example
            </p>
            <h1>Evening bulletin</h1>
          </div>
          <button
            className="button outline edition-download"
            type="button"
            data-source-download=""
            onClick={() => void loadExportTools().then(() => downloadZip("evening-bulletin-example.zip", bulletinFiles()))}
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
            {society.people.map((p) => (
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
