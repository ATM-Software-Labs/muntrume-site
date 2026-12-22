/**
 * Muntrume Motorsport · iRacePlan Fetcher & Resiliency Helpers (pilotos-proxy).
 *
 * Re-exported from normalizer.mjs for backwards compatibility.
 */
export {
  DEFAULT_IRACEPLAN_URL,
  DEFAULT_TIMEOUT_MS,
  createCircuitBreaker,
  retryBackoffWithJitterMs,
  buildPilotosResponse,
} from "./normalizer.mjs";
