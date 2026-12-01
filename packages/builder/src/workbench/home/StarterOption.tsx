// One choice on the Projects page: a saved project (compact row) or a preset (uniform cover card).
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
  meta?: string | undefined;
  className?: string | undefined;
  society?: Society | null | undefined;
}

export function StarterOption({ action, id, icon, title, detail, meta, className = "", society }: StarterOptionProps): React.JSX.Element {
  const skin = society && skins.resolve(society);
  return (
    <button type="button" data-action={action} data-id={id} className={"starter-option " + className}>
      {society && skin ? (
        <WorldCover project={society} kind={skin.id} label="" />
      ) : society ? (
        <span className="diagram-slot"><SocietyPreview society={society} /></span>
      ) : (
        <i className="starter-symbol">
          <Icon name={icon} />
        </i>
      )}
      <span className="starter-body">
        <strong className="starter-title">
          <span>{title}</span>
          <Icon name="right" />
        </strong>
        <small className="starter-detail">{detail}</small>
        {meta && <span className="starter-meta">{meta}</span>}
      </span>
    </button>
  );
}
