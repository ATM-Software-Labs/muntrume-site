import test from "node:test";
import assert from "node:assert/strict";

// Mock fetch to avoid real GitHub API calls. The mock returns a tag with the "desktop-"
// prefix so the production code must normalize it to "0.8.4".
const globalFetch = globalThis.fetch;
let fetchCalls = 0;
globalThis.fetch = async (input, init) => {
  fetchCalls++;
  if (typeof input === "string" && input.includes("/repos/ATM-Software-Labs/muntrume-site/releases")) {
    return {
      ok: true,
      status: 200,
      json: async () => [
        {
          tag_name: "desktop-v0.8.4",
          html_url: "https://github.com/ATM-Software-Labs/muntrume-site/releases/tag/desktop-v0.8.4",
          published_at: "2026-12-17T12:00:00Z",
          body: "Release notes for v0.8.4\n- Installer update\n- Bug fixes",
        }
      ]
    };
  }
  return { ok: true, status: 200, json: async () => [] };
};

import {
  buildAppUpdatePost,
  alreadyAnnounced,
  runAppUpdates,
  releaseTitle,
  APP_UPDATES_KEY,
  APP_UPDATES_CHANNEL_ID,
  fetchLatestGitHubRelease,
} from "../../workers/muntru-bot/app-updates.mjs";

const MOCK_RELEASE = Object.freeze({
  version: "0.8.4",
  date: "2026-12-17",
  url: "https://muntru.me/app/",
  download: "https://github.com/ATM-Software-Labs/muntrume-site/releases/tag/desktop-v0.8.4",
  released: ["Installer update", "Bug fixes and performance improvements"],
  next: ["Upcoming build features"],
});

test("app-updates: fetchLatestGitHubRelease normalizes desktop-vX.Y.Z -> X.Y.Z", async () => {
  fetchCalls = 0;
  const rel = await fetchLatestGitHubRelease({ env: { GITHUB_TOKEN: "test" } });
  assert.equal(fetchCalls, 1);
  assert.ok(rel, "debe devolver un release");
  assert.equal(rel.version, "0.8.4", "la versión debe normalizarse quitando 'desktop-'");
  assert.equal(rel.date, "2026-12-17");
  assert.deepEqual(rel.released, ["Release notes for v0.8.4", "- Installer update", "- Bug fixes"]);
  assert.equal(rel.download, "https://github.com/ATM-Software-Labs/muntrume-site/releases/tag/desktop-v0.8.4");
});

test("app-updates: fetchLatestGitHubRelease returns null when no desktop-v tag", async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => [{ tag_name: "v1.0.0" }] });
  try {
    const rel = await fetchLatestGitHubRelease({ env: {} });
    assert.equal(rel, null, "sin tag desktop-v debe devolver null");
  } finally {
    globalThis.fetch = orig;
  }
});

test("app-updates: fetchLatestGitHubRelease uses AbortController (no `timeout` option) and ERROR_LOG", async () => {
  const orig = globalThis.fetch;
  let sawInit = null;
  globalThis.fetch = async (input, init) => {
    sawInit = init;
    return { ok: true, status: 200, json: async () => [{ tag_name: "desktop-v0.9.0", html_url: "x", body: "x" }] };
  };
  try {
    await fetchLatestGitHubRelease({ env: {} });
    assert.ok(sawInit && sawInit.signal, "fetch debe usar AbortController.signal");
    assert.equal(sawInit.timeout, undefined, "fetch no debe recibir la opción `timeout`");
  } finally {
    globalThis.fetch = orig;
  }
});

test("app-updates: runAppUpdates returns github_unavailable instead of a hardcoded fallback", async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("down"); };
  try {
    const mem = new Map();
    const store = { get: async (k) => mem.get(k), put: async (k, v) => { mem.set(k, v); } };
    const calls = [];
    const api = async (method, route, body) => { calls.push({ method, route }); return { ok: true, status: 200, data: { id: "m1" } }; };
    const r = await runAppUpdates({
      env: { APP_UPDATES_CHANNEL_ID: "1583232171076747314", GITHUB_TOKEN: "test" },
      api, store,
    });
    assert.equal(r.reason, "github_unavailable");
    assert.equal(r.ok, false);
    assert.equal(calls.length, 0, "no se intenta publicar cuando GitHub no responde");
  } finally {
    globalThis.fetch = orig;
  }
});

