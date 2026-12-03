// Fails when the phone bundle (dist-mobile, from `npm run build:mobile`) is too big: the entry
// script and its static imports must gzip under 250 KB and carry no terminal/editor code.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const LIMIT = 250 * 1024;
const dist = join(dirname(fileURLToPath(import.meta.url)), "..", "dist-mobile");
// The daemon serves /m/ from index.html (mobile.rs); a build that emits anything else answers 503.
if (!existsSync(join(dist, "index.html")) || existsSync(join(dist, "mobile.html"))) {
  console.error("check-mobile-size: dist-mobile must contain index.html and no mobile.html (run npm run build:mobile)");
  process.exit(1);
}
const html = readFileSync(join(dist, "index.html"), "utf8");
const refs = [...html.matchAll(/(?:src|href)="\/m\/([^"]+\.(?:js|css))"/g)].map((m) => m[1]);
if (!refs.length) {
  console.error("check-mobile-size: no assets referenced by dist-mobile/index.html (run npm run build:mobile)");
  process.exit(1);
}

// Static imports of the entry chunks count as the initial load.
const seen = new Set();
const queue = [...refs];
while (queue.length) {
  const f = queue.pop();
  if (seen.has(f)) continue;
  seen.add(f);
  if (!f.endsWith(".js")) continue;
  const src = readFileSync(join(dist, f), "utf8");
  for (const m of src.matchAll(/(?:from|import)\s*"\.\/([^"]+\.js)"/g)) {
    queue.push(`assets/${m[1].replace(/^assets\//, "")}`);
  }
}

let total = 0;
let bad = false;
for (const f of seen) {
  const buf = readFileSync(join(dist, f));
  const gz = gzipSync(buf).length;
  total += gz;
  console.log(`${(gz / 1024).toFixed(1).padStart(7)} KB gzip  ${f}`);
  if (f.endsWith(".js") && /xterm|@codemirror|cm-editor|cm-content/.test(buf.toString("utf8"))) {
    console.error(`check-mobile-size: ${f} contains xterm/CodeMirror code`);
    bad = true;
  }
}
const extra = readdirSync(join(dist, "assets")).filter((f) => !seen.has(`assets/${f}`));
if (extra.length) console.log(`(lazy chunks, not counted: ${extra.join(", ")})`);
console.log(`initial total: ${(total / 1024).toFixed(1)} KB gzip (limit ${LIMIT / 1024} KB)`);
if (total > LIMIT) {
  console.error("check-mobile-size: over the limit");
  bad = true;
}
process.exit(bad ? 1 : 0);
