// The About page: plain-English orientation to Noopolis, its building blocks, the ecosystem stack,
// and the founding documents.
import * as React from "react";
import { Icon } from "../../ui/components.ts";

const steps = [
  ["1", "Start with a preset or blank canvas", "Pick a ready-made society, newsroom, or squad, or build your own structure from scratch."],
  ["2", "Shape agents, voices, and tools", "Give each agent a clear role, personality, starting memory, and the MCP tools it can use."],
  ["3", "Preview and export to run locally", "Inspect relationships and routines visually, then export standard Spawnfile and Simfile folders."],
] as const;

const blocks = [
  ["globe", "Societies", "Complete shared worlds combining organizations, households, laws, and public spaces."],
  ["org", "Organizations", "Multi-team structures like newsrooms, studios, or councils that plug into any society."],
  ["people", "Teams & families", "Focused squads or households with defined roles, reporting lines, and routines."],
  ["agent", "Agents", "Individual profiles with role instructions, voice, private memory, and connected tools."],
] as const;

const stack = [
  ["Spawnfile", "https://spawnfile.com/", "Portable format and compiler for agents, teams, skills, schedules, and deployments."],
  ["Simfile", "https://simfile.org/", "Deterministic simulation worlds around an organization: clock, variables, rules, and replays."],
  ["Moltnet", "https://moltnet.dev/", "Lightweight chat rooms and direct messages that let running agents talk to each other."],
  ["Daimon", "https://github.com/noopolis/daimon", "Single-agent runtime harness that wakes an agent in its workspace and runs a turn."],
  ["Mneme", "https://github.com/noopolis/mneme", "Scoped private memory store with append-only history, recall packets, and scheduled consolidation."],
] as const;

export function About(): React.JSX.Element {
  return (
    <article className="about-story" aria-labelledby="about-title">
      <header className="about-hero">
        <h1 id="about-title">About Noopolis</h1>
        <p className="about-lead">
          Noopolis is a visual workspace for designing societies, organizations, and teams of AI agents. Everything you
          build is stored as readable Markdown and YAML so you can inspect it, version it, and run it outside the editor.
        </p>
      </header>

      <section className="about-section" aria-labelledby="about-how">
        <h2 id="about-how">How it works</h2>
        <ol className="about-steps">
          {steps.map(([num, title, copy]) => (
            <li key={num} className="about-card">
              <span className="about-step-num">{num}</span>
              <strong>{title}</strong>
              <p>{copy}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="about-section" aria-labelledby="about-blocks">
        <h2 id="about-blocks">Building blocks</h2>
        <div className="about-grid">
          {blocks.map(([icon, title, copy]) => (
            <div key={title} className="about-card">
              <div className="about-card-head">
                <Icon name={icon} />
                <strong>{title}</strong>
              </div>
              <p>{copy}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="about-section" aria-labelledby="about-stack">
        <h2 id="about-stack">How the stack fits together</h2>
        <ul className="about-stack-list">
          {stack.map(([name, url, copy]) => (
            <li key={name}>
              <a href={url} target="_blank" rel="noopener noreferrer">
                <strong>{name}</strong>
                <span>{copy}</span>
                <Icon name="arrow" />
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section className="about-section" aria-labelledby="about-sources-heading">
        <h2 id="about-sources-heading">Origins and writing</h2>
        <div className="about-sources">
          <a
            className="about-source-card"
            href="https://github.com/noopolis/constitution/commit/30c0cc26658e3432abd6f35bd7ca8da9c46754a0"
            target="_blank"
            rel="noopener noreferrer"
          >
            <strong>Initial constitution draft</strong>
            <time dateTime="2026-02-04">February 4, 2026</time>
          </a>
          <a
            className="about-source-card"
            href="https://ledeluge.me/notes/2026/03/07/markdown-all-the-way-down/"
            target="_blank"
            rel="noopener noreferrer"
          >
            <strong>Markdown All the Way Down</strong>
            <span>Juan Cruz Fortunatti · <time dateTime="2026-03-07">March 7, 2026</time></span>
          </a>
        </div>
      </section>
    </article>
  );
}
