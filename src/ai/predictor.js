/**
 * Crowd Congestion Predictor.
 *
 * Implements:
 *   - Weighted Rate of Change (WRC) trend detection
 *   - Multi-step damped density forecasting with MAD uncertainty bounds
 *   - Optional server-proxied Vertex AI inference with honest fallback reporting
 */
import { getPredictionFromVertex } from '../services/vertexService.js';

const env = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};

/**
 * Vertex AI remote inference is opt-in (enable with VITE_ENABLE_VERTEX=true
 * once the server proxy has GOOGLE_CLOUD_PROJECT, GOOGLE_CLOUD_REGION, and
 * VERTEX_ENDPOINT_ID configured).
 */
export const USE_VERTEX = env.VITE_ENABLE_VERTEX === 'true';

const clamp01 = (v) => Math.max(0, Math.min(1, v));

export class CongestionPredictor {
  /**
   * Computes a multi-step crowd density forecast using damped WRC projection
   * with uncertainty bands derived from the mean absolute deviation of deltas.
   *
   * @param {number[]} historicalData - Chronological density samples in [0, 1].
   * @param {number} [steps=3] - Number of future steps to project.
   * @param {number} [damping=0.85] - Geometric damping factor per future step.
   * @returns {Array<{ step: number, predictedDensity: number, lowerBound: number, upperBound: number }>}
   */
  static forecast(historicalData, steps = 3, damping = 0.85) {
    if (!Array.isArray(historicalData) || historicalData.length < 2) return [];
    const safeSteps = Math.max(1, Math.min(10, Math.floor(steps)));
    const safeDamping = Math.max(0.1, Math.min(1, damping));

    const clean = historicalData.filter((v) => typeof v === 'number' && Number.isFinite(v));
    if (clean.length < 2) return [];

    const deltas = [];
    for (let i = 1; i < clean.length; i++) {
      deltas.push(clean[i] - clean[i - 1]);
    }

    let weightedSum = 0;
    let weightTotal = 0;
    deltas.forEach((d, i) => {
      const weight = i + 1;
      weightedSum += d * weight;
      weightTotal += weight;
    });
    const weightedRate = weightedSum / weightTotal;

    // Volatility (mean absolute residual around the weighted trend)
    const mad =
      deltas.reduce((sum, d) => sum + Math.abs(d - weightedRate), 0) / deltas.length;

    const results = [];
    let current = clamp01(clean[clean.length - 1]);
    for (let step = 1; step <= safeSteps; step++) {
      current = clamp01(current + weightedRate * Math.pow(safeDamping, step - 1));
      const spread = mad * Math.sqrt(step);
      results.push({
        step,
        predictedDensity: parseFloat(current.toFixed(3)),
        lowerBound: parseFloat(clamp01(current - spread).toFixed(3)),
        upperBound: parseFloat(clamp01(current + spread).toFixed(3)),
      });
    }
    return results;
  }

