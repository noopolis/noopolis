// The V33 Export sheet (Design-Board export, exportdesign, exportzip, exportgit, exportjson, exportready): the
// downloads listed first, then a tab for each with what the file holds, read from the design and the very files the
// download writes. Download design and Download project ZIP save the same files the old one-click Export did; GitHub
// opens the existing Send to GitHub review. Provider keys stay in this browser and never enter either file. The run
// ZIP shows only when the session recorder has a run to write.
import * as React from "react";
import { isHousehold, type Society } from "@noopolis/model";
import { Icon } from "@noopolis/ui/react";
import type { IconName } from "@noopolis/ui";
import { designFiles, download, loadExportTools } from "../simulation/export/index.ts";
import { ExportCover, ExportRunRow } from "./ExportParts.tsx";
import { openSendToGitHub } from "./SendToGitHubForm.tsx";

export type ExportTab = "design" | "zip" | "github";

export interface ExportSheetProps {
  project: Society;
  onClose(): void;
}

interface Contents { title: string; ok: boolean }

const plural = (n: number, one: string, many = one + "s"): string => n + " " + (n === 1 ? one : many);

/** The design's own counts: people, households, the other places and teams, and city rules. */
export function designCounts(project: Society): { people: number; households: number; places: number; rules: number } {
  const households = project.teams.filter((team) => isHousehold(team)).length;
  return { people: project.people.length, households, places: project.teams.length - households, rules: project.civics?.rulebook.rules.length ?? 0 };
}

/** What the editable design holds, counted from the design itself. */
export function designContents(project: Society): Contents[] {
  const { households, places, rules } = designCounts(project);
  return [
    { title: plural(project.people.length, "resident") + " and " + plural(households, "household"), ok: true },
    { title: plural(places, "place") + " and teams", ok: true },
    { title: rules ? plural(rules, "city rule") : "No city rules yet", ok: rules > 0 },
  ];
}

