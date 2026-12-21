// The About page: plain-English orientation to Noopolis, its building blocks, the ecosystem stack,
// and the founding documents.
import * as React from "react";
import { Card, Chip, Icon, PresetCard } from "@noopolis/ui/react";
import { pageUrl } from "../shared/index.ts";

function noticeHref(file: string): string {
  return typeof location === "undefined" ? "./" + file : new URL(file, pageUrl("home")).href;
}

const steps = [
  ["1", "Start with a preset", "Pick a ready-made society, newsroom, or squad, or build your own structure from scratch."],
  ["2", "Shape agents and tools", "Give each agent a clear role, personality, starting memory, and the MCP tools it can use."],
  ["3", "Preview and export", "Inspect relationships and routines visually, then export standard Spawnfile and Simfile folders."],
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
        <div className="about-steps">
          {steps.map(([num, title, copy]) => (
            <PresetCard key={num} leading={<Chip tone="brand">{num}</Chip>} title={title} description={copy} />
          ))}
        </div>
      </section>

      <section className="about-section" aria-labelledby="about-blocks">
        <h2 id="about-blocks">Building blocks</h2>
        <div className="about-grid">
          {blocks.map(([icon, title, copy]) => (
            <PresetCard key={title} leading={<span className="card-inline-icon"><Icon name={icon} /></span>} title={title} description={copy} />
          ))}
        </div>
      </section>

      <section className="about-section" aria-labelledby="about-stack">
        <h2 id="about-stack">How the stack fits together</h2>
        <Card className="about-links">
          {stack.map(([name, url, copy]) => (
            <a key={name} href={url} target="_blank" rel="noopener noreferrer">
              <strong>{name}</strong>
              <span>{copy}</span>
              <Icon name="arrow" />
            </a>
          ))}
        </Card>
      </section>

      <section className="about-section" aria-labelledby="about-sources-heading">
        <h2 id="about-sources-heading">Origins and writing</h2>
        <Card className="about-links">
          <a href="https://github.com/noopolis/constitution/commit/30c0cc26658e3432abd6f35bd7ca8da9c46754a0" target="_blank" rel="noopener noreferrer">
            <strong>Initial constitution draft</strong>
            <time dateTime="2026-02-04">February 4, 2026</time>
            <Icon name="arrow" />
          </a>
          <a href="https://ledeluge.me/notes/2026/03/07/markdown-all-the-way-down/" target="_blank" rel="noopener noreferrer">
            <strong>Markdown All the Way Down</strong>
            <span>Juan Cruz Fortunatti · <time dateTime="2026-03-07">March 7, 2026</time></span>
            <Icon name="arrow" />
          </a>
        </Card>
      </section>

      <section className="about-section" aria-labelledby="about-notices-heading">
        <h2 id="about-notices-heading">Credits and third-party notices</h2>
        <Card className="about-links">
          <a href={noticeHref("third-party-notices.txt")} target="_blank" rel="noopener noreferrer">
            <strong>Third-party notices and licenses</strong>
            <span>OpenStreetMap, Copernicus WorldDEM-30, AWS Terrain Tiles, Google GNM, MakeHuman/MPFB2, ProcThreeTree, fictional AI portraits and bundled libraries</span>
            <Icon name="arrow" />
          </a>
          <a href={noticeHref("font-license.txt")} target="_blank" rel="noopener noreferrer">
            <strong>DM Sans font license</strong>
            <span>SIL Open Font License 1.1</span>
            <Icon name="arrow" />
          </a>
        </Card>
      </section>
    </article>
  );
}
