/**
 * @module vertexService
 * @description Browser client for the server-side Vertex AI inference proxy (/api/predict).
 *
 * GCP credentials and Vertex endpoint configuration live strictly on the server
 * (see server.js). This client NEVER fabricates a Vertex AI response: if the
 * server proxy is unconfigured, unreachable, or returns invalid data, it
 * returns null so CongestionPredictor falls back honestly to the local WRC engine.
 */

const env = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};
const PROXY_URL = env.VITE_VERTEX_PROXY_URL || '/api/predict';
const REQUEST_TIMEOUT_MS = 2500;

/**
 * Validates that a remote prediction matches the expected contract.
 * @param {unknown} payload
 * @returns {boolean}
 */
function isValidPrediction(payload) {
  if (!payload || typeof payload !== 'object') return false;
  return (
    payload.source === 'vertex_ai' &&
    typeof payload.isIncreasing === 'boolean' &&
    typeof payload.confidence === 'number' &&
    Number.isFinite(payload.confidence) &&
    typeof payload.message === 'string'
  );
}

/**
 * Requests a prediction from the server-side Vertex AI proxy.
 *
 * @param {{ historicalData: number[], zones?: object[] }} data
 * @param {{ timeoutMs?: number, fetchImpl?: typeof fetch }} [options]
 * @returns {Promise<object|null>} Validated Vertex prediction with source: 'vertex_ai', or null.
 */
export async function getPredictionFromVertex(data, options = {}) {
  const fetchImpl = options.fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (!fetchImpl) return null;
  if (!data || !Array.isArray(data.historicalData) || data.historicalData.length === 0) {
    return null;
  }

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(PROXY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        historicalData: data.historicalData,
        zones: Array.isArray(data.zones) ? data.zones : [],
      }),
      signal: controller.signal,
    });

    if (!response.ok) return null;

    const payload = await response.json();
    if (!isValidPrediction(payload)) return null;

    return {
      isIncreasing: payload.isIncreasing,
      confidence: Math.max(0, Math.min(1, payload.confidence)),
      message: payload.message,
      trendScore: Number.isFinite(payload.trendScore) ? payload.trendScore : 0,
      forecast: Array.isArray(payload.forecast) ? payload.forecast : [],
      source: 'vertex_ai',
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
