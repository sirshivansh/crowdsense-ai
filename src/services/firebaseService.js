import { initializeApp } from 'firebase/app';
import {
  getFirestore,
  collection,
  addDoc,
  getDocs,
  query,
  orderBy,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getAnalytics, logEvent } from 'firebase/analytics';
import { getPerformance, trace } from 'firebase/performance';

const env = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};

// Canonical Firebase client configuration resolved from Vite environment variables.
// Client-side Firebase keys identify the project (they are not admin secrets);
// access is enforced by firestore.rules and App Check in production.
const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || '',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'crowdsense-ai-7d584.firebaseapp.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'crowdsense-ai-7d584',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || 'crowdsense-ai-7d584.firebasestorage.app',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: env.VITE_FIREBASE_APP_ID || '',
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID || '',
};

const isDeprecatedProject = firebaseConfig.projectId === 'crowdsense-ai-new';

const isFirebaseConfigured = Boolean(
  !isDeprecatedProject &&
    firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    firebaseConfig.appId
);

// Writes and Installations-backed telemetry (Analytics/Performance) are opt-in
// so demo tabs and restricted API keys do not trigger 403 Installations errors.
const WRITES_ENABLED = env.VITE_ENABLE_FIREBASE_WRITES === 'true';
const TELEMETRY_ENABLED = env.VITE_ENABLE_FIREBASE_TELEMETRY === 'true';

// Throttling / deduplication windows (ms)
export const CROWD_WRITE_INTERVAL_MS = 30_000;
export const ALERT_COOLDOWN_MS = 60_000;

let app = null;
export let db = null;
let auth = null;
let analytics = null;
let perf = null;
let currentUserId = null;

if (isDeprecatedProject && typeof window !== 'undefined') {
  console.warn(
    '[Firebase] Skipping initialization for deprecated project "crowdsense-ai-new". Update VITE_FIREBASE_* environment variables to "crowdsense-ai-7d584".'
  );
}

if (isFirebaseConfigured) {
  try {
    app = initializeApp(firebaseConfig);
    db = getFirestore(app);
    auth = getAuth(app);
  } catch (e) {
    console.warn('[Firebase] Initialization failed:', e.message);
  }

  if (app && typeof window !== 'undefined' && TELEMETRY_ENABLED) {
    if (firebaseConfig.measurementId) {
      try {
        analytics = getAnalytics(app);
      } catch (e) {
        console.warn('[Google Analytics] Not available:', e.message);
      }
    }
    try {
      perf = getPerformance(app);
    } catch (e) {
      console.warn('[Firebase Performance] Not available:', e.message);
    }
  }
}

/**
 * Initializes Firebase Anonymous Authentication when Firebase is configured.
 * @returns {Promise<string|null>}
 */
export async function initAuth() {
  if (!auth) return null;
  try {
    const userCredential = await signInAnonymously(auth);
    currentUserId = userCredential.user.uid;
    if (analytics) {
      logEvent(analytics, 'login', { method: 'anonymous' });
    }
    return currentUserId;
  } catch (error) {
    console.warn('[Firebase Auth] Anonymous sign-in failed:', error.message);
    return null;
  }
}

/**
 * Subscribes to Firebase auth state changes.
 * @param {(uid: string|null) => void} callback
 */
export function onAuthChanged(callback) {
  if (!auth) {
    if (callback) callback(null);
    return;
  }
  onAuthStateChanged(auth, (user) => {
    currentUserId = user ? user.uid : null;
    if (callback) callback(currentUserId);
  });
}

/**
 * Returns the current anonymous session UID, or null.
 * @returns {string|null}
 */
export function getSessionUserId() {
  return currentUserId;
}

// Internal throttle state
let lastCrowdWriteAt = 0;
const lastAlertAtByZone = new Map();

/**
 * Helper to expose/reset throttle state for deterministic unit tests.
 */
export function _resetWriteThrottles() {
  lastCrowdWriteAt = 0;
  lastAlertAtByZone.clear();
}

