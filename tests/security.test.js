import { describe, it, expect, beforeEach } from 'vitest';
import { Security } from '../src/utils/security.js';
import { buildCorsOptions, getVertexConfig } from '../server.js';
import {
  firebaseService,
  CROWD_WRITE_INTERVAL_MS,
  ALERT_COOLDOWN_MS,
  _resetWriteThrottles,
} from '../src/services/firebaseService.js';

describe('Security Utility', () => {
  it('escapes HTML tags and script injection attempts', () => {
    const clean = Security.sanitize('<script>alert("xss")</script>');
    expect(clean).not.toContain('<script>');
    expect(clean).toContain('&lt;script&gt;');
    expect(clean).toContain('&quot;xss&quot;');
  });

  it('escapes quotes and slashes', () => {
    const clean = Security.sanitize("'; DROP TABLE users; //");
    expect(clean).toContain('&#x27;');
    expect(clean).toContain('&#x2F;');
    expect(clean).not.toContain("'");
  });

  it('returns empty string for non-string inputs', () => {
    expect(Security.sanitize(null)).toBe('');
    expect(Security.sanitize(undefined)).toBe('');
    expect(Security.sanitize(42)).toBe('');
    expect(Security.sanitize({})).toBe('');
  });

  it('validates selections against an allowlist', () => {
    expect(Security.isValidSelection('gate_a', ['gate_a', 'gate_b'])).toBe(true);
    expect(Security.isValidSelection('malicious', ['gate_a', 'gate_b'])).toBe(false);
    expect(Security.isValidSelection('gate_a', null)).toBe(false);
  });
});

describe('Server CORS & Vertex Config', () => {
  it('defaults to same-origin only when CORS_ORIGIN is empty', () => {
    const opts = buildCorsOptions('');
    expect(opts.origin).toBe(false);
    expect(opts.credentials).toBe(false);
  });

  it('disables credentials when CORS_ORIGIN is wildcard *', () => {
    const opts = buildCorsOptions('*');
    expect(opts.origin).toBe('*');
    expect(opts.credentials).toBe(false);
  });

  it('allows explicit allowlist origins with credentials', () => {
    const opts = buildCorsOptions('https://app.example.com, https://admin.example.com');
    expect(opts.credentials).toBe(true);
    let allowed;
    opts.origin('https://app.example.com', (err, ok) => { allowed = ok; });
    expect(allowed).toBe(true);
    opts.origin('https://evil.example.com', (err, ok) => { allowed = ok; });
    expect(allowed).toBe(false);
  });

  it('reports Vertex as unconfigured when VERTEX_ENDPOINT_ID or project is missing', () => {
    const cfg = getVertexConfig({ GOOGLE_CLOUD_PROJECT: 'my-proj', GOOGLE_CLOUD_REGION: 'asia-south1' });
    expect(cfg.configured).toBe(false);
    expect(cfg.url).toBeNull();
  });

  it('builds valid Vertex endpoint URL when all required env vars are set', () => {
    const cfg = getVertexConfig({
      GOOGLE_CLOUD_PROJECT: 'my-proj',
      GOOGLE_CLOUD_REGION: 'asia-south1',
      VERTEX_ENDPOINT_ID: '12345',
    });
    expect(cfg.configured).toBe(true);
    expect(cfg.url).toBe(
      'https://asia-south1-aiplatform.googleapis.com/v1/projects/my-proj/locations/asia-south1/endpoints/12345:predict'
    );
  });
});

describe('Firebase Write Throttling & Alert Cooldown', () => {
  beforeEach(() => {
    _resetWriteThrottles();
  });

  it('throttles repeated crowd log writes within the interval', () => {
    expect(firebaseService.shouldWriteCrowdData(100_000)).toBe(true);
    expect(firebaseService.shouldWriteCrowdData(105_000)).toBe(false);
    expect(firebaseService.shouldWriteCrowdData(100_000 + CROWD_WRITE_INTERVAL_MS)).toBe(true);
  });

  it('applies per-zone cooldown for high-density alerts', () => {
    const zones = [
      { id: 'food_court', name: 'Food Court', density: 0.92 },
      { id: 'gate_a', name: 'Gate A', density: 0.3 },
    ];
    expect(firebaseService.filterAlertableZones(zones, 0.85, 100_000)).toHaveLength(1);
    expect(firebaseService.filterAlertableZones(zones, 0.85, 110_000)).toHaveLength(0);
    expect(firebaseService.filterAlertableZones(zones, 0.85, 100_000 + ALERT_COOLDOWN_MS)).toHaveLength(1);
  });
});
