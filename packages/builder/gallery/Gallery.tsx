import * as React from "react";
import { Buttons, Strays } from "./Buttons.tsx";
import { Calendar } from "./Calendar.tsx";
import { Cards } from "./Cards.tsx";
import { Controls } from "./Controls.tsx";
import { Foundations } from "./Foundations.tsx";
import { Layout } from "./Layout.tsx";
import { Surfaces } from "./Surfaces.tsx";
import { Tables } from "./Tables.tsx";
import { Timeline } from "./Timeline.tsx";

const sections = [
  ["colors", "Colours"], ["type", "Type"], ["space", "Space"], ["glass", "Glass"], ["icons", "Icons"], ["buttons", "Buttons"],
  ["controls", "Controls"], ["cards", "Cards"], ["panels", "Panels"], ["text-parts", "Section text"], ["settings", "Settings"], ["tables", "Tables"], ["timeline", "Timeline"], ["calendar", "Calendar"],
  ["dialogs", "Dialogs"], ["layout", "Page layout"], ["strays", "Not shared yet"],
] as const;

// Every shared part from @noopolis/ui, as the app draws it.
export function Gallery(): React.JSX.Element {
  return (
    <div className="gallery">
      <nav className="gallery-nav" aria-label="Parts">
        <strong>Noopolis UI</strong>
        {sections.map(([id, label]) => <a key={id} href={"#" + id}>{label}</a>)}
      </nav>
      <main className="gallery-main">
        <header>
          <h1>Noopolis UI</h1>
          <p className="gallery-intro">Every part from @noopolis/ui, drawn with the app's own stylesheet. Screens compose these and never restyle them.</p>
        </header>
        <Foundations />
        <Buttons />
        <Controls />
        <Cards />
        <Surfaces />
        <Tables />
        <Timeline />
        <Calendar />
        <Layout />
        <Strays />
      </main>
    </div>
  );
}
