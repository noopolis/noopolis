// Shared card component for the Preset Chooser (clickable button) and the Library grid (article with actions).
import * as React from "react";

export interface PresetCardProps {
  as?: "article" | "button";
  className?: string | undefined;
  ariaLabel?: string | undefined;
  dataAction?: string | undefined;
  dataId?: string | undefined;
  dragProps?: React.HTMLAttributes<HTMLElement> | undefined;
  cover?: React.ReactNode;
  leading?: React.ReactNode;
  title: string;
  headerEnd?: React.ReactNode;
  description?: string | undefined;
  meta?: string | undefined;
  extra?: React.ReactNode;
  actions?: React.ReactNode;
}

export function PresetCard({
  as = "article",
  className = "",
  ariaLabel,
  dataAction,
  dataId,
  dragProps,
  cover,
  leading,
  title,
  headerEnd,
  description,
  meta,
  extra,
  actions,
}: PresetCardProps): React.JSX.Element {
  const classes = ("preset-card " + (as === "button" ? "preset-card-choice " : "") + className).trim();

  if (as === "button") {
    return (
      <button type="button" className={classes} data-action={dataAction} data-id={dataId} aria-label={ariaLabel}>
        {cover}
        <span className="preset-info">
          <span className="preset-name">
            <span className="preset-title-row">
              {leading}
              <strong className="preset-card-title">{title}</strong>
            </span>
            {headerEnd}
          </span>
          {description && <span className="preset-desc">{description}</span>}
          {meta && <span className="preset-counts">{meta}</span>}
        </span>
      </button>
    );
  }

  return (
    <article className={classes} aria-label={ariaLabel ?? title} {...dragProps}>
      {cover}
      <div className="preset-info">
        <div className="preset-name">
          <div className="preset-title-row">
            {leading}
            <h2>{title}</h2>
          </div>
          {headerEnd}
        </div>
        {description && <p className="preset-desc">{description}</p>}
        {meta && <div className="preset-counts">{meta}</div>}
        {extra}
        {actions && <div className="card-actions">{actions}</div>}
      </div>
    </article>
  );
}
