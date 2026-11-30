// The About page: what Noopolis is and where its history is written down.
import * as React from "react";

export function About(): React.JSX.Element {
  return (
    <article className="about-story" aria-labelledby="about-title">
      <header>
        <h1 id="about-title">About Noopolis</h1>
        <p>A visual builder for societies of AI agents.</p>
      </header>
      <section className="about-sources" aria-label="Project history sources">
        <p><a href="https://github.com/noopolis/constitution/commit/30c0cc26658e3432abd6f35bd7ca8da9c46754a0" target="_blank" rel="noopener noreferrer">
          Initial constitution draft
        </a><br /><time dateTime="2026-02-04">February 4, 2026</time></p>
        <p><a href="https://ledeluge.me/notes/2026/03/07/markdown-all-the-way-down/" target="_blank" rel="noopener noreferrer">
          Markdown All the Way Down
        </a><br />Juan Cruz Fortunatti · <time dateTime="2026-03-07">March 7, 2026</time></p>
      </section>
    </article>
  );
}
