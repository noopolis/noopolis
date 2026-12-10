import * as React from "react";
import { Menu } from "@base-ui/react/menu";
import { Icon } from "../../icons/Icon.tsx";
import { fitTabs, type TabFit } from "./tab-fit.ts";

export interface PanelTab<T extends string = string> { id: T; label: React.ReactNode }

export interface PanelTabsProps<T extends string = string> {
  tabs: readonly PanelTab<T>[];
  current: T | undefined;
  label: string;
  // Called with the picked tab; a panel driven by the action dispatcher names its action instead.
  onPick?: ((id: T) => void) | undefined;
  action?: string | undefined;
  className?: string | undefined;
}

const sameFit = (a: TabFit, b: TabFit): boolean => a.more.length === b.more.length && a.shown.every((index, at) => b.shown[at] === index);

/**
 * The row of text tabs under a side panel's header. Tabs that do not fit the panel's width go under a More menu at
 * the end of the row; the current tab always shows. Hidden tabs stay in the row, out of sight, so the menu presses
 * the very button a visible tab would be.
 */
export function PanelTabs<T extends string>({ tabs, current, label, onPick, action, className }: PanelTabsProps<T>): React.JSX.Element {
  const row = React.useRef<HTMLDivElement>(null);
  const buttons = React.useRef<(HTMLButtonElement | null)[]>([]);
  const more = React.useRef<HTMLButtonElement>(null);
  const [fit, setFit] = React.useState<TabFit>(() => ({ shown: tabs.map((_, index) => index), more: [] }));
  const currentIndex = tabs.findIndex((tab) => tab.id === current);
  const names = tabs.map((tab) => tab.id).join("\u0000");

  React.useLayoutEffect(() => {
    const nav = row.current;
    if (!nav) return;
    const measure = (): void => {
      const style = getComputedStyle(nav);
      const room = nav.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const widths = buttons.current.slice(0, tabs.length).map((button) => button?.offsetWidth ?? 0);
      const next = fitTabs(widths, room, parseFloat(style.columnGap) || 0, more.current?.offsetWidth ?? 0, currentIndex);
      setFit((old) => (sameFit(old, next) ? old : next));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [names, currentIndex, tabs.length]);

  const hidden = new Set(fit.more);
  const press = (index: number): void => buttons.current[index]?.click();
  return (
    <div ref={row} className={className ? "ds-tabs " + className : "ds-tabs"}>
      <div className="ds-tabs-list" role="tablist" aria-label={label}>
        {tabs.map(({ id, label: name }, index) => (
          <button key={id} ref={(button) => { buttons.current[index] = button; }} type="button" role="tab" aria-selected={current === id}
            className={(current === id ? "current" : "") + (hidden.has(index) ? " is-overflow" : "")} tabIndex={hidden.has(index) ? -1 : undefined}
            aria-hidden={hidden.has(index) || undefined}
            data-action={action} data-id={action ? id : undefined} onClick={onPick && (() => onPick(id))}>
            {name}
          </button>
        ))}
      </div>
      <Menu.Root>
        <Menu.Trigger ref={more} className={"ds-tabs-more" + (fit.more.length ? "" : " is-overflow")} aria-label={"More " + label.toLowerCase()}
          tabIndex={fit.more.length ? undefined : -1} aria-hidden={fit.more.length ? undefined : true}>
          More<Icon name="down" />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner sideOffset={6} align="end" className="ui-dropdown-positioner">
            <Menu.Popup className="ui-dropdown-menu" aria-label={"More " + label.toLowerCase()}>
              {fit.more.map((index) => (
                <Menu.Item key={tabs[index]?.id} className="ui-dropdown-option" onClick={() => press(index)}>
                  <span className="t-clip">{tabs[index]?.label}</span>
                </Menu.Item>
              ))}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </div>
  );
}
