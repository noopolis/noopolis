// Parts of the V33 Export sheet that read other features: the world's picture and the recorded run.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { Icon } from "@noopolis/ui/react";
import { layoutCoverId, registryCoverIds } from "../simulation/catalog/index.ts";
import { onRunDownload, runDownload, WorldCover } from "../workbench/shared/index.ts";
import { skins } from "../worlds/contract/index.ts";

/** The world's committed picture (its own, else its city's), or the drawn thumbnail of this design. */
export function ExportCover({ project }: { project: Society }): React.JSX.Element {
  const coverId = registryCoverIds().has(project.id) ? project.id : project.worldLayout ? layoutCoverId(project.worldLayout) : undefined;
  return (
    <div className="v33-export-cover">
      <WorldCover project={project} kind={skins.resolve(project).id || "city"} coverId={coverId} label={project.name + " world"} />
    </div>
  );
}

/** The session recorder's run ZIP, shown only once the run has recorded ticks in this browser. */
export function ExportRunRow({ project }: { project: Society }): React.JSX.Element | null {
  const run = React.useSyncExternalStore(onRunDownload, () => runDownload(project.id));
  if (!run) return null;
  return (
    <>
      <h3>Recording</h3>
      <button type="button" className="v33-export-run" data-export-row="run" disabled={run.recording} onClick={run.start}>
        <Icon name="timeline" />
        <span>
          <b>{run.recording ? "Writing the run ZIP" : "Recorded run"}</b>
          <small>{project.id + "-run.zip · Playback, world record and agent records. Holds private messages and memories."}</small>
        </span>
        <Icon name="down" />
      </button>
    </>
  );
}
