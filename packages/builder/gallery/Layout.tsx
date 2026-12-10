import * as React from "react";
import { Group, Item } from "./parts.tsx";

// The app dev server the frames load; `?app=http://localhost:1234` points them elsewhere.
const app = new URLSearchParams(location.search).get("app") ?? "http://localhost:55531";
const pages = [
  ["Projects (home)", "/"], ["Library", "/library"], ["About", "/about"],
] as const;

// One page of the real app at desktop size, shrunk to fit.
const Frame = ({ title, path }: { title: string; path: string }): React.JSX.Element => (
  <div className="gallery-frame"><iframe title={title} src={app + path} loading="lazy" /></div>
);

// The page chrome as the running app draws it: top bar, side navigation, work area. The frames load the app's own dev
// server, so these are the real pages with this browser's projects, not copies.
export function Layout(): React.JSX.Element {
  const [project, setProject] = React.useState("");
  const [shown, setShown] = React.useState("");
  return (
    <Group id="layout" title="Page layout" intro={"Header, side navigation and work area, live from the app at " + app + ". Start it with pnpm dev if the frames are empty."}>
      {pages.map(([title, path]) => <Item key={path} label={title + " " + path}><Frame title={title} path={path} /></Item>)}
      <Item label="A project (top bar, rail, world, panels)">
        {shown ? <Frame title="Project" path={"/canvas?project=" + encodeURIComponent(shown)} /> : (
          <form className="gallery-frame gallery-frame-ask" onSubmit={(event) => { event.preventDefault(); setShown(project.trim()); }}>
            <label>Project id<input value={project} onChange={(event) => setProject(event.target.value)} placeholder="amsterdam-26de516c" /></label>
            <button type="submit" className="button outline" disabled={!project.trim()}>Load the workspace</button>
            <small>It runs a whole city, so it loads only on request.</small>
          </form>
        )}
      </Item>
    </Group>
  );
}
