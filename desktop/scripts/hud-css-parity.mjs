// Compares declarations of shared HUD selectors between web (src/styles/mmt-hud-widgets.css)
// and desktop (desktop/src/styles.css + inline <style> blocks in desktop/index.html).
import fs from "node:fs";

function rules(css) {
  const out = new Map();
  css = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const re = /([^{}@]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(css))) {
    const decls = {};
    for (const part of m[2].split(";")) {
      const i = part.indexOf(":");
      if (i < 0) continue;
      decls[part.slice(0, i).trim()] = part.slice(i + 1).trim().replace(/\s+/g, " ").replace(/,\s+/g, ",");
    }
    for (const sel of m[1].split(",").map((s) => s.trim().replace(/\s+/g, " "))) {
      if (!sel) continue;
      out.set(sel, { ...(out.get(sel) || {}), ...decls });
    }
  }
  // Fold `border-left-color` overrides into `border-left` so only the effective value is compared.
  for (const decls of out.values()) {
    if (decls["border-left"] && decls["border-left-color"]) {
      decls["border-left"] = decls["border-left"].replace(/#[0-9a-fA-F]{3,8}$/, decls["border-left-color"]);
      delete decls["border-left-color"];
    }
  }
  return out;
}

const web = rules(fs.readFileSync("src/styles/mmt-hud-widgets.css", "utf8"));
const html = fs.readFileSync("desktop/index.html", "utf8");
const inline = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((x) => x[1]).join("\n");
const desk = rules(fs.readFileSync("desktop/src/styles.css", "utf8") + "\n" + inline);

let diffs = 0;
for (const [sel, wd] of web) {
  if (!sel.startsWith(".mmt-") && !sel.startsWith(":root")) continue;
  const dd = desk.get(sel);
  if (!dd) { console.log(`[only web] ${sel}`); continue; }
  for (const [k, v] of Object.entries(wd)) {
    if (dd[k] !== v) { diffs++; console.log(`${sel} { ${k}: web=${v} | desktop=${dd[k] ?? "(unset)"} }`); }
  }
}
console.log("total diffs:", diffs);
if (process.argv.includes("--check") && diffs > 0) process.exit(1);