export const firebaseService = {
  /**
   * Reports honest runtime connectivity status for UI health pills.
   */
  getStatus() {
    return {
      configured: isFirebaseConfigured,
      connected: Boolean(db),
      writesEnabled: WRITES_ENABLED && Boolean(db) && Boolean(currentUserId),
      authenticated: Boolean(currentUserId),
      analyticsActive: Boolean(analytics),
      performanceActive: Boolean(perf),
      projectId: firebaseConfig.projectId || null,
    };
  },

  /**
   * Checks whether a crowd log write should proceed given the throttle window.
   * Exported as a method so tests can verify throttling without network calls.
   */
  shouldWriteCrowdData(now = Date.now(), intervalMs = CROWD_WRITE_INTERVAL_MS) {
    if (now - lastCrowdWriteAt < intervalMs) return false;
    lastCrowdWriteAt = now;
    return true;
  },

  /**
   * Filters zones whose alert cooldown has elapsed and records their alert time.
   */
  filterAlertableZones(zones, threshold = 0.85, now = Date.now(), cooldownMs = ALERT_COOLDOWN_MS) {
    if (!Array.isArray(zones)) return [];
    const eligible = [];
    for (const zone of zones) {
      if (!zone || typeof zone.density !== 'number' || zone.density < threshold) continue;
      const prev = lastAlertAtByZone.get(zone.id) || 0;
      if (now - prev >= cooldownMs) {
        lastAlertAtByZone.set(zone.id, now);
        eligible.push(zone);
      }
    }
    return eligible;
  },

  /**
   * Persists crowd density snapshot to Firestore (throttled and opt-in).
   * @param {Array<{id: string, name: string, density: number}>} zones
   * @returns {Promise<string|null>}
   */
  async saveCrowdData(zones) {
    if (!Array.isArray(zones) || zones.length === 0) return null;
    if (!db || !WRITES_ENABLED || !currentUserId) return null;
    if (!this.shouldWriteCrowdData()) return null;

    try {
      const sanitizedZones = zones.slice(0, 50).map((z) => ({
        id: String(z.id).slice(0, 64),
        name: String(z.name).slice(0, 100),
        density: Math.max(0, Math.min(1, Number(z.density) || 0)),
      }));

      const docRef = await addDoc(collection(db, 'crowdLogs'), {
        zones: sanitizedZones,
        sessionId: currentUserId,
        timestamp: serverTimestamp(),
      });

      if (analytics) {
        logEvent(analytics, 'crowd_data_saved', { zone_count: sanitizedZones.length });
      }
      return docRef.id;
    } catch (error) {
      console.error('[Firebase] saveCrowdData failed:', error.message);
      return null;
    }
  },

  /**
   * Fetches latest crowd data logs from Firestore.
   * @param {number} [count=10]
   * @returns {Promise<Array<object>>}
   */
  async getCrowdData(count = 10) {
    if (!db || !currentUserId) return [];
    const safeCount = typeof count === 'number' && count >= 1 ? Math.min(50, Math.floor(count)) : 10;
    try {
      const q = query(collection(db, 'crowdLogs'), orderBy('timestamp', 'desc'), limit(safeCount));
      const querySnapshot = await getDocs(q);
      return querySnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    } catch (error) {
      console.error('[Firebase] getCrowdData failed:', error.message);
      return [];
    }
  },

  /**
   * Logs AI trend predictions to Firestore (opt-in when writes are enabled).
   * @param {object} prediction
   * @returns {Promise<void>}
   */
  async logPrediction(prediction) {
    if (!prediction || typeof prediction !== 'object') return;
    if (!db || !WRITES_ENABLED || !currentUserId) return;

    try {
      const allowedSources = ['local_wrc', 'vertex_ai', 'operator'];
      const payload = {
        isIncreasing: Boolean(prediction.isIncreasing),
        confidence: Math.max(0, Math.min(1, Number(prediction.confidence) || 0)),
        message: String(prediction.message || '').slice(0, 240),
        trendScore: Number.isFinite(prediction.trendScore) ? prediction.trendScore : 0,
        source: allowedSources.includes(prediction.source) ? prediction.source : 'local_wrc',
        sessionId: currentUserId,
        timestamp: serverTimestamp(),
      };
      await addDoc(collection(db, 'predictionLogs'), payload);

      if (analytics) {
        logEvent(analytics, 'ai_prediction_logged', {
          confidence: payload.confidence,
          is_increasing: payload.isIncreasing,
          source: payload.source,
        });
      }
    } catch (error) {
      console.error('[Firebase] logPrediction failed:', error.message);
    }
  },

  /**
   * Triggers throttled Firestore alerts when zones breach the density threshold.
   * @param {Array<{id: string, name: string, density: number}>} zones
   * @param {number} [threshold=0.85]
   * @returns {Promise<void>}
   */
  async triggerAlertIfHighDensity(zones, threshold = 0.85) {
    if (!db || !WRITES_ENABLED || !currentUserId) return;
    const eligible = this.filterAlertableZones(zones, threshold);
    if (eligible.length === 0) return;

    try {
      for (const zone of eligible) {
        await addDoc(collection(db, 'activeAlerts'), {
          zoneId: String(zone.id).slice(0, 64),
          zoneName: String(zone.name).slice(0, 100),
          density: Math.max(0, Math.min(1, Number(zone.density) || 0)),
          priority: 'HIGH',
          sessionId: currentUserId,
          timestamp: serverTimestamp(),
        });
      }
      if (analytics) {
        logEvent(analytics, 'high_density_alert', {
          zones_affected: eligible.length,
          max_density: Math.max(...eligible.map((z) => z.density)),
        });
      }
    } catch (error) {
      console.error('[Firebase] triggerAlertIfHighDensity failed:', error.message);
    }
  },

  /**
   * Logs a structured system event to Firestore (opt-in when writes are enabled).
   * @param {{ type: string, metadata?: object }} event
   * @returns {Promise<void>}
   */
  async logSystemEvent(event) {
    if (!event || typeof event.type !== 'string' || !event.type.trim()) return;
    if (!db || !WRITES_ENABLED || !currentUserId) return;

    try {
      const entry = {
        type: event.type.trim().slice(0, 64),
        timestamp: Date.now(),
        metadata: event.metadata && typeof event.metadata === 'object' ? event.metadata : {},
        sessionId: currentUserId,
        serverTimestamp: serverTimestamp(),
      };
      await addDoc(collection(db, 'systemEvents'), entry);

      if (analytics) {
        logEvent(analytics, `system_${entry.type}`, entry.metadata);
      }
    } catch (error) {
      console.error('[Firebase] logSystemEvent failed:', error.message);
    }
  },

  startPerformanceTrace(traceName) {
    if (!perf) return null;
    try {
      const t = trace(perf, traceName);
      t.start();
      return t;
    } catch (e) {
      console.warn('[Firebase Performance] Trace error:', e.message);
      return null;
    }
  },

  logAnalyticsEvent(eventName, params = {}) {
    if (!analytics) return;
    try {
      logEvent(analytics, eventName, params);
    } catch (e) {
      console.warn('[Google Analytics] Event logging error:', e.message);
    }
  },

  /**
   * Saves a shareable scenario or evacuation plan (opt-in Firestore, graceful localStorage fallback).
   * @param {{ title: string, venueId: string, mode: string, seed?: number, destinationId?: string, routeProfile?: string, note?: string }} plan
   * @returns {Promise<{ id: string, storedIn: 'firestore'|'local', createdAt: string } & object>}
   */
  async saveScenarioPlan(plan) {
    const cleanPlan = {
      id: `plan_${Date.now()}`,
      title: String(plan?.title || 'Saved Evac Plan').trim().slice(0, 80),
      venueId: String(plan?.venueId || 'main_stadium').slice(0, 40),
      mode: String(plan?.mode || 'normal').slice(0, 32),
      seed: Number.isFinite(Number(plan?.seed)) ? Math.floor(Number(plan.seed)) : 2026,
      destinationId: String(plan?.destinationId || 'gate_a').slice(0, 32),
      routeProfile: String(plan?.routeProfile || 'fastest').slice(0, 24),
      note: String(plan?.note || '').trim().slice(0, 240),
      createdAt: new Date().toISOString(),
      storedIn: 'local',
    };

    if (db && WRITES_ENABLED && currentUserId) {
      try {
        const ref = await addDoc(collection(db, 'savedPlans'), {
          ...cleanPlan,
          sessionId: currentUserId,
          timestamp: serverTimestamp(),
        });
        cleanPlan.id = ref.id;
        cleanPlan.storedIn = 'firestore';
        return cleanPlan;
      } catch (e) {
        console.warn('[Firebase] saveScenarioPlan fallback to local:', e.message);
      }
    }

    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const existing = JSON.parse(window.localStorage.getItem('crowdsense-saved-plans') || '[]');
        const next = [cleanPlan, ...(Array.isArray(existing) ? existing : [])].slice(0, 25);
        window.localStorage.setItem('crowdsense-saved-plans', JSON.stringify(next));
      } catch {
        // Ignore quota errors
      }
    }
    return cleanPlan;
  },

  /**
   * Loads saved scenario/evac plans (opt-in Firestore or localStorage fallback).
   * @param {number} [count=10]
   */
  async loadScenarioPlans(count = 10) {
    const safeCount = Math.max(1, Math.min(25, Math.floor(Number(count) || 10)));
    if (db && currentUserId) {
      try {
        const q = query(collection(db, 'savedPlans'), orderBy('timestamp', 'desc'), limit(safeCount));
        const snap = await getDocs(q);
        return snap.docs.map((d) => ({ id: d.id, ...d.data(), storedIn: 'firestore' }));
      } catch {
        // Fall through to local cache
      }
    }
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const raw = JSON.parse(window.localStorage.getItem('crowdsense-saved-plans') || '[]');
        return Array.isArray(raw) ? raw.slice(0, safeCount) : [];
      } catch {
        return [];
      }
    }
    return [];
  },

  /**
   * Saves an operator log note (opt-in Firestore or localStorage fallback).
   * @param {string} text
   * @param {string} [author='Operator']
   */
  async saveOperatorNote(text, author = 'Operator') {
    const clean = String(text || '').trim().slice(0, 280);
    if (!clean) return null;
    const entry = {
      id: `note_${Date.now()}`,
      text: clean,
      author: String(author || 'Operator').slice(0, 40),
      createdAt: new Date().toISOString(),
      storedIn: 'local',
    };

    if (db && WRITES_ENABLED && currentUserId) {
      try {
        const ref = await addDoc(collection(db, 'operatorNotes'), {
          ...entry,
          sessionId: currentUserId,
          timestamp: serverTimestamp(),
        });
        entry.id = ref.id;
        entry.storedIn = 'firestore';
        return entry;
      } catch (e) {
        console.warn('[Firebase] saveOperatorNote fallback to local:', e.message);
      }
    }

    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const existing = JSON.parse(window.localStorage.getItem('crowdsense-operator-notes') || '[]');
        const next = [entry, ...(Array.isArray(existing) ? existing : [])].slice(0, 30);
        window.localStorage.setItem('crowdsense-operator-notes', JSON.stringify(next));
      } catch {
        // Ignore quota errors
      }
    }
    return entry;
  },

  async loadOperatorNotes(count = 15) {
    const safeCount = Math.max(1, Math.min(30, Math.floor(Number(count) || 15)));
    if (db && currentUserId) {
      try {
        const q = query(collection(db, 'operatorNotes'), orderBy('timestamp', 'desc'), limit(safeCount));
        const snap = await getDocs(q);
        return snap.docs.map((d) => ({ id: d.id, ...d.data(), storedIn: 'firestore' }));
      } catch {
        // Fall through
      }
    }
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const raw = JSON.parse(window.localStorage.getItem('crowdsense-operator-notes') || '[]');
        return Array.isArray(raw) ? raw.slice(0, safeCount) : [];
      } catch {
        return [];
      }
    }
    return [];
  },
};
