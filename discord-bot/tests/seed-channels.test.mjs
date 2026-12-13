import test from "node:test";
import assert from "node:assert/strict";
import { buildSeedEntries, runSeedChannels } from "../../workers/muntru-bot/seed-channels.mjs";

function memStore() {
  const m = new Map();
  return { get: async (k) => m.get(k), put: async (k, v) => { m.set(k, v); } };
}

test("seed-channels: 6 creative real-life messages with <url> no-preview, flags=4 and strict DO anti-duplicate", async () => {
  const entries = buildSeedEntries();
  assert.equal(entries.length, 6);
  for (const e of entries) {
    assert.ok(e.content.length > 40);
    assert.ok(!/(^|[\s(])https?:\/\//.test(e.content), "no bare URLs in " + e.key);
    assert.ok(!/hymo/i.test(e.content), "no external brands");
  }

  const posts = [];
  const fakeApi = async (method, route, body) => {
    posts.push({ method, route, body });
    return { ok: true, status: 200 };
  };
  const store = memStore();

  // Dry-run posts nothing
  const dry = await runSeedChannels({ api: fakeApi, store, dryRun: true });
  assert.equal(dry.results.length, 6);
  assert.equal(dry.results.every((r) => r.action === "dry_run"), true);
  assert.equal(posts.length, 0);

  // Live posts once per channel with flags: 4
  const live = await runSeedChannels({ api: fakeApi, store, dryRun: false });
  assert.equal(posts.length, 6);
  assert.equal(live.results.every((r) => r.action === "sent"), true);
  assert.equal(posts.every((p) => p.body.flags === 4), true);

  // Second live call skips all 6 via anti-duplicate
  const dup = await runSeedChannels({ api: fakeApi, store, dryRun: false });
  assert.equal(posts.length, 6);
  assert.equal(dup.results.every((r) => r.action === "already_seeded"), true);
});
