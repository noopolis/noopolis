import { defineProject } from "vitest/config";
import { project } from "../../vitest.shared.ts";

export default defineProject(project({
  test: { name: "builder", include: ["src/**/*.test.{js,ts}", "scripts/**/*.test.{js,ts}"] },
}));
