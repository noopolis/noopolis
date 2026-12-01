import { defineProject } from "vitest/config";
import { project } from "../../vitest.shared.ts";

export default defineProject(project({
  test: { name: "noopolis", include: ["{bin,server,scripts,e2e,exports}/**/*.test.{js,ts}"] },
}));
