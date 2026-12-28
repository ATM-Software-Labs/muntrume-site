import test from "node:test";
import assert from "node:assert/strict";

function createStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
  };
}

function isLocalStaticMode(storage, now = Date.now()) {
  try {
    const raw = storage.getItem("mmt_local_session");
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.mode !== "static-local") return false;
    if (typeof parsed.expiresAt === "number" && now > parsed.expiresAt) return false;
    return true;
  } catch {
    return false;
  }
}

test("local mode is active without remote token or D1 call", () => {
  const storage = createStorage();
  const now = 1_700_000_000_000;
  storage.setItem("mmt_local_session", JSON.stringify({ mode: "static-local", createdAt: now, expiresAt: now + 86400000 }));
  storage.setItem("mrt_vault_token", "guest_token");

  assert.equal(isLocalStaticMode(storage, now + 1000), true);
});

test("expired local session is rejected", () => {
  const storage = createStorage();
  const now = 1_700_000_000_000;
  storage.setItem("mmt_local_session", JSON.stringify({ mode: "static-local", createdAt: now, expiresAt: now + 1000 }));

  assert.equal(isLocalStaticMode(storage, now + 5000), false);
});

test("corrupted local session JSON fails closed", () => {
  const storage = createStorage();
  storage.setItem("mmt_local_session", "{bad-json");

  assert.equal(isLocalStaticMode(storage), false);
});
