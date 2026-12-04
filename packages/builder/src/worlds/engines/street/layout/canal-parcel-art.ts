import { citySolids } from "../../../shared/layout/city-solids.ts";
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import { house, workplace } from "./city-buildings.ts";
import type { StreetDressing } from "./street-dressing.ts";
import type { StreetBuilding } from "./street-scene.ts";

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const apron = .92;

// Facade trim and the stoop can occupy the front apron. Party walls, rear
// walls and the roof stay within the parcel, regardless of the kit's trim.
export function drawCanalParcel(mesh: CitySolids, place: StreetBuilding, dressing?: StreetDressing): void {
  const draft = citySolids();
  const style = dressing && { ...dressing, roofName() {} };
  (place.kind === "house" ? house : workplace)(draft, place, style);
  const { x, z, side, shell: { width, depth, base, height } } = place;
  const [left, right] = [x - width / 2, x + width / 2];
  const near = z - depth / 2 - (side > 0 ? apron : 0);
  const far = z + depth / 2 + (side < 0 ? apron : 0);
  const top = base + height;
  const lintel = place.entrance[1] + 1.08;
  const draftTop = draft.owners.get(place.id)?.max[1] ?? top;
  const roofScale = Math.min(1, (top - lintel) / Math.max(top - lintel, draftTop - lintel));
  // Reserve a visible gable above the canal house cornice. Fitting the
  // entire facade with one scale would squeeze its upper storeys down.
  const dutch = dressing?.architecture === "amsterdam";
  const canalHouse = place.kind === "house" && dutch;
  const eave = top - 1.0;
  function elevation(y: number): number {
    if (y <= lintel) return y;
    if (!canalHouse) return lintel + (y - lintel) * roofScale;
    if (y <= top) return lintel + (y - lintel) * (eave - lintel) / (top - lintel);
    return eave + (y - top) * (top - eave) / (draftTop - top);
  }

  mesh.ground(x, (near + far) / 2, width, far - near, .329, dressing?.architecture === "amsterdam" ? "#ad8a74" : "#c2b9a7");
  place.shell.first = mesh.vertexCount;
  for (const face of draft.faces) {
    const points = face.points.map(([px, py, pz]) => {
      // Fit rear window frames inside the lot without flattening their layers
      // onto the brick. Keep the entrance face and its stoop at full depth.
      const rear = dutch && side*(pz!-z) > 0 ? z + (pz!-z)*depth/(depth+.32) : pz!;
      return [clamp(px!,left,right), elevation(py!), clamp(rear,near,far)];
    });
    mesh.surface(points, face.paint, face.owner);
  }
  place.anchor = [place.anchor[0], elevation(place.anchor[1]), place.anchor[2]];
  mesh.tag(place.id);
  dressing?.roofName(mesh, place);
  mesh.tag(null);
  place.shell.end = mesh.vertexCount;
}
