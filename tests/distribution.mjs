import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { resolve, dirname, relative } from "node:path";
const read = (f) => readFileSync(f, "utf8");
const all = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) =>
      relative(".", resolve(e.parentPath, e.name)).replaceAll("\\", "/"),
    );
const output = all("dist");
for (const p of all("public")) {
  const file = p.replace("public/", "dist/");
  assert(output.includes(file), file);
  assert(readFileSync(file).equals(readFileSync(p)), p);
}
for (const file of output)
  assert(
    /^dist\/(index\.html|licenses\/[^/]+\.txt|assets\/[^/]+\.(woff2|js|css|png|svg)|assets\/pbr\/(asphalt|concrete_wall_006|forest_ground_04)-(AO|Diffuse|Rough|nor_gl)\.jpg|models\/vehicles\/player-vehicle\.glb)$/.test(
      file,
    ),
    file,
  );
const source = all("src");
for (const file of source.filter((p) => p.endsWith(".ts"))) {
  for (const m of read(file).matchAll(
    /(?:from|import)\s*["'](\.[^"']+)["']/g,
  )) {
    const p = relative(".", resolve(dirname(file), m[1])).replaceAll("\\", "/");
    assert(source.includes(p) || source.includes(p + ".ts"), file + " -> " + p);
  }
}
const lock = JSON.parse(read("package-lock.json")).packages;
for (const [name, p] of Object.entries(lock)) if (name) assert(p.license, name);
for (const [lib, n] of Object.entries({
  three: "Three",
  lucide: "Lucide",
  "@fontsource/barlow-condensed": "Barlow",
  "@fontsource/inter": "Inter",
})) {
  const normalize = (s) => read(s).replace(/\s/g, "");
  assert.equal(
    normalize("node_modules/" + lib + "/LICENSE"),
    normalize("dist/licenses/" + n + ".txt"),
  );
}
assert.equal(
  lock["node_modules/@dimforge/rapier3d-compat"].license,
  "Apache-2.0",
);
assert(
  read("dist/licenses/Rapier-Apache-2.0.txt").includes(
    "END OF TERMS AND CONDITIONS",
  ),
);
console.log(
  output.length,
  "production files verified, including notices and exact source import paths",
);
