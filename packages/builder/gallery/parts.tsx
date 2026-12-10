import * as React from "react";

// One labelled sample on the page.
export const Item = ({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }): React.JSX.Element =>
  <div className={"gallery-item" + (wide ? " is-wide" : "")}><span className="gallery-label">{label}</span>{children}</div>;

// One part family: a heading, a line on when to use it and its samples.
// `stage` puts the samples over a city picture, so glass surfaces show what they blur.
export function Group({ id, title, intro, stage, children }: { id: string; title: string; intro?: string; stage?: boolean; children: React.ReactNode }): React.JSX.Element {
  return (
    <section className="gallery-group" id={id} aria-labelledby={id + "-title"}>
      <h2 id={id + "-title"}>{title}</h2>
      {intro && <p className="gallery-intro">{intro}</p>}
      <div className={"gallery-row" + (stage ? " gallery-stage" : "")}>{children}</div>
    </section>
  );
}
