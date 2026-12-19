// The V33 Team graph at the society root: featured places, the society hub and its first household, joined by ties.
// Every node uses the app's own select action (it inspects), and the hub's chevron opens the full group editor, so the Add palette, tools, wires and agents strip stay one press away.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { CanvasIcon } from "@noopolis/ui/react";
import { Avatar } from "../shared/index.ts";
import type { CanvasGraph } from "./canvas.ts";
import type { TeamOverviewModel } from "./team-overview.ts";

export interface TeamOverviewProps {
  project: Society;
  model: TeamOverviewModel;
  selected: string | null | undefined;
  onGraph(graph: CanvasGraph | null): void;
  onAllGroups(): void;
}

const MIN = 0.5, MAX = 1.5;
const clamp = (n: number): number => Math.max(MIN, Math.min(MAX, n));
const ART_ICON = { bank: "bank", hall: "org", work: "desk" } as const;
interface Tie { d: string; tone: "city" | "home" }

// Curved ties from each port to the next row, measured in the stage's own (unscaled) coordinates.
function ties(stage: HTMLElement): Tie[] {
  const at = (el: Element): { x: number; y: number } => {
    const box = el.getBoundingClientRect(), root = stage.getBoundingClientRect(), k = root.width / stage.offsetWidth || 1;
    return { x: (box.left + box.width / 2 - root.left) / k, y: (box.top + box.height / 2 - root.top) / k };
  };
  const one = (sel: string): Element | null => stage.querySelector(sel);
  const curve = (a: { x: number; y: number }, b: { x: number; y: number }): string => {
    const mid = (a.y + b.y) / 2;
    return `M${a.x} ${a.y}C${a.x} ${mid} ${b.x} ${mid} ${b.x} ${b.y}`;
  };
  const hubIn = one("[data-tie=hub-in]"), hubOut = one("[data-tie=hub-out]"), homeIn = one("[data-tie=home-in]"), fork = one("[data-tie=fork]");
  const out: Tie[] = [];
  if (hubIn) for (const el of stage.querySelectorAll("[data-tie=place]")) out.push({ d: curve(at(el), at(hubIn)), tone: "city" });
  if (hubOut && homeIn) out.push({ d: curve(at(hubOut), at(homeIn)), tone: "home" });
  if (fork) for (const el of stage.querySelectorAll("[data-tie=member]")) out.push({ d: curve(at(fork), at(el)), tone: "home" });
  return out;
}

export function TeamOverview({ project: s, model, selected, onGraph, onAllGroups }: TeamOverviewProps): React.JSX.Element {
  const pane = React.useRef<HTMLDivElement>(null), stage = React.useRef<HTMLDivElement>(null);
  const [scale, setScale] = React.useState(1), [lines, setLines] = React.useState<Tie[]>([]);
  const fitScale = React.useCallback((): number => {
    const host = pane.current, body = stage.current;
    if (!host || !body) return 1;
    // Room left between the stage's top offset and the zoom row with the playback bar under it.
    const top = body.parentElement?.offsetTop ?? 0, pad = parseFloat(getComputedStyle(body.parentElement ?? body).paddingTop) || 0;
    const room = { w: host.clientWidth - 16, h: host.clientHeight - top - pad - 150 };
    return clamp(Math.min(1, room.w / body.offsetWidth, room.h / body.offsetHeight));
  }, []);
  React.useLayoutEffect(() => {
    const host = pane.current, body = stage.current;
    if (!host || !body) return;
    setScale(fitScale());
    setLines(ties(body));
    const observer = new ResizeObserver(() => setLines(ties(body)));
    observer.observe(body);
    const graph: CanvasGraph = {
      draw: () => setLines(ties(body)), clear: () => undefined, sync: () => undefined, portsRendered: () => undefined,
      resize: () => setLines(ties(body)),
      fit: () => setScale(fitScale()),
      zoom: (step) => setScale((now) => clamp(Math.round((now + step) * 100) / 100)),
    };
    onGraph(graph);
    return () => { observer.disconnect(); onGraph(null); };
  }, []);
  const chosen = (id: string): string => (id === selected ? " chosen" : "");
  const { hub, places, household } = model;
  return <div className="v33-graph" ref={pane} data-graph-overview=""><div className="v33g-body">
    <div className="v33g-scroll">
      <div className="v33g-stage" ref={stage} style={{ "--v33g-scale": String(scale) } as React.CSSProperties}>
        <svg className="v33g-ties" aria-hidden="true">{lines.map((tie, i) => <path key={i} d={tie.d} data-tone={tie.tone} />)}</svg>
        <div className="v33g-places">{places.map((place) =>
          <button key={place.id} type="button" className={"v33g-place" + chosen(place.id)} data-action="select" data-id={place.id}
            aria-label={"Inspect " + place.name + ", " + place.detail} aria-pressed={place.id === selected}>
            <span className="v33g-art" data-art={place.art} />
            <span className="v33g-place-text"><b><CanvasIcon name={ART_ICON[place.art]} />{place.name}</b><small>{place.detail}</small></span>
            <i className="v33g-port" data-tie="place" /></button>)}
        </div>
        <div className="v33g-hub">
          <i className="v33g-port" data-tie="hub-in" />
          <button type="button" className="v33g-hub-main" data-action="select" data-id={hub.id} aria-label={"Inspect " + hub.name + ", " + hub.detail}>
            <CanvasIcon name="globe" /><span><b>{hub.name}</b><small>{hub.detail}</small></span></button>
          <button type="button" className="v33g-hub-open" aria-label="Open all groups" title="Open all groups" onClick={onAllGroups}>
            <CanvasIcon name="right" /></button>
          <i className="v33g-port" data-tie="hub-out" />
        </div>
        <section className={"v33g-home" + chosen(household.id)} aria-label={household.name}>
          <i className="v33g-port" data-tie="home-in" />
          <button type="button" className="v33g-home-head" data-action="select" data-id={household.id}
            aria-label={"Inspect " + household.name + " and view its members"} aria-pressed={household.id === selected}>
            <b><CanvasIcon name="home" />{household.name}</b><span>View members<CanvasIcon name="right" /></span></button>
          <i className="v33g-port v33g-fork" data-tie="fork" />
          <div className="v33g-members">{household.members.map((m) =>
            <button key={m.id} type="button" className={"v33g-member" + chosen(m.id)} data-action="select" data-id={m.id}
              aria-label={"Inspect " + m.person.name + ", " + m.role} aria-pressed={m.id === selected}>
              <i className="v33g-port" data-tie="member" />
              <Avatar society={s} agent={m.person} /><span><b>{m.name}</b><small>{m.role}</small></span></button>)}
          </div>
        </section>
      </div>
    </div>
    <div className="v33g-bottom">
      <div className="v33g-zoom" role="group" aria-label="Graph zoom">
        <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => setScale((n) => clamp(n - 0.1))}><CanvasIcon name="minus" /></button>
        <output aria-live="polite" aria-label="Zoom level">{Math.round(scale * 100)}%</output>
        <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => setScale((n) => clamp(n + 0.1))}><CanvasIcon name="plus" /></button>
        <i />
        <button type="button" aria-label="Fit view" title="Fit view" onClick={() => setScale(fitScale())}><CanvasIcon name="fit" /></button>
      </div>
      <span className="v33g-hint">{selected && selected !== s.id ? "Choose another node" : "Select a node to see ties"}</span>
    </div>
  </div></div>;
}
