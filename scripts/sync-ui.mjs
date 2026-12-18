// Copies the shared Ember UI layer from Ember Music (ember-ui.css + lib/liquid.ts, the glassy-liquid glass),
// so all Ember apps keep one look. Notes keeps its own app.css/polish.css. Run: npm run sync-ui [path-to-Ember-Music]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(process.argv[2] || path.join(here, "../../Ember-Music"));
for (const f of ["src/renderer/src/styles/ember-ui.css", "src/renderer/src/lib/liquid.ts"]) {
  const from = path.join(src, f);
  if (!fs.existsSync(from)) {
    console.error("missing", from);
    process.exit(1);
  }
  fs.copyFileSync(from, path.join(here, "..", f));
  console.log("synced", f);
}