/** What the project ZIP holds, grouped from the file names the download writes. */
export function zipContents(names: readonly string[]): Contents[] {
  const spawnfiles = names.filter((name) => name === "Spawnfile" || name.endsWith("/Spawnfile")).length;
  const simfiles = names.filter((name) => /(^|\/)Simfile$/u.test(name)).length;
  const checks = names.filter((name) => /(^|\/)(checks?|tests?)\//u.test(name) || /check/iu.test(name.split("/").pop() ?? "")).length;
  const rest = names.length - spawnfiles - simfiles - checks - (names.includes("noopolis.json") ? 1 : 0);
  return [
    { title: "Editable design · noopolis.json", ok: names.includes("noopolis.json") },
    { title: spawnfiles || simfiles ? [simfiles && plural(simfiles, "Simfile"), spawnfiles && plural(spawnfiles, "Spawnfile")].filter(Boolean).join(" and ") : "No Simfile or Spawnfile generated", ok: spawnfiles + simfiles > 0 },
    { title: checks ? plural(checks, "project check") : "No project checks", ok: checks > 0 },
    { title: plural(Math.max(0, rest), "other file") + " · assets and scaffold", ok: rest > 0 },
  ];
}

function Checklist({ name, items }: { name: string; items: readonly Contents[] }): React.JSX.Element {
  return (
    <div className="v33-export-card" data-export-file={name}>
      <strong><Icon name="open" />{name}</strong>
      <ul>
        {items.map((item) => (
          <li key={item.title} data-ok={item.ok}><Icon name={item.ok ? "check" : "minus"} />{item.title}</li>
        ))}
      </ul>
    </div>
  );
}

function Row({ icon, title, sub, end, onClick, id }: { icon: IconName; title: string; sub: string; end: IconName; onClick(): void; id: string }): React.JSX.Element {
  return (
    <button type="button" className="v33-export-row" data-export-row={id} onClick={onClick}>
      <i><Icon name={icon} /></i>
      <span><b>{title}</b><small>{sub}</small></span>
      <Icon name={end} />
    </button>
  );
}

export function ExportSheet({ project, onClose }: ExportSheetProps): React.JSX.Element {
  const [tab, setTab] = React.useState<ExportTab | null>(null);
  const [ready, setReady] = React.useState<Partial<Record<ExportTab, string>>>({});
  const [files, setFiles] = React.useState<readonly string[] | null>(null);
  const [failed, setFailed] = React.useState<string | null>(null);
  const zipName = project.id + "-spawnfile.zip";
  const counts = designContents(project);
  const { people, households, places } = designCounts(project);
  const [sent, setSent] = React.useState<string | null>(null);

  // The ZIP's contents need the export tools, loaded on first use as the old one-click Export loaded them.
  React.useEffect(() => {
    if (tab !== "zip" || files || failed) return;
    let live = true;
    loadExportTools(project)
      .then(() => { if (live) setFiles(Object.keys(designFiles(project)).sort()); })
      .catch((error: unknown) => { if (live) setFailed(error instanceof Error ? error.message : String(error)); });
    return () => { live = false; };
  }, [tab, files, failed, project]);

  const saveDesign = (): void => { download(project, true); setReady((r) => ({ ...r, design: "JSON" })); };
  const saveZip = (): void => { download(project); setReady((r) => ({ ...r, zip: "ZIP" })); };
  const done = tab && ready[tab];

  return (
    <div className="v33-dock-panel v33-export-sheet" role="dialog" aria-label={"Export " + project.name} data-export-tab={tab ?? "list"} data-export-ready={done ? tab : undefined}>
      <header className="v33-dock-head">
        <div className="v33-dock-titles">
          <strong>{"Export " + project.name}</strong>
          <small>{[plural(people, "resident"), plural(households, "household"), plural(places, "place")].join(" · ")}</small>
        </div>
        <button type="button" className="v33-dock-close" aria-label="Close export" onClick={onClose}><Icon name="x" /></button>
      </header>
      <div className="v33-dock-body v33-export-body">
        <ExportCover project={project} />
        {tab === null ? (
          <>
            <h3>Download</h3>
            <div className="v33-export-group">
              <Row id="design" icon="document" title="Editable design" sub="noopolis.json · People, places and rules" end="right" onClick={() => setTab("design")} />
              <Row id="zip" icon="open" title="Project ZIP" sub="Design, assets, Simfile, Spawnfiles and checks" end="right" onClick={() => setTab("zip")} />
            </div>
            <h3>GitHub</h3>
            <div className="v33-export-group">
              <Row id="github" icon="code" title="Review project files" sub="Check instructions and private content before sharing." end="right" onClick={() => setTab("github")} />
            </div>
          </>
        ) : (
          <>
            <div className="v33-export-tabs" role="tablist" aria-label="Export as">
              {([["design", "Design"], ["zip", "Project ZIP"], ["github", "GitHub"]] as const).map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>
              ))}
            </div>
            {tab === "design" && <Checklist name="noopolis.json" items={counts} />}
            {tab === "zip" && (files ? <Checklist name={zipName} items={zipContents(files)} />
              : failed ? <p className="v33-export-note" role="alert">{"The project ZIP cannot be built: " + failed + " Download the editable design instead."}</p>
              : <p className="v33-export-note" aria-busy="true">Reading the files the ZIP holds</p>)}
            {tab === "github" && (
              <div className="v33-export-card">
                <strong><Icon name="code" />Review project files</strong>
                <p className="v33-export-note">Check instructions and private content before sending the project to a repository.</p>
              </div>
            )}
            {done ? (
              <div className="v33-export-ready" data-v33-export="ready"><strong><Icon name="check" />{"Download ready · " + done}</strong></div>
            ) : tab === "design" ? (
              <button type="button" className="v33-export-go" onClick={saveDesign}><Icon name="down" />Download design</button>
            ) : tab === "zip" ? (
              <button type="button" className="v33-export-go" onClick={saveZip} disabled={!files}><Icon name="down" />Download project ZIP</button>
            ) : (
              <button type="button" className="v33-export-go" onClick={() => openSendToGitHub(project, setSent)}><Icon name="code" />Review and send</button>
            )}
            {tab === "github" && sent && <p className="v33-export-note" role="status">{sent}</p>}
            <p className="v33-export-note">Check private content before sharing.</p>
          </>
        )}
        <ExportRunRow project={project} />
        <p className="v33-export-foot"><Icon name="key" />Keys excluded</p>
      </div>
    </div>
  );
}
