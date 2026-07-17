// Stamp the module format onto each dist flavor so Node interprets the
// .js files correctly regardless of the consuming package's "type".
import { writeFileSync } from "node:fs"

writeFileSync("dist/cjs/package.json", JSON.stringify({ type: "commonjs" }) + "\n")
writeFileSync("dist/esm/package.json", JSON.stringify({ type: "module" }) + "\n")
