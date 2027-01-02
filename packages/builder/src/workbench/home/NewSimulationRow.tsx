// One quiet row in the New simulation picker: crisp thumbnail, title, summary, and in-place expansion with
// truthful scenario question, population/clock facts, Inspect or change line, single Start button, and inline Options.
import * as React from "react";
import { Icon } from "@noopolis/ui/react";
import type { NewSimItem } from "./new-simulation-items.ts";
import { startClockLine } from "./setup-start.ts";

export interface NewSimulationRowProps {
  item: NewSimItem;
  isOpen: boolean;
  optionsOpen: boolean;
  rowTitle: string;
  rowCount: string;
  whoText: string;
  startBtnLabel: string;
  clock: { stepSeconds: number; startMinute: number } | null;
  triggerRef(node: HTMLButtonElement | null): void;
  optionsBtnRef?: React.RefObject<HTMLButtonElement> | undefined;
  onToggle(): void;
  onKeyDown(event: React.KeyboardEvent<HTMLButtonElement>): void;
  onLaunch(): void;
  onToggleOptions(): void;
  optionsPanel?: React.ReactNode;
}

export function NewSimulationRow({
  item,
  isOpen,
  optionsOpen,
  rowTitle,
  rowCount,
  whoText,
  startBtnLabel,
  clock,
  triggerRef,
  optionsBtnRef,
  onToggle,
  onKeyDown,
  onLaunch,
  onToggleOptions,
  optionsPanel,
}: NewSimulationRowProps): React.JSX.Element {
  const panelId = "ns-panel-" + item.choiceId.replace(/[^a-zA-Z0-9_-]/g, "-");
  return (
    <article
      role="listitem"
      className={"ns-row" + (isOpen ? " is-open" : "")}
      data-scene-choice={item.choiceId}
      data-open={isOpen ? "true" : "false"}
    >
      <button
        ref={triggerRef}
        type="button"
        className="ns-row-trigger"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={onToggle}
        onKeyDown={onKeyDown}
      >
        <div className="ns-thumb-frame">
          <img className="ns-thumb" data-picker-cover={item.thumbSrc} alt="" width="84" height="52" decoding="async" draggable={false} />
        </div>

        <div className="ns-row-main">
          <div className="ns-row-title-line">
            <strong
              id={isOpen ? "starter-title" : undefined}
              tabIndex={isOpen ? -1 : undefined}
              className="ns-row-name"
            >
              {rowTitle}
            </strong>
            <span className="ns-kind">{item.badge}</span>
            <span className="ns-mobile-count">{rowCount}</span>
          </div>
          <p className="ns-row-summary">{item.description}</p>
        </div>

        <div className="ns-row-meta">
          <span className="ns-count">{rowCount}</span>
          <span className="ns-place">{item.placeLabel}</span>
        </div>

        <span className="ns-chevron" aria-hidden="true">
          <Icon name="down" />
        </span>
      </button>

      <div
        ref={(node) => {
          if (node) node.inert = !isOpen;
        }}
        id={panelId}
        className="ns-expand"
        aria-hidden={!isOpen}
      >
        <div className="ns-expand-inner">
          <div className="ns-detail-grid">
            <div className="ns-facts-col">
              <p className="ns-question">{item.question}</p>

              <dl className="ns-facts">
                <div className="ns-fact">
                  <dt>Who</dt>
                  <dd>{isOpen ? whoText : item.countLabel}</dd>
                </div>
                <div className="ns-fact">
                  <dt>Where &amp; when</dt>
                  <dd>{item.placeLabel} · {isOpen ? startClockLine(clock) : "Day 1"}</dd>
                </div>
                <div className="ns-fact">
                  <dt>Inspect or change</dt>
                  <dd>{item.inspectChange}</dd>
                </div>
              </dl>

              <div className="ns-actions">
                <button
                  type="button"
                  className="ns-btn-primary"
                  data-start-scene={isOpen ? "" : undefined}
                  disabled={!isOpen}
                  tabIndex={isOpen ? 0 : -1}
                  onClick={onLaunch}
                >
                  <span>Start {isOpen ? startBtnLabel : item.shortName}</span>
                  <Icon name="right" />
                </button>

                <button
                  ref={isOpen ? optionsBtnRef : undefined}
                  type="button"
                  className={"ns-btn-secondary" + (optionsOpen && isOpen ? " is-active" : "")}
                  disabled={!isOpen}
                  tabIndex={isOpen ? 0 : -1}
                  aria-expanded={optionsOpen && isOpen}
                  onClick={(event) => {
                    event.stopPropagation();
                    onToggleOptions();
                  }}
                >
                  <Icon name="cog" />
                  <span>{optionsOpen && isOpen ? "Hide options" : "Options"}</span>
                </button>
              </div>
            </div>

            <div className="ns-cover-col">
              <div className="ns-cover-frame">
                <img className="ns-cover" data-picker-cover={item.thumbSrc} alt="" width="264" height="165" decoding="async" draggable={false} />
              </div>
            </div>
          </div>

          {optionsPanel}
        </div>
      </div>
    </article>
  );
}
