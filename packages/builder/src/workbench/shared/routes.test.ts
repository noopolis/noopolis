import assert from "node:assert/strict";
import { test } from "vitest";
import { canonicalUrl, documentPage, libraryTabForUrl, libraryTabUrl, pageUrl } from "./routes.ts";

test("library subpaths resolve to the library page and expose their category tab", () => {
  const teams = new URL("http://127.0.0.1:55521/library/teams");
  assert.equal(documentPage(teams), "library");
  assert.equal(libraryTabForUrl(teams), "teams");
  assert.equal(canonicalUrl(teams), "http://127.0.0.1:55521/library/teams");
  assert.equal(pageUrl("home", teams.href), "http://127.0.0.1:55521/");
  assert.equal(libraryTabUrl("organizations", teams.href), "http://127.0.0.1:55521/library/organizations");

  const agents = new URL("http://127.0.0.1:55521/library/agents");
  assert.equal(documentPage(agents), "library");
  assert.equal(libraryTabForUrl(agents), "agents");
  assert.equal(canonicalUrl(agents), "http://127.0.0.1:55521/library/agents");

  const fileUrl = new URL("file:///app/offline.html?page=library&tab=societies");
  assert.equal(documentPage(fileUrl), "library");
  assert.equal(libraryTabForUrl(fileUrl), "societies");
  assert.equal(libraryTabUrl("teams", fileUrl.href), "file:///app/offline.html?page=library&tab=teams");
});
