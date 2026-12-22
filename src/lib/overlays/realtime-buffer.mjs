/**
 * Muntrume Motorsport · Real-time Overlay Engine Helpers (sub-second sync).
 *
 * - Anchors interpolation/delta to simulator `sessionTime` / `tick` (never raw browser Date.now()).
 * - Computes `jitterMs` and `ageMs` for admin diagnostics without cluttering OBS output.
 * - Exposes clean connection states: "live" | "stale" | "offline".
 */

export const DEFAULT_STALE_MS = 1200;
export const DEFAULT_OFFLINE_MS = 4000;

export function createFrameBuffer(maxSize = 60) {
  const cap = Math.max(2, Number(maxSize) || 60);
  const ring = new Array(cap);
  let head = 0;
  let count = 0;
  let lastJitterMs = 0;
  const metricsOut = { state: "offline", ageMs: Infinity, jitterMs: 0, buffered: 0 };

  return {
    push(frame, recvMs = Date.now()) {
      if (!frame || typeof frame !== "object") return;
      const simMs = Number(frame.sessionTimeMs ?? (Number(frame.sessionTime || 0) * 1000));
      const prev = count > 0 ? ring[(head - 1 + cap) % cap] : null;
      if (prev && Number.isFinite(simMs) && Number.isFinite(prev.simMs)) {
        const simDelta = simMs - prev.simMs;
        const recvDelta = recvMs - prev.recvMs;
        if (simDelta > 0) {
          lastJitterMs = Math.abs(recvDelta - simDelta);
        }
      }
      const slot = ring[head];
      if (slot) {
        slot.data = frame;
        slot.simMs = simMs;
        slot.recvMs = recvMs;
      } else {
        ring[head] = { data: frame, simMs, recvMs };
      }
      head = (head + 1) % cap;
      if (count < cap) count += 1;
    },

    latest() {
      return count > 0 ? ring[(head - 1 + cap) % cap] : null;
    },

    metrics(nowMs = Date.now(), { staleMs = DEFAULT_STALE_MS, offlineMs = DEFAULT_OFFLINE_MS } = {}) {
      const last = this.latest();
      if (!last) {
        metricsOut.state = "offline";
        metricsOut.ageMs = Infinity;
        metricsOut.jitterMs = 0;
        metricsOut.buffered = 0;
        return metricsOut;
      }
      const ageMs = Math.max(0, nowMs - last.recvMs);
      metricsOut.state = ageMs >= offlineMs ? "offline" : ageMs >= staleMs ? "stale" : "live";
      metricsOut.ageMs = Math.round(ageMs);
      metricsOut.jitterMs = Math.round(lastJitterMs);
      metricsOut.buffered = count;
      return metricsOut;
    },

    clear() {
      ring.fill(undefined);
      head = 0;
      count = 0;
      lastJitterMs = 0;
    },
  };
}

export function shouldPauseOverlayLoop({ documentHidden = false, widgetVisible = true, mode = "race" } = {}) {
  return Boolean(documentHidden) || !widgetVisible || mode === "menu" || mode === "offline";
}

export function backoffDelayMs(attempt, { baseMs = 250, maxMs = 5000 } = {}) {
  const n = Math.max(0, Number(attempt) || 0);
  return Math.min(maxMs, baseMs * Math.pow(2, n));
}
