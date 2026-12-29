import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { blankProject, copyProject, registryDocument } from "./projects.ts";

test("only new simulations of cities with cars start with accidents on", () => {
  const berlin = registryDocument("society/berlin");
  assert.equal(berlin.liveSession?.accidents, true);
  assert.equal(blankProject("Town", "society", "doral").liveSession?.accidents, true);
  assert.equal(blankProject("Old town", "society", "rome").liveSession?.accidents, undefined);
  assert.equal(registryDocument("society/pompeii").liveSession?.accidents, undefined);
  delete berlin.liveSession!.accidents;
  assert.equal(validateSociety(berlin).liveSession?.accidents, undefined);
  berlin.liveSession!.accidents = false;
  assert.equal(copyProject(berlin, "Visit").liveSession?.accidents, false);
});
