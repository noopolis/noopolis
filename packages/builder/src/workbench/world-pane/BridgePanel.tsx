// The V33 Linked worlds panel (Design-Board v33 bridge), opened from the Systems overview: this world's link as the
// board draws it, sender above, the three steps between and receiver below, then what each side may read and write.
// Each card opens what it names: this world's Linked simulations sheet, or the other saved world itself. Observe
// opens the Events console where every receipt shows; Introduce opens the link's setup; Publish stays off, with why.
import * as React from "react";
import { createPortal } from "react-dom";
import type { Society } from "@noopolis/model";
import type { IconName } from "@noopolis/ui";
import { Icon } from "@noopolis/ui/react";
import { linkWorlds, OPEN_LINKS_EVENT, useWorldLinks } from "../shared/index.ts";
import { bridgeView, OPEN_BRIDGE_EVENT, type BridgeSide } from "./linked-worlds-model.ts";
import { SystemsArt } from "./SystemsArt.tsx";
import { OPEN_SYSTEMS_EVENT } from "./systems-panel-model.ts";

const openLinks = (): void => { window.dispatchEvent(new Event(OPEN_LINKS_EVENT)); };

function Side({ side, close }: { side: BridgeSide; close(): void }): React.JSX.Element {
  // The other world opens through the app's own project action; this world's side opens its link sheet.
  const other = !side.here && side.id ? { "data-action": "open-society", "data-id": side.id } : {};
  return <button type="button" className="v33-sys-card" data-bridge-side={side.role.toLowerCase()} {...other}
    onClick={() => { if (side.here || !side.id) { close(); openLinks(); } }}>
    <SystemsArt kind={side.role === "Sender" ? "instruments" : "services"} off={!side.id} />
    <span><b>{side.role} · {side.name}</b><small>{side.detail}</small></span>
    <Icon name="right" />
  </button>;
}

function Step({ icon, name, title, act, disabled }: { icon: IconName; name: string; title: string; act(): void; disabled?: boolean }): React.JSX.Element {
  return <button type="button" className="v33-bridge-step" data-bridge-step={name.toLowerCase()} title={title} disabled={disabled} onClick={act}>
    <Icon name={icon} /><span>{name}</span>
  </button>;
}

function BridgePanel({ project, close }: { project: Society; close(): void }): React.JSX.Element {
  const sentinel = React.useRef<HTMLSpanElement>(null);
  const [host, setHost] = React.useState<Element | null>(null);
  React.useLayoutEffect(() => setHost(sentinel.current?.closest(".map-panel") ?? null), []);
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent): void => { if (event.key === "Escape") { event.preventDefault(); close(); } };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close]);
  const links = useWorldLinks(), worlds = linkWorlds();
  const view = bridgeView(project, links, (id) => worlds.find((world) => world.id === id)?.name ?? "A removed world");
  const observe = (): void => { close(); document.querySelector<HTMLButtonElement>('.live-dock button[aria-label="Show events console"]')?.click(); };
  const panel = (
    <section className="v33-systems-panel v33-bridge" role="region" aria-label="Linked worlds" data-bridge={view.status.toLowerCase().replace(" ", "-")}>
      <header>
        <button type="button" className="v33-sys-icon" aria-label="Back to Systems overview"
          onClick={() => { close(); window.dispatchEvent(new Event(OPEN_SYSTEMS_EVENT)); }}><Icon name="left" /></button>
        <div><strong>Linked worlds · {view.status}</strong><small>{view.subtitle}</small></div>
        <button type="button" className="v33-sys-icon" aria-label="Close Linked worlds" onClick={close}><Icon name="x" /></button>
      </header>
      <div className="v33-sys-body">
        <Side side={view.sender} close={close} />
        <div className="v33-bridge-steps">
          <Step icon="vitals" name="Observe" title="Open Events, where every update received shows" act={observe} disabled={!view.link} />
          <Icon name="right" />
          <Step icon="plus" name="Introduce" title="Set up or change the weather link" act={() => { close(); openLinks(); }} />
          <Icon name="right" />
          <Step icon="globe" name="Publish" title="This build publishes no news across worlds" act={() => {}} disabled />
        </div>
        <Side side={view.receiver} close={close} />
        <div className="v33-sys-field" data-sys-field="read"><small>Read permission</small><b>{view.read}</b></div>
        <div className="v33-sys-field" data-sys-field="write"><small>Write permission</small><b>{view.write}</b></div>
        <p className="v33-bridge-note">Separate permissions. No shared agent memories.</p>
      </div>
    </section>
  );
  return <><span ref={sentinel} hidden />{host && createPortal(panel, host)}</>;
}

/** Mounts the panel while it is open: the Systems overview's Linked simulations row opens it through one window event. */
export function BridgeHost({ project }: { project: Society }): React.JSX.Element | null {
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    const show = (): void => setOpen(true);
    window.addEventListener(OPEN_BRIDGE_EVENT, show);
    return () => window.removeEventListener(OPEN_BRIDGE_EVENT, show);
  }, []);
  const close = React.useCallback(() => setOpen(false), []);
  return open ? <BridgePanel project={project} close={close} /> : null;
}
