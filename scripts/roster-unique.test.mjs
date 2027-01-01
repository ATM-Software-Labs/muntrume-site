import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  assertUniqueRoster,
  dedupeDrivers,
  findDuplicateDrivers,
  mergeRoster,
} from "../src/lib/roster.mjs";

const pilotos = JSON.parse(readFileSync(new URL("../src/data/pilotos.json", import.meta.url), "utf8"));
const ratings = JSON.parse(readFileSync(new URL("../src/data/driver-ratings.json", import.meta.url), "utf8"));
const publicRatings = JSON.parse(readFileSync(new URL("../public/data/driver-ratings.json", import.meta.url), "utf8"));

test("pilotos.json has unique drivers by custId, slug, dorsal and name", () => {
  assert.equal(findDuplicateDrivers(pilotos.drivers).length, 0);
  assertUniqueRoster(pilotos.drivers, "pilotos.json");
});

test("driver-ratings snapshots have unique drivers and stay in sync", () => {
  assert.equal(findDuplicateDrivers(ratings.drivers).length, 0);
  assert.equal(findDuplicateDrivers(publicRatings.drivers).length, 0);
  assert.deepEqual(
    ratings.drivers.map((d) => d.slug || d.name),
    publicRatings.drivers.map((d) => d.slug || d.name),
  );
});

test("merged roster lists each driver exactly once", () => {
  const roster = mergeRoster(pilotos.drivers, ratings.drivers);
  assertUniqueRoster(roster, "merged roster");
  const names = roster.map((d) => d.fullName);
  assert.equal(new Set(names).size, names.length);
  const slugs = roster.map((d) => d.slug).filter(Boolean);
  assert.equal(new Set(slugs).size, slugs.length);
});

test("dedupeDrivers drops a repeated custId even when the display name changes", () => {
  const unique = dedupeDrivers([
    { slug: "albertot", custId: 993381, fullName: "Alberto Trujillo", number: "#16" },
    { slug: "alberto-copy", custId: 993381, fullName: "Alberto T.", number: 16 },
  ]);
  assert.equal(unique.length, 1);
  assert.equal(unique[0].slug, "albertot");
});

test("assertUniqueRoster fails when the same driver is listed twice", () => {
  assert.throws(
    () =>
      assertUniqueRoster(
        [
          { slug: "mateob", custId: 1134615, fullName: "Mateo Berbis", number: 1 },
          { slug: "mateob", custId: 1134615, fullName: "Mateo Berbis", number: 1 },
        ],
        "fixture",
      ),
    /duplicate drivers/,
  );
});

test("built /drivers/ HTML lists each roster name once and hides empty favourite fields", { skip: !existsSync("_site/drivers/index.html") }, () => {
  const html = readFileSync("_site/drivers/index.html", "utf8");
  const roster = mergeRoster(pilotos.drivers, ratings.drivers);
  const visible = [...html.matchAll(/class="roster-name">([^<]+)</g)].map((m) => m[1]);
  assert.deepEqual(visible, roster.map((d) => d.fullName));
  assert.equal(new Set(visible).size, visible.length);
  for (const driver of roster) {
    const matches = visible.filter((name) => name === driver.fullName).length;
    assert.equal(matches, 1, driver.fullName + " should appear exactly once on /drivers/, found " + matches);
  }
  assert.equal(/Circuito favorito|Favourite circuit|Coche favorito|favourite car/i.test(html), false);
  assert.equal(/Coche por confirmar|Asigna coche/i.test(html), false);
  assert.equal(/>\s*—\s*</.test(html), false);
  assert.equal(/N\/A/.test(html), false);
  assert.equal(/Rookie\s*\/\s*1/.test(html), false);
});

test("built driver pages hide favourite placeholders and empty dashes", { skip: !existsSync("_site/drivers/albertot/index.html") }, () => {
  const html = readFileSync("_site/drivers/albertot/index.html", "utf8");
  assert.equal(/Circuito favorito|Favourite circuit/i.test(html), false);
  assert.equal(/Pendiente\. Este piloto todavía no ha publicado redes/.test(html), false);
  assert.equal(/Rookie\s*\/\s*1/.test(html), false);
});
