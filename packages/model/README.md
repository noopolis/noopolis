# @noopolis/model

The Noopolis project document as a DOM-free TypeScript library: schema and
types (zod), validation, the skin registry, Simfile world packages and the
Spawnfile export.

```ts
import { validateSociety, compileProject, type Society } from "@noopolis/model";
import { readSource } from "@noopolis/model/folder"; // Node only

const society: Society = validateSociety(JSON.parse(text).society);
const files = compileProject(society, liveSession);
```

`compileProject` takes the preview session builder as a function. The
Noopolis editor supplies one built from its street geometry.

MIT licensed.