// Test 1: buildAppUpdatePost format (title, sections, no broken banner, no mentions, Discord limits)
test("app-updates: release post format (title, sections, no broken banner, no mentions, Discord limits)", () => {
  const latest = MOCK_RELEASE;
  assert.match(latest.version, /^\d+\.\d+\.\d+$/);
  const p = buildAppUpdatePost(latest);
  assert.match(p.content, /^📲 \*\*MMT Sync v0\.8\.4\*\*/);
  const e = p.embeds[0];
  assert.equal(e.title, "MMT Sync v" + latest.version);
  // Sin imagen banner: la implementación omite el check de image y lo deja undefined
  assert.equal(e.image, undefined, "image should be undefined (no banner)");
  assert.equal(e.fields.length, 2);
  // Field 0 name uses the localized "released" string
  assert.ok(e.fields[0].name.includes("v" + latest.version), "field 0 name must include version");
  assert.ok(
    e.fields[0].value.startsWith("• "),
    "field 0 value must start with '• '"
  );
  assert.ok(
    e.fields[0].value.length <= 1024,
    "field 0 value must be ≤ 1024 chars"
  );
  // Field 1 name uses the localized "next" string
  assert.ok(e.fields[1].name.includes("next") || e.fields[1].name.includes("próxima") || e.fields[1].name.includes("proch"), "field 1 name must refer to next build");
  assert.ok(
    e.fields[1].value.startsWith("• "),
    "field 1 value must start with '• '"
  );
  assert.ok(
    e.fields[1].value.length <= 1024,
    "field 1 value must be ≤ 1024 chars"
  );
  assert.ok(p.content.length <= 2000, "content must be ≤ 2000 chars");
  assert.deepEqual(p.allowed_mentions, { parse: [] });
  assert.doesNotMatch(JSON.stringify(p), new RegExp("hy" + "mo", "i"));
  // Versión "next" inválida devuelve null
  assert.equal(buildAppUpdatePost({ ...latest, version: "next" }), null);
  // Image field is ignored (no banner check) - still produces payload
  const pNoImage = buildAppUpdatePost({ ...latest, image: "" });
  assert.ok(pNoImage, "payload should still be produced with empty image field");
  assert.match(
    buildAppUpdatePost(latest, { lang: "en" }).embeds[0].fields[1].name,
    /next build/
  );
  assert.equal(releaseTitle("v1.2.3"), "MMT Sync v1.2.3");
});

// Test 2: alreadyAnnounced (passes)
test("app-updates: detects an existing announcement of the same version only", () => {
  const msgs = [
    { author: { id: "bot" }, content: "", embeds: [{ title: "MMT Sync v0.8.4" }] },
  ];
  assert.equal(alreadyAnnounced(msgs, "0.8.4", "bot"), true);
  assert.equal(alreadyAnnounced(msgs, "0.8.4", "other"), false);
  assert.equal(alreadyAnnounced(msgs, "0.8.41"), false);
  assert.equal(
    alreadyAnnounced([{ content: "📲 **MMT Sync v0.8.40**" }], "0.8.4"),
    false
  );
});

// Test 3: runAppUpdates channel validation and state management
test("app-updates: runAppUpdates no_channel for forbidden channel IDs", async () => {
  const mem = new Map();
  const store = {
    get: async (k) => mem.get(k),
    put: async (k, v) => { mem.set(k, v); },
  };
  const calls = [];
  const api = async (method, route, body) => {
    calls.push({ method, route, body });
    return { ok: true, status: 200, data: { id: "m1" } };
  };

  const r1 = await runAppUpdates({
    env: { APP_UPDATES_CHANNEL_ID: "1188239583478022167" },
    api,
    store,
  });
  assert.equal(r1.reason, "no_channel");

  const r2 = await runAppUpdates({
    env: { APP_UPDATES_CHANNEL_ID: "1351882142078079017" },
    api,
    store,
  });
  assert.equal(r2.reason, "no_channel");
});

test("app-updates: runAppUpdates already_posted when version pre-loaded in store", async () => {
  const mem = new Map();
  const store = {
    get: async (k) => mem.get(k),
    put: async (k, v) => { mem.set(k, v); },
  };
  const api = async (method, route, body) => {
    return { ok: true, status: 200, data: { id: "m1" } };
  };

  // Pre-set the store with the version already posted
  mem.set(APP_UPDATES_KEY, { versions: ["0.8.4"] });

  // Use the local mock release so fetchLatestGitHubRelease returns "0.8.4"
  const r1 = await runAppUpdates({
    env: {
      APP_UPDATES_CHANNEL_ID: "1583232171076747314",
      GITHUB_TOKEN: "test",
    },
    api,
    store,
  });
  assert.equal(r1.reason, "already_posted");
});

test("app-updates: runAppUpdates blocks #general channel", async () => {
  const mem = new Map();
  const store = {
    get: async (k) => mem.get(k),
    put: async (k, v) => { mem.set(k, v); },
  };
  const api = async (method, route, body) => {
    return { ok: true, status: 200, data: { id: "m1" } };
  };

  const r1 = await runAppUpdates({
    env: { APP_UPDATES_CHANNEL_ID: "1188239583478022167" },
    api,
    store,
  });
  assert.equal(r1.reason, "no_channel");

  // Valid channel with GitHub down -> github_unavailable (no hardcoded fallback)
  const orig = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("down"); };
  try {
    const r2 = await runAppUpdates({
      env: { APP_UPDATES_CHANNEL_ID: "1583232171076747314", GITHUB_TOKEN: "test" },
      api,
      store,
    });
    assert.ok(r2.ok !== undefined, "ok should be defined");
    assert.equal(r2.reason, "github_unavailable");
  } finally {
    globalThis.fetch = orig;
  }
});
