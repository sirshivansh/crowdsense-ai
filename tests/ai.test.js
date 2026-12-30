import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CongestionPredictor } from '../src/ai/predictor.js';
import * as vertexService from '../src/services/vertexService.js';

describe('CongestionPredictor Logic', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('detects a clear increasing trend', () => {
    const analysis = CongestionPredictor.getTrendAnalysis([0.1, 0.2, 0.4, 0.7, 0.8]);
    expect(analysis.isIncreasing).toBe(true);
    expect(analysis.message).toMatch(/Increasing|Severe/);
    expect(analysis.trendScore).toBeGreaterThan(0);
    expect(analysis.source).toBe('local_wrc');
  });

  it('detects a stable trend', () => {
    const analysis = CongestionPredictor.getTrendAnalysis([0.5, 0.51, 0.49, 0.5, 0.5]);
    expect(analysis.isIncreasing).toBe(false);
    expect(analysis.message).toBe('Stable flow.');
  });

  it('detects a decreasing trend', () => {
    const analysis = CongestionPredictor.getTrendAnalysis([0.8, 0.7, 0.5, 0.3, 0.1]);
    expect(analysis.isIncreasing).toBe(false);
    expect(analysis.message).toContain('dissipating');
    expect(analysis.trendScore).toBeLessThan(0);
  });

  it('calculates higher confidence with more data and consistency', () => {
    const high = CongestionPredictor.getTrendAnalysis([0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4]);
    const low = CongestionPredictor.getTrendAnalysis([0.1, 0.8, 0.2]);
    expect(high.confidence).toBeGreaterThan(low.confidence);
  });

  it('returns correct confidence labels', () => {
    expect(CongestionPredictor.getConfidenceLabel(0.9)).toBe('High');
    expect(CongestionPredictor.getConfidenceLabel(0.6)).toBe('Medium');
    expect(CongestionPredictor.getConfidenceLabel(0.2)).toBe('Low');
  });

  it('returns complete shape (including trendScore: 0 and forecast: []) for small datasets', () => {
    const analysis = CongestionPredictor.getTrendAnalysis([0.5, 0.6]);
    expect(analysis.confidence).toBe(0);
    expect(analysis.trendScore).toBe(0);
    expect(analysis.forecast).toEqual([]);
    expect(analysis.source).toBe('local_wrc');
    expect(analysis.message).toBe('Data stabilizing...');
  });

  it('handles empty and null/undefined data gracefully', () => {
    expect(CongestionPredictor.getTrendAnalysis([]).isIncreasing).toBe(false);
    expect(CongestionPredictor.getTrendAnalysis(null).trendScore).toBe(0);
    expect(CongestionPredictor.getTrendAnalysis(undefined).forecast).toEqual([]);
  });

  it('produces multi-step damped forecasts clamped to [0, 1] with uncertainty bounds', () => {
    const forecast = CongestionPredictor.forecast([0.2, 0.35, 0.5, 0.65], 3);
    expect(forecast).toHaveLength(3);
    forecast.forEach((pt, idx) => {
      expect(pt.step).toBe(idx + 1);
      expect(pt.predictedDensity).toBeGreaterThanOrEqual(0);
      expect(pt.predictedDensity).toBeLessThanOrEqual(1);
      expect(pt.lowerBound).toBeLessThanOrEqual(pt.predictedDensity);
      expect(pt.upperBound).toBeGreaterThanOrEqual(pt.predictedDensity);
    });
    expect(forecast[2].predictedDensity).toBeGreaterThanOrEqual(forecast[0].predictedDensity);
  });

  it('clamps extreme upward forecasts to 1.0', () => {
    const forecast = CongestionPredictor.forecast([0.6, 0.8, 0.98], 3);
    expect(forecast[2].predictedDensity).toBe(1);
    expect(forecast[2].upperBound).toBe(1);
  });

  it('proactively predicts congestion on rising trend', () => {
    expect(CongestionPredictor.predictProactiveCongestion({ density: 0.55 }, [0.2, 0.3, 0.4, 0.5])).toBe(true);
    expect(CongestionPredictor.predictProactiveCongestion({ density: 0.2 }, [0.2, 0.2, 0.2])).toBe(false);
  });

  it('detects severe spikes', () => {
    expect(CongestionPredictor.getTrendAnalysis([0.1, 0.2, 0.8]).message).toBe('Severe spike expected.');
  });

  it('reports source: local_wrc when Vertex AI is unavailable', async () => {
    vi.spyOn(vertexService, 'getPredictionFromVertex').mockResolvedValue(null);
    const result = await CongestionPredictor.getAnalysis([0.3, 0.4, 0.5], [], { useVertex: true });
    expect(result.source).toBe('local_wrc');
    expect(result.fallbackReason).toBe('vertex_unavailable');
  });

  it('reports source: vertex_ai only when remote Vertex AI returns a valid response', async () => {
    vi.spyOn(vertexService, 'getPredictionFromVertex').mockResolvedValue({
      isIncreasing: true,
      confidence: 0.91,
      message: 'Remote model spike forecast.',
      trendScore: 0.05,
      forecast: [],
      source: 'vertex_ai',
    });
    const result = await CongestionPredictor.getAnalysis([0.3, 0.4, 0.5], [], { useVertex: true });
    expect(result.source).toBe('vertex_ai');
    expect(result.confidence).toBe(0.91);
    expect(result.forecast).toHaveLength(3);
  });
});
