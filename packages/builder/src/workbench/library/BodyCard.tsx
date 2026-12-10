// One body look on the Library's Bodies page: three bodies wearing it, how it moves, and a way to add it to the
// open world's mix. Looks only.
import * as React from "react";
import { bodyFamilies, bodyLook, isBodyLookId, isSimulation, type Society } from "@noopolis/model";
import { Icon } from "../../ui/components.ts";
import type { LibraryItem } from "../../simulation/catalog/index.ts";
import { BodyMixEditor, ModelPortrait, PresetCard, addToBodyMix } from "../shared/index.ts";

export function BodyCard({ item, project }: { item: LibraryItem; project: Society | null | undefined }): React.JSX.Element | null {
  if (!isBodyLookId(item.id)) return null;
  const look = bodyLook(item.id);
  const family = bodyFamilies.find((f) => f.id === look.family)?.name ?? look.family;
  const inMix = project?.bodyLooks?.mix.some((entry) => entry.look === look.id);
  return (
    <PresetCard
      as="article"
      className="gold body-card"
      ariaLabel={look.name}
      cover={<span className="body-card-cover"><ModelPortrait art={{ kind: "look", look: look.id }} size={192} /></span>}
      title={look.name}
      description={look.description}
      meta={family + " · " + look.motion}
      actions={project && isSimulation(project) ? (
        <button type="button" className={"button preset-add " + (inMix ? "outline" : "ink")} disabled={inMix}
          onClick={() => addToBodyMix(project, look.id)}>
          <Icon name={inMix ? "check" : "plus"} />{inMix ? "In this world's mix" : "Add to world mix"}
        </button>
      ) : undefined}
    />
  );
}

export function BodiesHead({ project }: { project: Society | null | undefined }): React.JSX.Element | null {
  if (!project || !isSimulation(project)) return null;
  return (
    <section className="body-mix-panel" aria-label={"Body looks of " + project.name}>
      <h2>{project.name}: population mix</h2>
      <BodyMixEditor project={project} />
    </section>
  );
}
