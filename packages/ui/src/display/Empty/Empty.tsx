import * as React from "react";
import type { IconName } from "../../icons/index.ts";
import { Icon } from "../../icons/Icon.tsx";

// What a section shows when it has nothing yet: an icon and a line of guidance in a dashed box.
export function Empty({ icon, children }: { icon: IconName; children: React.ReactNode }): React.JSX.Element {
  return <p className="ds-empty"><Icon name={icon} /><span>{children}</span></p>;
}
