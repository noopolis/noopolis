// One choice on the Projects page: a saved project or a preset, drawn as its world cover, its society
// diagram or its kind's symbol.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { Icon } from "../../ui/components.ts";
import type { IconName } from "../../ui/index.ts";
import { skins } from "../../worlds/contract/index.ts";
import { SocietyPreview, WorldCover } from "../shared/index.ts";

export interface StarterOptionProps {
  action: string;
  id: string;
  icon: IconName;
  title: string;
  detail: string;
  className?: string | undefined;
  society?: Society | null | undefined;
}

export function StarterOption({ action, id, icon, title, detail, className = "", society }: StarterOptionProps): React.JSX.Element {
  const skin = society && skins.resolve(society);
  return (
    <button type="button" data-action={action} data-id={id} className={"starter-option " + className}>
      {society && skin?.architecture ? (
        <WorldCover project={society} kind={skin.id} label="" />
      ) : society ? (
        <span className="diagram-slot"><SocietyPreview society={society} /></span>
      ) : (
        <i className="starter-symbol">
          <Icon name={icon} />
        </i>
      )}
      <span>
        <strong>{title}</strong>
        <small>{detail}</small>
      </span>
      <Icon name="right" />
    </button>
  );
}
