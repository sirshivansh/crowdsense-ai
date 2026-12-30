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
 * Creates the Express application without binding a port (testable).
 */
export function createApp(env = process.env) {
  const app = express();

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
        engine: 'local-wrc',
        memory: `${Math.round(process.memoryUsage().heapUsed / 1024 / 1024)}MB`,
      },
    });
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
  app.listen(PORT, '0.0.0.0', () => {
    cloudLogger.info('CrowdSense AI server started', {
      port: PORT,
      environment: process.env.NODE_ENV || 'development',
      engine: 'local-wrc',
    });
  });
}
