import { build } from "esbuild";
import { rmSync } from "node:fs";

rmSync("dist", { recursive: true, force: true });

const common = { bundle: true, platform: "browser", target: "es2020", logLevel: "warning" };

// CommonJS for require() users — React stays external
const cjs = { index: "index", react: "react", element: "element", admin: "gui", encoder: "encoder" };
await Promise.all(
  Object.entries(cjs).map(([out, entry]) =>
    build({
      ...common,
      entryPoints: [`src/${entry}.js`],
      format: "cjs",
      outfile: `dist/${out}.cjs`,
      external: ["react"],
    }),
  ),
);

// Script-tag build: window.MakashifSmoke, <makashif-smoke>, data-makashif-smoke auto-mount
await build({ ...common, entryPoints: ["src/standalone.js"], format: "iife", minify: true, outfile: "dist/smoke.min.js" });
// Same, as an ES module for <script type="module"> / CDN imports
await build({ ...common, entryPoints: ["src/standalone.js"], format: "esm", minify: true, outfile: "dist/smoke.esm.min.js" });

console.log("built dist/");
