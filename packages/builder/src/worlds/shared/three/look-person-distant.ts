import { gaitKinds } from "../layout/index.ts";
import type { CityMesh } from "./city-mesh.ts";
import { hair, lookPart, lower, shell, shin, shoes, skin, sleeve, tinted } from "./look-kit.ts";

// Below 16 pixels the entire head spans about two pixels. Keep the two-tone silhouette,
// clothes, stride and individual colours in a single shared draw, with no kit download.
export function distantPerson(child: boolean): CityMesh {
  return lookPart(child ? "person/tiny/child" : "person/tiny", [gaitKinds.person, .099], m => {
    const radius = child ? .074 : .06, jaw = child ? .796 : .824;
    shell(m, "y", [[0, .404, 0, .068, .097], [0, .494, 0, .071, .096]], lower, 4);
    shell(m, "y", [[0, .474, 0, .076, .097], [.004, .712, 0, .079, .098], [0, .788, 0, .053, .087]], tinted, 4);
    shell(m, "y", [[0, .78, 0, .037, .033], [.019, jaw + .014, 0, radius, radius], [.012, .914, 0, radius, radius]], skin, 4);
    shell(m, "y", [[-.008, .884, 0, radius, radius], [.001, .961, 0, radius * .85, radius * .9]], hair, 4);
    for (const sign of [-1, 1]) {
      const arm = sign * .124, leg = sign * .052;
      shell(m, "y", [[.019, .352, arm, .021, .016], [-.016, .599, arm, .03, .024]], sleeve, 4);
      shell(m, "y", [[-.016, .592, arm, .03, .024], [-.005, .764, arm, .04, .024]], tinted, 4);
      shell(m, "y", [[.028, 0, leg, .073, .034], [.013, .054, leg, .047, .032]], shoes, 4);
      shell(m, "y", [[0, .043, leg, .036, .034], [.009, .249, leg, .038, .036]], shin, 4);
      shell(m, "y", [[.009, .249, leg, .038, .036], [0, .447, leg, .056, .046]], lower, 4);
    }
  });
}
