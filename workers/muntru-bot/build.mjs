#!/usr/bin/env node
/** Bundles workers/muntru-bot for Cloudflare: swaps the Node-only modules (fs, http server) for Worker versions. */
import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadSiteLinks } from "../../scripts/assistant/node-io.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const swap = {
  name: "muntru-bot-swaps",
  setup(b) {
    b.onResolve({ filter: /\/node-io\.mjs$/ }, (a) => (a.importer.endsWith("node-io.worker.mjs") ? null : { path: path.join(HERE, "node-io.worker.mjs") }));
    b.onResolve({ filter: /\/node-http\.mjs$/ }, () => ({ path: "node-http-stub", namespace: "stub" }));
    b.onResolve({ filter: /^node:http$/ }, () => ({ path: "http-stub", namespace: "stub" }));
    b.onResolve({ filter: /^virtual:site-links$/ }, () => ({ path: "site-links", namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => {
      if (a.path === "site-links") return { contents: "export default " + JSON.stringify(loadSiteLinks()), loader: "js" };
      if (a.path === "http-stub") return { contents: "export default {};", loader: "js" };
      return { contents: "const no = () => null; export const buildServices = no, nodeHandler = no, startBackground = no, defaultDataDir = no;", loader: "js" };
    });
  },
};
await build({
  entryPoints: [path.join(HERE, "index.mjs")],
  outfile: path.join(HERE, "dist", "index.js"),
  bundle: true, format: "esm", target: "es2022", platform: "neutral", minify: true, legalComments: "none",
  mainFields: ["module", "main"], conditions: ["workerd", "worker", "import"],
  external: ["cloudflare:*", "node:*"],
  plugins: [swap], logLevel: "warning",
});
console.log("[muntru-bot] built workers/muntru-bot/dist/index.js");
