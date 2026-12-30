import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import cors from 'cors';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Structured Cloud Logging helper (JSON written to stdout for Cloud Run).
 */
const cloudLogger = {
  log(severity, message, metadata = {}) {
    const entry = {
      severity,
      message,
      timestamp: new Date().toISOString(),
      serviceContext: { service: 'crowdsense-ai', version: '1.0.0' },
      ...metadata,
    };
    console.log(JSON.stringify(entry));
  },
  info(message, meta) { this.log('INFO', message, meta); },
  warn(message, meta) { this.log('WARNING', message, meta); },
  error(message, meta) { this.log('ERROR', message, meta); },
};

/**
 * Builds strict CORS options from a comma-separated allowlist env var.
 * Never combines wildcard '*' with credentials: true.
 *
 * @param {string} [corsOriginEnv='']
 * @returns {import('cors').CorsOptions}
 */
export function buildCorsOptions(corsOriginEnv = process.env.CORS_ORIGIN || '') {
  const origins = corsOriginEnv
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  if (origins.length === 0) {
    // Same-origin only by default
    return { origin: false, credentials: false };
  }

  if (origins.includes('*')) {
    return {
      origin: '*',
      credentials: false,
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    };
  }

  return {
    origin(origin, callback) {
      if (!origin || origins.includes(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  };
}

/**
 * Resolves the GCP region from env, defaulting to asia-south1 (consistent with .env.example).
 */
export function getVertexConfig(env = process.env) {
  const project = (env.GOOGLE_CLOUD_PROJECT || '').trim();
  const region = (env.GOOGLE_CLOUD_REGION || 'asia-south1').trim();
  const endpointId = (env.VERTEX_ENDPOINT_ID || '').trim();
  const accessToken = (env.VERTEX_ACCESS_TOKEN || '').trim();
  const configured = Boolean(project && region && endpointId);
  const url = configured
    ? `https://${region}-aiplatform.googleapis.com/v1/projects/${project}/locations/${region}/endpoints/${endpointId}:predict`
    : null;
  return { project, region, endpointId, accessToken, configured, url };
}

/**
 * Obtains a short-lived GCP access token from env or the Cloud Run metadata server.
 */
async function getGcpAccessToken(config) {
  if (config.accessToken) return config.accessToken;
  try {
    const res = await fetch(
      'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
      {
        headers: { 'Metadata-Flavor': 'Google' },
        signal: AbortSignal.timeout(1500),
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    return data.access_token || null;
  } catch {
    return null;
  }
}

/**
 * Creates the Express application without binding a port (testable).
 */
export function createApp(env = process.env) {
  const app = express();
  const vertexCfg = getVertexConfig(env);
  const vertexHost = `https://${vertexCfg.region}-aiplatform.googleapis.com`;

  app.set('trust proxy', 1);

  app.use(
    helmet({
      frameguard: false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", 'https://www.gstatic.com', 'https://www.googletagmanager.com'],
          connectSrc: [
            "'self'",
            'https://firestore.googleapis.com',
            'https://www.googleapis.com',
            'https://firebase.googleapis.com',
            'https://firebaseinstallations.googleapis.com',
            'https://www.google-analytics.com',
            vertexHost,
            'https://identitytoolkit.googleapis.com',
            'https://securetoken.googleapis.com',
          ],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:', 'https://www.google-analytics.com'],
          frameAncestors: ["'self'", 'https://*.google.com', 'https://*.run.app'],
        },
      },
    })
  );

  app.use(cors(buildCorsOptions(env.CORS_ORIGIN || '')));
  app.use(express.json({ limit: '64kb' }));

  // Separate rate limiters: protect API routes without throttling static assets.
  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many API requests, please try again later.' },
  });

  const healthLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
  });

  // Request logging (skip noise for static asset hits)
  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      if (req.path.startsWith('/assets/')) return;
      cloudLogger.info(`${req.method} ${req.originalUrl}`, {
        httpRequest: {
          requestMethod: req.method,
          requestUrl: req.originalUrl,
          status: res.statusCode,
          latency: `${Date.now() - start}ms`,
        },
      });
    });
    next();
  });

  // Lightweight in-memory prediction telemetry (exposed on /healthz)
  const telemetry = {
    predictRequests: 0,
    invalidRequests: 0,
    vertexSuccess: 0,
    vertexFallbacks: 0,
    lastFallbackReason: null,
    lastLatencyMs: null,
  };

  // Health check endpoint (Cloud Run / uptime monitors)
  app.get('/healthz', healthLimiter, (req, res) => {
    res.status(200).json({
      status: 'healthy',
      service: 'crowdsense-ai',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
      version: '1.0.0',
      checks: {
        server: 'OK',
        vertexConfigured: vertexCfg.configured,
        memory: `${Math.round(process.memoryUsage().heapUsed / 1024 / 1024)}MB`,
        telemetry: { ...telemetry },
      },
    });
  });

  // Server-side Vertex AI inference proxy.
  // Never fabricates a Vertex response when unconfigured or unreachable.
  app.post('/api/predict', apiLimiter, async (req, res) => {
    telemetry.predictRequests += 1;
    const reqStart = Date.now();
    const { historicalData, zones } = req.body || {};

    if (!Array.isArray(historicalData) || historicalData.length === 0) {
      telemetry.invalidRequests += 1;
      return res.status(400).json({
        error: 'historicalData must be a non-empty array of numbers in [0, 1].',
        source: 'invalid_input',
        engine: 'local-wrc',
      });
    }

    if (historicalData.length > 200) {
      telemetry.invalidRequests += 1;
      return res.status(400).json({
        error: 'historicalData exceeds maximum allowed length (200).',
        source: 'invalid_input',
        engine: 'local-wrc',
      });
    }

    const slicedHistory = historicalData.slice(-50);
    const hasInvalidEntry = slicedHistory.some(
      (v) => typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1
    );
    if (hasInvalidEntry) {
      telemetry.invalidRequests += 1;
      return res.status(400).json({
        error: 'historicalData entries must be finite numbers in [0, 1].',
        source: 'invalid_input',
        engine: 'local-wrc',
      });
    }

    if (zones !== undefined && !Array.isArray(zones)) {
      telemetry.invalidRequests += 1;
      return res.status(400).json({
        error: 'zones must be an array when provided.',
        source: 'invalid_input',
        engine: 'local-wrc',
      });
    }

    const sanitizedZones = Array.isArray(zones)
      ? zones.slice(0, 50).filter(
          (z) =>
            z &&
            typeof z === 'object' &&
            typeof z.id === 'string' &&
            typeof z.density === 'number' &&
            Number.isFinite(z.density) &&
            z.density >= 0 &&
            z.density <= 1
        ).map((z) => ({ id: z.id.slice(0, 64), density: z.density }))
      : [];

    if (!vertexCfg.configured) {
      telemetry.vertexFallbacks += 1;
      telemetry.lastFallbackReason = 'not_configured';
      telemetry.lastLatencyMs = Date.now() - reqStart;
      return res.status(503).json({
        error: 'Vertex AI endpoint is not configured on this server.',
        source: 'unavailable',
        engine: 'local-wrc',
        fallbackReason: 'not_configured',
        latencyMs: telemetry.lastLatencyMs,
      });
    }

    const token = await getGcpAccessToken(vertexCfg);
    if (!token) {
      telemetry.vertexFallbacks += 1;
      telemetry.lastFallbackReason = 'missing_credentials';
      telemetry.lastLatencyMs = Date.now() - reqStart;
      cloudLogger.warn('Vertex AI token unavailable');
      return res.status(503).json({
        error: 'GCP credentials are not available for Vertex AI inference.',
        source: 'unavailable',
        engine: 'local-wrc',
        fallbackReason: 'missing_credentials',
        latencyMs: telemetry.lastLatencyMs,
      });
    }

    try {
      const response = await fetch(vertexCfg.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          instances: [{ historicalData: slicedHistory, zones: sanitizedZones }],
        }),
        signal: AbortSignal.timeout(4000),
      });

      const latencyMs = Date.now() - reqStart;
      telemetry.lastLatencyMs = latencyMs;

      if (!response.ok) {
        telemetry.vertexFallbacks += 1;
        telemetry.lastFallbackReason = `upstream_${response.status}`;
        cloudLogger.warn('Vertex AI returned non-OK status', { status: response.status });
        return res.status(502).json({
          error: `Vertex AI upstream error (${response.status}).`,
          source: 'upstream_error',
          engine: 'local-wrc',
          fallbackReason: telemetry.lastFallbackReason,
          latencyMs,
        });
      }

      const json = await response.json();
      const prediction = json?.predictions?.[0];
      if (!prediction || typeof prediction !== 'object') {
        telemetry.vertexFallbacks += 1;
        telemetry.lastFallbackReason = 'malformed_response';
        return res.status(502).json({
          error: 'Vertex AI returned an unexpected response shape.',
          source: 'upstream_error',
          engine: 'local-wrc',
          fallbackReason: 'malformed_response',
          latencyMs,
        });
      }

      telemetry.vertexSuccess += 1;
      telemetry.lastFallbackReason = null;
      return res.status(200).json({
        ...prediction,
        source: 'vertex_ai',
        engine: 'vertex',
        generatedAt: new Date().toISOString(),
        latencyMs,
      });
    } catch (error) {
      const latencyMs = Date.now() - reqStart;
      telemetry.vertexFallbacks += 1;
      telemetry.lastFallbackReason = 'timeout_or_network';
      telemetry.lastLatencyMs = latencyMs;
      cloudLogger.error('Vertex AI request failed', { error: error.message });
      return res.status(504).json({
        error: 'Vertex AI inference request failed or timed out.',
        source: 'upstream_error',
        engine: 'local-wrc',
        fallbackReason: 'timeout_or_network',
        latencyMs,
      });
    }
  });

  // Static frontend bundle (not rate-limited so assets never fail to load)
  app.use(express.static(path.join(__dirname, 'dist')));

  app.get('/admin', (req, res) => {
    res.sendFile(path.join(__dirname, 'dist', 'admin.html'));
  });

  // Express 5 catch-all route syntax
  app.get('/*path', (req, res) => {
    res.sendFile(path.join(__dirname, 'dist', 'index.html'));
  });

  return app;
}

// Start server only when executed directly (not when imported by tests)
const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  const PORT = Number(process.env.PORT) || 3000;
  const app = createApp(process.env);
  const vertexCfg = getVertexConfig(process.env);
  app.listen(PORT, '0.0.0.0', () => {
    cloudLogger.info('CrowdSense AI server started', {
      port: PORT,
      environment: process.env.NODE_ENV || 'development',
      googleCloud: {
        projectId: vertexCfg.project || null,
        region: vertexCfg.region,
        vertexConfigured: vertexCfg.configured,
      },
    });
  });
}
