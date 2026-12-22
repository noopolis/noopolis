// The fitted clothes of a loaded character (person-glb-fit.ts), worked out once when it loads and shared by everyone
// who wears it: an authored character is fitted in place, a customizable base once for each set of garments it can show.
import { Mesh, type BufferGeometry, type Object3D } from "three";
import { fitPersonClothing, garmentRe } from "./person-glb-fit.ts";
import type { PersonCharacter } from "./person-glb.ts";

export interface FittedClothes {
  /** Puts the shared geometry of the garments a clone shows on it. Its body shape and colours stay its own. */
  dress(wearer: Object3D): void;
  dispose(): void;
}

const garmentsShown = (scene: Object3D): string => {
  const names: string[] = [];
  scene.traverseVisible((node) => { if (node instanceof Mesh && garmentRe.test(node.name)) names.push(node.name); });
  return names.sort().join();
};
const pause = (): Promise<void> => new Promise((done) => { setTimeout(done, 0); });

export async function fitClothes(character: PersonCharacter, clone: (scene: Object3D) => Object3D): Promise<FittedClothes> {
  const custom = character.info.customization, sets = new Map<string, Map<string, BufferGeometry>>();
  if (!custom) {
    fitPersonClothing(character.scene);
    return { dress: () => undefined, dispose: () => undefined };
  }
  const optional = custom.optional.map((layer) => custom.wardrobe[layer]).filter((name): name is string => !!name && garmentRe.test(name));
  for (let worn = 0; worn < 1 << optional.length; worn++) {
    await pause();
    const model = clone(character.scene);
    model.traverse((node) => { const i = optional.indexOf(node.name); if (i >= 0) node.visible = (worn & (1 << i)) !== 0; });
    sets.set(garmentsShown(model), fitPersonClothing(model));
  }
  return {
    dress: (wearer) => {
      const fitted = sets.get(garmentsShown(wearer));
      if (fitted) wearer.traverse((node) => { if (node instanceof Mesh) node.geometry = fitted.get(node.name) ?? node.geometry; });
    },
    dispose: () => { for (const set of sets.values()) for (const geometry of set.values()) geometry.dispose(); },
  };
}
