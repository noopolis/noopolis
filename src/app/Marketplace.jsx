import * as React from "react";
import { marketplaceRepository } from "#marketplace-organizations";
import { assetKinds } from "../catalog.js";
import { categories, collectionIntro, marketplaceCollections } from "../marketplace-collections.js";
import { destinations } from "../preset-panel.js";
import { Action, Icon } from "./Controls.jsx";

import { MarketCard } from "./MarketplaceCard.jsx";

export function Marketplace({ data, project, ui, onCategory }) {
  const [query, setQuery] = React.useState("");
  const [tab, label] = categories.find(([id]) => id === ui.presetTab) || categories[1];
  const groups = marketplaceCollections(data, project);
  const normalized = query.trim().toLowerCase();
  const items = groups[tab].filter((item) => {
    const root = item.teams?.find((t) => t.id === item.root);
    return [item.name, item.description || root?.description].join(" ").toLowerCase().includes(normalized);
  });
  const target = ui.presetParent ?? ui.focus;
  function chooseCategory(id) {
    setQuery("");
    onCategory(id);
  }
  return (
    <section className="marketplace-page">
      <header className="marketplace-head">
        <div>
          <Icon name="marketplace" />
          <h1>Marketplace</h1>
        </div>
        <p>Find organizations, teams and tools for your project.</p>
        <details className="market-submit">
          <summary>Submit an organization</summary>
          <p>
            Add your exported <code>noopolis.json</code> or team <code>Spawnfile</code> in a new folder under{" "}
            <code>marketplace/organizations/</code>. Run <code>npm run build</code> to preview it, then submit
            the folder in a pull request.
          </p>
          {marketplaceRepository && (
            <p className="contribution-links">
              <a
                href={marketplaceRepository + "/tree/HEAD/marketplace/organizations"}
                target="_blank"
                rel="noopener noreferrer"
              >
                View example folders
              </a>
              <a href={marketplaceRepository + "/compare"} target="_blank" rel="noopener noreferrer">
                Open a pull request
              </a>
            </p>
          )}
        </details>
      </header>
      <div className="collection-layout">
        <label className="market-category-select">
          Category
          <select
            aria-label="Marketplace category"
            value={tab}
            onChange={(e) => chooseCategory(e.target.value)}
          >
            {categories.map(([id, name]) => (
              <option key={id} value={id}>
                {name} ({groups[id].length})
              </option>
            ))}
          </select>
        </label>
        <nav aria-label="Marketplace categories" className="collection-tabs">
          {categories.map(([id, name, symbol]) => (
            <button
              key={id}
              type="button"
              data-id={id}
              aria-pressed={tab === id}
              className={tab === id ? "chosen" : ""}
              onClick={() => chooseCategory(id)}
            >
              <Icon name={symbol} />
              <span>{name}</span>
              <small>{groups[id].length}</small>
            </button>
          ))}
        </nav>
        <div className="collection-content">
          <header>
            <div>
              <h2>{label}</h2>
              <p>{collectionIntro(tab, project)}</p>
            </div>
            {assetKinds[tab] && (
              <Action
                action="create-asset"
                id={tab}
                label={"New " + assetKinds[tab].toLowerCase()}
                icon="plus"
                className="button outline"
              />
            )}
          </header>
          <label className="market-search project-search">
            <Icon name="search" />
            <input
              type="search"
              value={query}
              aria-label={"Search " + label.toLowerCase()}
              placeholder={"Search " + label.toLowerCase()}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          {project && !assetKinds[tab] && !["societies", "simulation"].includes(tab) && (
            <label className="marketplace-target">
              {tab === "skins" ? "Apply skin to" : "Add groups inside"}
              <select
                key={project.id}
                id="preset-parent"
                defaultValue={target === project.id ? "" : target || ""}
              >
                {destinations(project)
                  .filter(([id]) => !project.rootGroupId || id !== project.id)
                  .map(([id, name]) => (
                    <option key={id} value={id === project.id ? "" : id}>
                      {name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <div className="collection-grid">
            {items.map((item) => (
              <MarketCard key={item.id} item={item} tab={tab} project={project} />
            ))}
            {!items.length && (
              <p>
                {normalized
                  ? "No matches. Try another search."
                  : tab === "projects"
                    ? "Other projects saved in this browser appear here."
                    : "Saved presets appear here when you save a group or society."}
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
