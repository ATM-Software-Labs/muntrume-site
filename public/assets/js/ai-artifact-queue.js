/**
 * Muntrume AI · Local-First Artifact Queue & Interactive Form Snapshot Store
 *
 * Level 3 resilience for ai.muntru.me:
 * - Persists artifact drafts, pending D1 sync items, and interactive iframe form snapshots
 *   (e.g. ROAR - Daytona GT4 cars/liters/lap times) in IndexedDB (`mmt_ai_artifacts_v1`)
 *   with automatic localStorage fallback.
 * - Keeps sandboxed iframes (`allow-scripts allow-forms allow-downloads`, NO `allow-same-origin`)
 *   secure by communicating form snapshots over a scoped postMessage bridge.
 * - Enforces publish cooldown/debounce (2.5s) and client SHA-256 deduplication to prevent double-click bursts.
 */
(function (root) {
  "use strict";

  const DB_NAME = "mmt_ai_artifacts_v1";
  const DB_VERSION = 1;
  const STORE_ARTIFACTS = "artifacts";
  const STORE_FORMS = "form_states";
  const LS_FALLBACK_ART = "mmt_ai_queue_art_v1";
  const LS_FALLBACK_FORMS = "mmt_ai_queue_forms_v1";

  let dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    if (typeof indexedDB === "undefined") {
      dbPromise = Promise.resolve(null);
      return dbPromise;
    }
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_ARTIFACTS)) {
            db.createObjectStore(STORE_ARTIFACTS, { keyPath: "localKey" });
          }
          if (!db.objectStoreNames.contains(STORE_FORMS)) {
            db.createObjectStore(STORE_FORMS, { keyPath: "localKey" });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return dbPromise;
  }

  function readLsMap(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  function writeLsMap(key, map) {
    try {
      localStorage.setItem(key, JSON.stringify(map));
    } catch {
      /* ignore quota errors */
    }
  }

  async function idbPut(storeName, value, lsKey) {
    const db = await openDb();
    if (!db) {
      const map = readLsMap(lsKey);
      map[value.localKey] = value;
      writeLsMap(lsKey, map);
      return value;
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, "readwrite");
        tx.objectStore(storeName).put(value);
        tx.oncomplete = () => resolve(value);
        tx.onerror = () => {
          const map = readLsMap(lsKey);
          map[value.localKey] = value;
          writeLsMap(lsKey, map);
          resolve(value);
        };
      } catch {
        resolve(value);
      }
    });
  }

  async function idbGet(storeName, localKey, lsKey) {
    const db = await openDb();
    if (!db) return readLsMap(lsKey)[localKey] || null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, "readonly");
        const req = tx.objectStore(storeName).get(localKey);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(readLsMap(lsKey)[localKey] || null);
      } catch {
        resolve(readLsMap(lsKey)[localKey] || null);
      }
    });
  }

  async function idbGetAll(storeName, lsKey) {
    const db = await openDb();
    if (!db) return Object.values(readLsMap(lsKey));
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, "readonly");
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => resolve(Object.values(readLsMap(lsKey)));
      } catch {
        resolve(Object.values(readLsMap(lsKey)));
      }
    });
  }

  function makeLocalKey(artifact) {
    if (!artifact) return "art:default";
    if (artifact.localKey) return String(artifact.localKey);
    if (artifact.cloudId) return `id:${artifact.cloudId}`;
    if (artifact.slug) return `slug:${artifact.slug}`;
    const normTitle = String(artifact.title || "artefacto")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48);
    return `draft:${artifact.type || "html"}:${normTitle || "artefacto"}`;
  }

  async function computeSha256(text) {
    const input = String(text ?? "");
    try {
      if (root.crypto && root.crypto.subtle) {
        const buf = new TextEncoder().encode(input);
        const digest = await root.crypto.subtle.digest("SHA-256", buf);
        return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
      }
    } catch {
      /* fallback below */
    }
    let h = 0x811c9dc5;
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return `fnv1a_${(h >>> 0).toString(16).padStart(8, "0")}_${input.length}`;
  }

  async function saveArtifactRecord(artifact, overrides) {
    const localKey = makeLocalKey(artifact);
    const title = String(artifact.title || "Artefacto").trim();
    const type = String(artifact.type || "html").trim().toLowerCase();
    const lang = String(artifact.lang || type).trim().toLowerCase();
    const code = String(artifact.code || "");
    const isPublic = artifact.isPublic !== false;
    const sha256 = await computeSha256(`${title}|${type}|${lang}|${isPublic ? 1 : 0}|${code}`);
    const existing = await idbGet(STORE_ARTIFACTS, localKey, LS_FALLBACK_ART);
    const record = {
      ...(existing || {}),
      localKey,
      cloudId: artifact.cloudId || existing?.cloudId || "",
      slug: artifact.slug || existing?.slug || "",
      title,
      type,
      lang,
      code,
      isPublic,
      sha256,
      publishedUrl: artifact.publishedUrl || existing?.publishedUrl || "",
      syncStatus: artifact.syncStatus || existing?.syncStatus || "draft",
      lastError: "",
      retryCount: Number(existing?.retryCount || 0),
      updatedAt: Date.now(),
      ...(overrides || {}),
    };
    return idbPut(STORE_ARTIFACTS, record, LS_FALLBACK_ART);
  }

  async function getArtifactRecord(localKey) {
    return idbGet(STORE_ARTIFACTS, localKey, LS_FALLBACK_ART);
  }

  async function listPendingSync() {
    const all = await idbGetAll(STORE_ARTIFACTS, LS_FALLBACK_ART);
    return all
      .filter((r) => r && r.syncStatus === "pending_sync" && typeof r.code === "string" && r.code.trim())
      .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
  }

  async function saveFormState(localKey, fields) {
    if (!localKey || !Array.isArray(fields) || !fields.length) return null;
    return idbPut(
      STORE_FORMS,
      { localKey, fields: fields.slice(0, 250), updatedAt: Date.now() },
      LS_FALLBACK_FORMS,
    );
  }

  async function loadFormState(localKey) {
    if (!localKey) return null;
    const row = await idbGet(STORE_FORMS, localKey, LS_FALLBACK_FORMS);
    return row && Array.isArray(row.fields) ? row.fields : null;
  }

  /**
   * Injects a tiny, sandbox-safe postMessage bridge into HTML artifact srcDoc so
   * interactive forms (inputs, selects, checkboxes, textareas) are automatically
   * persisted in IndexedDB and restored across reloads or D1 quota failures without
   * adding `allow-same-origin` to the sandbox.
   */
  function injectFormStateBridge(srcDoc, bridgeToken, initialFields) {
    const safeToken = JSON.stringify(String(bridgeToken || ""));
    const safeInitial = JSON.stringify(Array.isArray(initialFields) ? initialFields : []).replace(/</g, "\\u003c");
    const bridgeScript = `<script data-mmt-form-bridge="1">
(function(){
  var TK=${safeToken};
  var INIT=${safeInitial};
  function keyFor(el,idx){
    if(el.id) return 'id:'+el.id;
    if(el.name) return 'name:'+el.name+':'+idx;
    return 'idx:'+el.tagName+':'+idx;
  }
  function collect(){
    var els=document.querySelectorAll('input,select,textarea');
    var out=[];
    for(var i=0;i<els.length;i++){
      var el=els[i];
      var t=(el.type||'').toLowerCase();
      if(t==='password'||t==='file'||t==='submit'||t==='button'||t==='reset') continue;
      out.push({
        k:keyFor(el,i),
        t:t||el.tagName.toLowerCase(),
        v:el.value,
        c:(t==='checkbox'||t==='radio')?!!el.checked:undefined
      });
    }
    return out;
  }
  function apply(fields){
    if(!Array.isArray(fields)||!fields.length) return;
    var byKey={};
    for(var j=0;j<fields.length;j++) byKey[fields[j].k]=fields[j];
    var els=document.querySelectorAll('input,select,textarea');
    for(var i=0;i<els.length;i++){
      var el=els[i];
      var f=byKey[keyFor(el,i)];
      if(!f) continue;
      var t=(el.type||'').toLowerCase();
      if(t==='checkbox'||t==='radio'){
        if(el.checked!==!!f.c){
          el.checked=!!f.c;
          el.dispatchEvent(new Event('change',{bubbles:true}));
        }
      } else if(typeof f.v==='string'&&el.value!==f.v){
        el.value=f.v;
        el.dispatchEvent(new Event('input',{bubbles:true}));
        el.dispatchEvent(new Event('change',{bubbles:true}));
      }
    }
  }
  var tm=null;
  function send(){
    clearTimeout(tm);
    tm=setTimeout(function(){
      try{ window.parent.postMessage({type:'mmt-art-form-state',token:TK,fields:collect()},'*'); }catch(e){}
    },160);
  }
  document.addEventListener('input',send,true);
  document.addEventListener('change',send,true);
  window.addEventListener('message',function(ev){
    var d=ev&&ev.data;
    if(d&&d.type==='mmt-art-restore-form'&&d.token===TK) apply(d.fields);
  });
  function boot(){ if(INIT.length) apply(INIT); }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot);
  else setTimeout(boot,0);
})();
</script>`;
    if (/<\/body>/i.test(srcDoc)) {
      return srcDoc.replace(/<\/body>/i, `${bridgeScript}</body>`);
    }
    return `${srcDoc}${bridgeScript}`;
  }

  /**
   * Flushes all `pending_sync` records from IndexedDB to POST /api/ai/artifacts/sync-pending.
   */
  async function syncPendingQueue({ apiOrigin, getToken, onItemSynced }) {
    const token = typeof getToken === "function" ? getToken() : "";
    if (!token) return { synced: 0, remaining: (await listPendingSync()).length, skipped: "no_auth" };
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return { synced: 0, remaining: (await listPendingSync()).length, skipped: "offline" };
    }
    const pending = await listPendingSync();
    if (!pending.length) return { synced: 0, remaining: 0 };

    try {
      const res = await fetch(`${apiOrigin}/api/ai/artifacts/sync-pending`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          items: pending.slice(0, 10).map((item) => ({
            id: item.cloudId || undefined,
            slug: item.slug || undefined,
            title: item.title,
            type: item.type,
            lang: item.lang,
            code: item.code,
            is_public: item.isPublic !== false,
          })),
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok && res.status !== 202) {
        return { synced: 0, remaining: pending.length, error: j.error || `HTTP ${res.status}`, status: res.status };
      }
      let synced = 0;
      const results = Array.isArray(j.results) ? j.results : [];
      for (let i = 0; i < pending.length && i < results.length; i++) {
        const item = pending[i];
        const r = results[i];
        if (r && r.status === "published" && r.artifact) {
          synced++;
          const updated = await idbPut(
            STORE_ARTIFACTS,
            {
              ...item,
              cloudId: r.artifact.id || item.cloudId,
              slug: r.artifact.slug || item.slug,
              publishedUrl: r.artifact.url || item.publishedUrl,
              syncStatus: "published",
              lastError: "",
              updatedAt: Date.now(),
            },
            LS_FALLBACK_ART,
          );
          if (typeof onItemSynced === "function") onItemSynced(updated, r.artifact);
        } else if (r && r.status === "queued_fallback" && r.artifact) {
          await idbPut(
            STORE_ARTIFACTS,
            {
              ...item,
              slug: r.artifact.slug || item.slug,
              publishedUrl: r.artifact.url || item.publishedUrl,
              syncStatus: "pending_sync",
              retryCount: Number(item.retryCount || 0) + 1,
              updatedAt: Date.now(),
            },
            LS_FALLBACK_ART,
          );
        }
      }
      const remaining = (await listPendingSync()).length;
      return { synced, remaining, status: res.status };
    } catch (err) {
      return { synced: 0, remaining: pending.length, error: err?.message || "network_error" };
    }
  }

  function createPublishGuard(cooldownMs) {
    const ms = Number(cooldownMs || 2500);
    let inFlight = false;
    let lastAttemptAt = 0;
    let lastPublishedSha = "";
    let lastPublishedUrl = "";

    return {
      isBusy() {
        return inFlight;
      },
      remainingCooldownMs() {
        const elapsed = Date.now() - lastAttemptAt;
        return elapsed < ms ? ms - elapsed : 0;
      },
      isDuplicate(sha) {
        return Boolean(sha && sha === lastPublishedSha && lastPublishedUrl);
      },
      begin() {
        inFlight = true;
        lastAttemptAt = Date.now();
      },
      recordPublished(sha, url) {
        lastPublishedSha = sha || "";
        lastPublishedUrl = url || "";
      },
      end() {
        inFlight = false;
      },
      reset() {
        inFlight = false;
        lastPublishedSha = "";
        lastPublishedUrl = "";
      },
    };
  }

  root.MMTArtifactQueue = {
    makeLocalKey,
    computeSha256,
    saveArtifactRecord,
    getArtifactRecord,
    listPendingSync,
    saveFormState,
    loadFormState,
    injectFormStateBridge,
    syncPendingQueue,
    createPublishGuard,
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
