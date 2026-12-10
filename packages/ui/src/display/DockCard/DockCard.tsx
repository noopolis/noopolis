import * as React from "react";
import { Icon } from "../../icons/Icon.tsx";
import type { IconName } from "../../icons/index.ts";

export interface DockCardProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "title"> {
  // The picture on the left: a rendered model, an illustration or an icon.
  art: React.ReactNode;
  title: string;
  detail?: string | undefined;
  // The hover affordance on the right.
  mark?: IconName | undefined;
  wide?: boolean | undefined;
  // Extra attributes such as data-* hooks the dispatcher reads.
  data?: Record<string, string | undefined> | undefined;
}

// One entry of a dock list: art, a title, at most two lines of detail and an affordance. Long names wrap,
// long details clamp, so nothing in a card overflows at any width.
export function DockCard({ art, title, detail, mark = "plus", wide, className, data, ...button }: DockCardProps): React.JSX.Element {
  return (
    <button type="button" {...button} {...data} className={"dock-card" + (className ? " " + className : "")}>
      <span className={"dock-card-art" + (wide ? " wide" : "")} aria-hidden="true">{art}</span>
      <span className="dock-card-text">
        <strong>{title}</strong>
        {detail && <small>{detail}</small>}
      </span>
      <span className="dock-card-mark" aria-hidden="true"><Icon name={mark} /></span>
    </button>
  );
}