  /**
   * Synchronous local WRC trend analysis + 3-step forecast.
   * Always returns the full documented shape including trendScore, forecast, and source.
   *
   * @param {number[]} historicalData
   * @returns {{ isIncreasing: boolean, confidence: number, message: string, trendScore: number, forecast: Array<object>, source: 'local_wrc' }}
   */
  static getTrendAnalysis(historicalData) {
    const generatedAt = new Date().toISOString();
    if (!Array.isArray(historicalData) || historicalData.length < 3) {
      return {
        isIncreasing: false,
        confidence: 0,
        message: 'Data stabilizing...',
        trendScore: 0,
        forecast: [],
        source: 'local_wrc',
        engine: 'local-wrc',
        generatedAt,
        varianceBandPct: 0,
        driftStatus: 'stable',
      };
    }

    const clean = historicalData.filter((v) => typeof v === 'number' && Number.isFinite(v));
    if (clean.length < 3) {
      return {
        isIncreasing: false,
        confidence: 0,
        message: 'Data stabilizing...',
        trendScore: 0,
        forecast: [],
        source: 'local_wrc',
        engine: 'local-wrc',
        generatedAt,
        varianceBandPct: 0,
        driftStatus: 'stable',
      };
    }

    const deltas = [];
    for (let i = 1; i < clean.length; i++) {
      deltas.push(clean[i] - clean[i - 1]);
    }

    let weightedSum = 0;
    let weightTotal = 0;
    deltas.forEach((d, i) => {
      const weight = i + 1;
      weightedSum += d * weight;
      weightTotal += weight;
    });

    const weightedRate = weightedSum / weightTotal;
    const isIncreasing = weightedRate > 0.005;

    // Mean absolute deviation around weighted trend -> variance band ±%
    const mad =
      deltas.reduce((sum, d) => sum + Math.abs(d - weightedRate), 0) / deltas.length;
    const varianceBandPct = Math.round(Math.min(35, mad * 100 * Math.sqrt(3)));

    const consistency = 1 - Math.min(1, Math.abs(deltas[deltas.length - 1] - weightedRate) * 5);
    let confidence = Math.max(0.2, consistency * (clean.length / 10));
    confidence = Math.min(0.99, confidence);

    // Drift detection comparing recent half delta vs earlier half
    const mid = Math.floor(deltas.length / 2);
    const earlyAvg = mid > 0 ? deltas.slice(0, mid).reduce((a, b) => a + b, 0) / mid : weightedRate;
    const lateAvg = deltas.slice(mid).reduce((a, b) => a + b, 0) / Math.max(1, deltas.length - mid);
    const driftGap = Math.abs(lateAvg - earlyAvg);

    let driftStatus = 'stable';
    if (mad > 0.085) driftStatus = 'volatile';
    else if (driftGap > 0.055) driftStatus = 'drifting';
    else if (weightedRate > 0.015) driftStatus = 'rising';

    let message = 'Stable flow.';
    if (weightedRate > 0.04) message = 'Severe spike expected.';
    else if (weightedRate > 0.01) message = 'Increasing congestion.';
    else if (weightedRate < -0.01) message = 'Traffic dissipating.';

    return {
      isIncreasing,
      confidence: parseFloat(confidence.toFixed(2)),
      message,
      trendScore: parseFloat(weightedRate.toFixed(4)),
      forecast: this.forecast(clean, 3),
      source: 'local_wrc',
      engine: 'local-wrc',
      generatedAt,
      varianceBandPct,
      driftStatus,
    };
  }

  /**
   * Async analysis: attempts Vertex AI only when USE_VERTEX (or options.useVertex) is true,
   * and ALWAYS reports the actual engine that produced the result ('vertex_ai' vs 'local_wrc').
   *
   * @param {number[]} historicalData
   * @param {object[]} [zones=[]]
   * @param {{ useVertex?: boolean }} [options]
   * @returns {Promise<object>}
   */
  static async getAnalysis(historicalData, zones = [], options = {}) {
    const generatedAt = new Date().toISOString();
    if (!Array.isArray(historicalData)) {
      return {
        isIncreasing: false,
        confidence: 0,
        message: 'Invalid input data.',
        trendScore: 0,
        forecast: [],
        source: 'local_wrc',
        engine: 'local-wrc',
        generatedAt,
        varianceBandPct: 0,
        driftStatus: 'stable',
      };
    }

    const tryVertex = options.useVertex ?? USE_VERTEX;
    if (tryVertex) {
      const vertexResult = await getPredictionFromVertex({ historicalData, zones });
      if (vertexResult && vertexResult.source === 'vertex_ai') {
        const fc =
          vertexResult.forecast && vertexResult.forecast.length > 0
            ? vertexResult.forecast
            : this.forecast(historicalData, 3);
        const spread =
          fc.length > 0
            ? Math.round(((fc[fc.length - 1].upperBound - fc[fc.length - 1].lowerBound) / 2) * 100)
            : 4;
        return {
          ...vertexResult,
          forecast: fc,
          source: 'vertex_ai',
          engine: 'vertex',
          generatedAt: vertexResult.generatedAt || generatedAt,
          varianceBandPct: vertexResult.varianceBandPct ?? spread,
          driftStatus: vertexResult.driftStatus || (vertexResult.isIncreasing ? 'rising' : 'stable'),
        };
      }

      const fallback = this.getTrendAnalysis(historicalData);
      return {
        ...fallback,
        source: 'local_wrc',
        engine: 'local-wrc',
        fallbackReason: 'vertex_unavailable',
      };
    }

    return this.getTrendAnalysis(historicalData);
  }

  static getConfidenceLabel(confidence) {
    if (confidence > 0.8) return 'High';
    if (confidence > 0.5) return 'Medium';
    return 'Low';
  }

  /**
   * Proactive congestion risk check using per-zone history when available.
   * @param {{ density: number }} zone
   * @param {number[]} historicalData
   * @returns {boolean}
   */
  static predictProactiveCongestion(zone, historicalData) {
    if (!zone || typeof zone.density !== 'number') return false;
    const analysis = this.getTrendAnalysis(historicalData);
    return zone.density > 0.7 || (analysis.isIncreasing && zone.density > 0.5);
  }
}
