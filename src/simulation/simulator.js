const MAX_HISTORY_LENGTH = 10;
const MAX_EVENT_LOG_LENGTH = 60;
const OVERRIDES_STORAGE_KEY = 'crowdsense-ops-overrides';

export const DATA_SOURCES = Object.freeze({
  demo_simulator: {
    id: 'demo_simulator',
    label: 'Demo Simulator',
    badge: 'SIMULATED DATA',
    available: true,
    description: 'Synthetic crowd and wait-time stream controlled manually from this console.',
  },
  live_firebase: {
    id: 'live_firebase',
    label: 'Live Firebase Data',
    badge: 'NOT CONFIGURED',
    available: false,
    description: 'Requires VITE_FIREBASE_* credentials and an authenticated Firestore feed.',
  },
  real_sensors: {
    id: 'real_sensors',
    label: 'Real Sensor Data',
    badge: 'NOT INTEGRATED',
    available: false,
    description: 'Hardware / computer-vision stadium sensors are not yet connected.',
  },
});

export const VENUES = Object.freeze([
  { id: 'main_stadium', name: 'Main Stadium', capacity: 60000, baselineAttendance: 54200, scale: 1.0 },
  { id: 'north_arena', name: 'North Arena', capacity: 22000, baselineAttendance: 17850, scale: 0.78 },
  { id: 'west_field', name: 'West Community Field', capacity: 12000, baselineAttendance: 6420, scale: 0.56 },
]);

export const SCENARIOS = Object.freeze([
  { id: 'normal', label: 'Normal Flow', description: 'Balanced stadium baseline across all 6 zones.' },
  { id: 'ingress', label: 'Ingress Surge', description: 'Pre-match entry wave stacking Gate A & Gate B queues.' },
  { id: 'halftime', label: 'Halftime Wave', description: 'Heavy concourse rush toward Food Court & Restrooms.' },
  { id: 'peak', label: 'Peak Crowd', description: 'High stadium-wide pressure near capacity (96%).' },
  { id: 'gate_closure', label: 'Gate Closure (A)', description: 'Gate A closed; inbound/egress flow diverted to Gate B.' },
  { id: 'medical_hold', label: 'Medical / Security Hold', description: 'Section 101 cordoned; nearby concourses elevated.' },
  { id: 'emergency', label: 'Emergency Evac', description: 'Full evacuation; Food Court & Restrooms N blocked.' },
]);

export const ALERT_THRESHOLDS = Object.freeze({
  WATCH: 0.65,
  HIGH: 0.75,
  CRITICAL: 0.85,
  HYSTERESIS_CLEAR: 0.06,
  COOLDOWN_MS: 12_000,
});

const SEVERITY_RANK = { NONE: 0, WATCH: 1, HIGH: 2, CRITICAL: 3 };

/**
 * Deterministic mulberry32 PRNG for repeatable stress-test replays.
 */
function createSeededPrng(seed) {
  let s = (Number(seed) || 2026) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createInitialZones(scale = 1.0) {
  const clamp = (v) => Number(Math.max(0.1, Math.min(0.95, v * scale)).toFixed(3));
  return [
    { id: 'gate_a', name: 'Gate A', type: 'gate', density: clamp(0.32), x: 100, y: 300 },
    { id: 'gate_b', name: 'Gate B', type: 'gate', density: clamp(0.24), x: 900, y: 300 },
    { id: 'section_101', name: 'Section 101', type: 'stand', density: clamp(0.68), x: 500, y: 60 },
    { id: 'section_205', name: 'Section 205', type: 'stand', density: clamp(0.46), x: 500, y: 540 },
    { id: 'food_court', name: 'Food Court', type: 'facility', density: clamp(0.79), x: 850, y: 540 },
    { id: 'restroom_north', name: 'Restrooms N', type: 'facility', density: clamp(0.52), x: 150, y: 60 },
  ];
}

function createInitialWaitTimes(scale = 1.0) {
  const s = (n) => Math.max(1, Math.round(n * scale));
  return [
    { id: 'food', name: 'Burger Stand 1', time: s(14) },
    { id: 'rest', name: 'Restroom North', time: s(5) },
    { id: 'merch', name: 'Merch Tent A', time: s(22) },
  ];
}

export function loadPersistedOverrides() {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(OVERRIDES_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function savePersistedOverrides(overrides) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(OVERRIDES_STORAGE_KEY, JSON.stringify(overrides));
  } catch {
    // Ignore storage quota / sandbox restrictions
  }
}

/**
 * Event-driven stadium crowd simulator.
 *
 * IMPORTANT:
 * - Does NOT auto-start on page load (default singleton uses autoStart: false).
 * - Only mutates densities or emits random alerts while status === 'running'.
 * - Supports deterministic seeded replays for repeatable demos & stress tests.
 * - Uses hysteresis + cooldown debouncing for WATCH -> HIGH -> CRITICAL escalation.
 * - All generated values are explicitly labeled as SIMULATED DATA.
 */
export class DataSimulator {
  constructor({ autoStart = false, venueId = 'main_stadium', seed = 2026, seeded = true } = {}) {
    /** @type {Record<string, Function[]>} */
    this.listeners = {};
    /** @type {'normal'|'ingress'|'halftime'|'peak'|'gate_closure'|'medical_hold'|'emergency'} */
    this.mode = 'normal';
    /** @type {'idle'|'running'|'paused'} */
    this.status = 'idle';
    /** @type {'demo_simulator'|'live_firebase'|'real_sensors'} */
    this.dataSource = 'demo_simulator';
    /** @type {string} */
    this.venueId = VENUES.some((v) => v.id === venueId) ? venueId : 'main_stadium';
    /** @type {Set<string>} */
    this.blockedZones = new Set();
    /** @type {ReturnType<typeof setInterval>[]} */
    this._intervals = [];
    /** @type {Array<{ id: number, timestamp: string, category: string, message: string, severity: 'info'|'warning'|'critical' }>} */
    this.eventLog = [];
    this._eventSeq = 0;

    // Deterministic replay PRNG state
    this.seed = Number.isFinite(Number(seed)) ? Math.floor(Number(seed)) : 2026;
    this.seeded = Boolean(seeded);
    this._prng = createSeededPrng(this.seed);

    // Alert hysteresis & cooldown tracker per zone
    /** @type {Map<string, { severity: 'NONE'|'WATCH'|'HIGH'|'CRITICAL', lastAlertAt: number }>} */
    this._alertState = new Map();

    // Operator capacity / gate overrides synced cleanly from Ops Admin
    this.overrides = {
      capacity: null,
      gateCapA: 3000,
      gateCapB: 3000,
      blockedZones: [],
    };

    this.state = this._buildInitialState();
    this._logEvent('system', 'Initialized in Demo Simulator mode (simulation idle).', 'info');

    if (autoStart) {
      this.startSimulation();
    }
  }

  _rand() {
    return this.seeded ? this._prng() : Math.random();
  }

  /**
   * Configures deterministic replay seed and resets PRNG cursor.
   * @param {number} seed
   * @param {boolean} [seeded=true]
   */
  setSeed(seed, seeded = true) {
    const parsed = Math.floor(Number(seed));
    this.seed = Number.isFinite(parsed) ? parsed : 2026;
    this.seeded = Boolean(seeded);
    this._prng = createSeededPrng(this.seed);
    this._logEvent('system', `Replay seed set to ${this.seed} (${this.seeded ? 'deterministic' : 'random'}).`, 'info');
    this.emit('seed:changed', { seed: this.seed, seeded: this.seeded });
  }

  get isRunning() {
    return this.status === 'running';
  }

  get currentVenue() {
    return VENUES.find((v) => v.id === this.venueId) || VENUES[0];
  }

  get effectiveCapacity() {
    if (Number.isFinite(this.overrides.capacity) && this.overrides.capacity >= 500) {
      return Math.round(this.overrides.capacity);
    }
    return this.currentVenue.capacity;
  }

  get gateCapacities() {
    return {
      gate_a: Math.max(200, Math.round(Number(this.overrides.gateCapA) || 3000)),
      gate_b: Math.max(200, Math.round(Number(this.overrides.gateCapB) || 3000)),
    };
  }

  _buildInitialState() {
    const venue = this.currentVenue;
    const zones = createInitialZones(venue.scale);
    const zoneHistories = {};
    for (const z of zones) {
      zoneHistories[z.id] = [z.density, z.density, z.density];
    }
    const avg = Number((zones.reduce((sum, z) => sum + z.density, 0) / zones.length).toFixed(3));
    const historicalDensity = [avg, avg, avg, avg];

    return {
      venueId: venue.id,
      venueName: venue.name,
      capacity: this.effectiveCapacity,
      attendance: Math.min(this.effectiveCapacity, venue.baselineAttendance),
      zones,
      waitTimes: createInitialWaitTimes(venue.scale),
      historicalDensity,
      zoneHistories,
      tickCount: 0,
      isSimulated: true,
      seed: this.seed,
      gateCapacities: this.gateCapacities,
    };
  }

  _logEvent(category, message, severity = 'info') {
    const entry = {
      id: ++this._eventSeq,
      timestamp: new Date().toISOString(),
      category,
      message,
      severity,
    };
    this.eventLog.unshift(entry);
    if (this.eventLog.length > MAX_EVENT_LOG_LENGTH) {
      this.eventLog.pop();
    }
    this.emit('event:log', entry);
    return entry;
  }

  /**
   * Evaluates alert escalation with hysteresis & anti-flap cooldown.
   * Escalates WATCH (65%) -> HIGH (75%) -> CRITICAL (85%).
   * Requires dropping `HYSTERESIS_CLEAR` (6%) below a band before de-escalating.
   * @param {object} zone
   * @param {number} [now=Date.now()]
   * @param {boolean} [forceEmit=false]
   * @returns {object|null} Structured alert event if emitted
   */
  _evaluateZoneAlert(zone, now = Date.now(), forceEmit = false) {
    const d = zone.density;
    const prev = this._alertState.get(zone.id) || { severity: 'NONE', lastAlertAt: 0 };
    const prevRank = SEVERITY_RANK[prev.severity];

    let target = 'NONE';
    if (d >= ALERT_THRESHOLDS.CRITICAL) target = 'CRITICAL';
    else if (d >= ALERT_THRESHOLDS.HIGH) target = 'HIGH';
    else if (d >= ALERT_THRESHOLDS.WATCH) target = 'WATCH';

    const targetRank = SEVERITY_RANK[target];

    // Hysteresis: only de-escalate if density falls at least 6% below current band floor
    if (targetRank < prevRank) {
      const bandFloor =
        prev.severity === 'CRITICAL'
          ? ALERT_THRESHOLDS.CRITICAL
          : prev.severity === 'HIGH'
          ? ALERT_THRESHOLDS.HIGH
          : ALERT_THRESHOLDS.WATCH;
      if (d > bandFloor - ALERT_THRESHOLDS.HYSTERESIS_CLEAR) {
        return null; // Hold previous severity inside hysteresis band
      }
      this._alertState.set(zone.id, { severity: target, lastAlertAt: prev.lastAlertAt });
      return null;
    }

    if (targetRank === 0) return null;

    const escalated = targetRank > prevRank;
    const cooldownElapsed =
      prev.lastAlertAt === 0 || now - prev.lastAlertAt >= ALERT_THRESHOLDS.COOLDOWN_MS;
    if (!forceEmit && (!escalated || !cooldownElapsed)) {
      // Allow immediate CRITICAL escalation even during cooldown to protect safety
      if (!(target === 'CRITICAL' && prev.severity !== 'CRITICAL')) {
        return null;
      }
    }

    this._alertState.set(zone.id, { severity: target, lastAlertAt: now });
    const msg =
      target === 'CRITICAL'
        ? `[CRITICAL] ${zone.name} reached ${Math.round(d * 100)}% density — divert traffic immediately.`
        : target === 'HIGH'
        ? `[HIGH] ${zone.name} congestion at ${Math.round(d * 100)}% — monitor outflow.`
        : `[WATCH] ${zone.name} approaching threshold (${Math.round(d * 100)}%).`;

    const structured = {
      zoneId: zone.id,
      zoneName: zone.name,
      density: zone.density,
      severity: target,
      previousSeverity: prev.severity,
      escalated,
      message: msg,
      timestamp: new Date(now).toISOString(),
    };
    this._logEvent('alert', msg, target === 'CRITICAL' ? 'critical' : 'warning');
    this.emit('alert:structured', structured);
    this.emit('alert', msg);
    return structured;
  }

  /**
   * Manually toggles blocked state for any zone or gate (used by Ops Admin & Command Center).
   * @param {string} zoneId
   * @param {boolean} [forceState]
   * @returns {boolean} New blocked status
   */
  toggleZoneBlocked(zoneId, forceState) {
    if (!this.state.zones.some((z) => z.id === zoneId)) return false;
    const nextBlocked = typeof forceState === 'boolean' ? forceState : !this.blockedZones.has(zoneId);
    if (nextBlocked) this.blockedZones.add(zoneId);
    else this.blockedZones.delete(zoneId);

    this.overrides.blockedZones = Array.from(this.blockedZones);
    savePersistedOverrides(this.overrides);

    const zName = this.state.zones.find((z) => z.id === zoneId)?.name || zoneId;
    this._logEvent(
      'override',
      `${zName} marked ${nextBlocked ? 'BLOCKED / CLOSED' : 'OPEN'} by operator.`,
      nextBlocked ? 'warning' : 'info'
    );
    this.emit('update:heatmap', this.state.zones);
    this.emit('mode:changed', this.mode);
    return nextBlocked;
  }

  /**
   * Applies venue capacity, gate throughput capacities, and blocked zone overrides.
   * Persists locally so Ops Admin (/admin.html) and Command Center stay synchronized.
   * @param {{ capacity?: number|null, gateCapA?: number, gateCapB?: number, blockedZones?: string[] }} partial
   * @param {boolean} [persist=true]
   */
  applyOverrides(partial = {}, persist = true) {
    if ('capacity' in partial) {
      const cap = partial.capacity === null || partial.capacity === '' ? null : Number(partial.capacity);
      this.overrides.capacity = cap !== null && Number.isFinite(cap) && cap >= 500 ? Math.round(cap) : null;
      this.state.capacity = this.effectiveCapacity;
      this.state.attendance = Math.min(this.state.attendance, this.state.capacity);
    }
    if (Number.isFinite(Number(partial.gateCapA)) && Number(partial.gateCapA) >= 200) {
      this.overrides.gateCapA = Math.round(Number(partial.gateCapA));
    }
    if (Number.isFinite(Number(partial.gateCapB)) && Number(partial.gateCapB) >= 200) {
      this.overrides.gateCapB = Math.round(Number(partial.gateCapB));
    }
    this.state.gateCapacities = this.gateCapacities;

    if (Array.isArray(partial.blockedZones)) {
      this.blockedZones.clear();
      for (const zId of partial.blockedZones) {
        if (this.state.zones.some((z) => z.id === zId)) {
          this.blockedZones.add(zId);
        }
      }
      this.overrides.blockedZones = Array.from(this.blockedZones);
    }

    if (persist) {
      savePersistedOverrides(this.overrides);
    }
    this.emit('overrides:changed', { ...this.overrides, gateCapacities: this.gateCapacities });
    this.emit('update:heatmap', this.state.zones);
  }

  /**
   * Closed-loop congestion feedback: shifts modest crowd load onto the zones used
   * by an active route or evac plan so secondary bottlenecks (e.g., all traffic pushed
   * to Gate A) visibly emerge during simulation.
   * @param {string[]} routeZoneIds
   * @param {number} [intensity=0.04]
   */
  applyFollowThrough(routeZoneIds, intensity = 0.04) {
    if (!Array.isArray(routeZoneIds) || routeZoneIds.length === 0) return;
    const unique = new Set(routeZoneIds);
    const step = Math.max(0.01, Math.min(0.15, Number(intensity) || 0.04));

    this.state.zones.forEach((zone) => {
      if (this.blockedZones.has(zone.id)) return;
      if (unique.has(zone.id)) {
        // Gates accumulate faster when everyone funnels into one exit
        const mult = zone.type === 'gate' ? 1.35 : 0.75;
        zone.density = Number(Math.min(0.98, zone.density + step * mult).toFixed(3));
      } else {
        // Slight relief on bypassed zones
        zone.density = Number(Math.max(0.1, zone.density - step * 0.25).toFixed(3));
      }
      this._recordZoneDensity(zone);
    });

    this._recordAverageDensity();
    this.emit('update:heatmap', this.state.zones);
    this.emit('update:predictions', this.state.historicalDensity);
    this.state.zones.forEach((zone) => this._evaluateZoneAlert(zone));
  }

  /**
   * Switches the active venue preset and resets state to that venue's baseline.
   * Stops any active simulation so switching venues never leaves stray timers.
   * @param {string} venueId
   */
  setVenue(venueId) {
    const target = VENUES.find((v) => v.id === venueId);
    if (!target || target.id === this.venueId) return false;
    this._clearTimers();
    this.status = 'idle';
    this.mode = 'normal';
    this.blockedZones.clear();
    this._alertState.clear();
    this.overrides.capacity = null;
    this.venueId = target.id;
    this._prng = createSeededPrng(this.seed);
    this.state = this._buildInitialState();
    this._logEvent('venue', `Switched to ${target.name} baseline (simulated, idle).`, 'info');
    this.emit('simulation:status', this.status);
    this.emit('venue:changed', target);
    this.emit('update:heatmap', this.state.zones);
    this.emit('update:waitTimes', this.state.waitTimes);
    this.emit('update:predictions', this.state.historicalDensity);
    this.emit('mode:changed', this.mode);
    return true;
  }

  /**
   * Changes the declared data source label.
   * @param {'demo_simulator'|'live_firebase'|'real_sensors'} sourceId
   */
  setDataSource(sourceId) {
    if (!DATA_SOURCES[sourceId]) return false;
    this.dataSource = sourceId;
    this._logEvent('source', `Data source view set to ${DATA_SOURCES[sourceId].label}.`, 'info');
    this.emit('source:changed', DATA_SOURCES[sourceId]);
    return true;
  }

  /**
   * Switches the simulator into a named stress-test scenario.
   * @param {'normal'|'ingress'|'halftime'|'peak'|'gate_closure'|'medical_hold'|'emergency'} scenario
   */
  simulateScenario(scenario) {
    const allowed = ['normal', 'ingress', 'halftime', 'peak', 'gate_closure', 'medical_hold', 'emergency'];
    if (!allowed.includes(scenario)) return;
    this.mode = scenario;
    this._alertState.clear();
    const scale = this.currentVenue.scale;
    const clamp = (v) => Number(Math.max(0.1, Math.min(0.98, v)).toFixed(3));
    const now = Date.now();

    if (scenario === 'emergency') {
      this.state.zones.forEach((zone) => {
        zone.density = Math.min(1.0, Number((zone.density + 0.3 + this._rand() * 0.15).toFixed(3)));
        this._recordZoneDensity(zone);
      });
      this.blockedZones.clear();
      this.blockedZones.add('food_court');
      this.blockedZones.add('restroom_north');

      this._recordAverageDensity();
      this._logEvent('emergency', 'Emergency evacuation mode activated. Food Court & Restrooms N blocked.', 'critical');
      this.emit('update:heatmap', this.state.zones);
      this.emit('update:predictions', this.state.historicalDensity);
      const evacMsg = 'EMERGENCY EVACUATION — proceed to nearest open exit immediately.';
      this.emit('alert:structured', {
        zoneId: 'stadium',
        zoneName: 'Stadium-Wide',
        density: 1.0,
        severity: 'CRITICAL',
        previousSeverity: 'NONE',
        escalated: true,
        message: evacMsg,
        timestamp: new Date(now).toISOString(),
      });
      this.emit('alert', evacMsg);
      this.state.zones.forEach((z) => {
        if (z.density >= ALERT_THRESHOLDS.CRITICAL) {
          const msg = `Critical density at ${z.name} (${Math.round(z.density * 100)}%) — avoid this zone.`;
          this._alertState.set(z.id, { severity: 'CRITICAL', lastAlertAt: now });
          this.emit('alert:structured', {
            zoneId: z.id,
            zoneName: z.name,
            density: z.density,
            severity: 'CRITICAL',
            previousSeverity: 'NONE',
            escalated: true,
            message: msg,
            timestamp: new Date(now).toISOString(),
          });
          this.emit('alert', msg);
        }
      });
    } else if (scenario === 'ingress') {
      this.blockedZones.clear();
      const map = { gate_a: 0.84, gate_b: 0.78, section_101: 0.42, section_205: 0.38, food_court: 0.35, restroom_north: 0.32 };
      this.state.zones.forEach((z) => {
        z.density = clamp((map[z.id] ?? 0.5) * (0.9 + 0.1 * scale));
        this._recordZoneDensity(z);
      });
      this.state.waitTimes = [
        { id: 'food', name: 'Burger Stand 1', time: 8 },
        { id: 'rest', name: 'Restroom North', time: 6 },
        { id: 'merch', name: 'Merch Tent A', time: 24 },
      ];
      this.state.attendance = Math.round(this.effectiveCapacity * 0.74);
      this._recordAverageDensity();
      this._logEvent('scenario', 'Ingress surge scenario applied (heavy Gate A/B queues).', 'warning');
      this.emit('update:heatmap', this.state.zones);
      this.emit('update:waitTimes', this.state.waitTimes);
      this.emit('update:predictions', this.state.historicalDensity);
      this.state.zones.forEach((z) => this._evaluateZoneAlert(z, now, z.density >= ALERT_THRESHOLDS.HIGH));
    } else if (scenario === 'halftime') {
      this.blockedZones.clear();
      const map = { gate_a: 0.22, gate_b: 0.26, section_101: 0.48, section_205: 0.44, food_court: 0.91, restroom_north: 0.82 };
      this.state.zones.forEach((z) => {
        z.density = clamp(map[z.id] ?? 0.55);
        this._recordZoneDensity(z);
      });
      this.state.waitTimes = [
        { id: 'food', name: 'Burger Stand 1', time: 29 },
        { id: 'rest', name: 'Restroom North', time: 18 },
        { id: 'merch', name: 'Merch Tent A', time: 16 },
      ];
      this.state.attendance = Math.round(this.effectiveCapacity * 0.91);
      this._recordAverageDensity();
      this._logEvent('scenario', 'Halftime wave applied (Food Court & Restrooms surging).', 'warning');
      this.emit('update:heatmap', this.state.zones);
      this.emit('update:waitTimes', this.state.waitTimes);
      this.emit('update:predictions', this.state.historicalDensity);
      this.state.zones.forEach((z) => this._evaluateZoneAlert(z, now, z.density >= ALERT_THRESHOLDS.HIGH));
    } else if (scenario === 'gate_closure') {
      this.blockedZones.clear();
      this.blockedZones.add('gate_a');
      const map = { gate_a: 0.95, gate_b: 0.72, section_101: 0.66, section_205: 0.58, food_court: 0.64, restroom_north: 0.48 };
      this.state.zones.forEach((z) => {
        z.density = clamp(map[z.id] ?? 0.6);
        this._recordZoneDensity(z);
      });
      this._recordAverageDensity();
      this._logEvent('scenario', 'Gate Closure scenario: Gate A closed; rerouting load to Gate B.', 'warning');
      this.emit('update:heatmap', this.state.zones);
      this.emit('update:predictions', this.state.historicalDensity);
      this._evaluateZoneAlert(this.state.zones.find((z) => z.id === 'gate_b'), now, true);
    } else if (scenario === 'medical_hold') {
      this.blockedZones.clear();
      this.blockedZones.add('section_101');
      const map = { gate_a: 0.44, gate_b: 0.36, section_101: 0.92, section_205: 0.62, food_court: 0.71, restroom_north: 0.68 };
      this.state.zones.forEach((z) => {
        z.density = clamp(map[z.id] ?? 0.6);
        this._recordZoneDensity(z);
      });
      this._recordAverageDensity();
      this._logEvent('scenario', 'Medical/Security Hold: Section 101 cordoned off.', 'critical');
      this.emit('update:heatmap', this.state.zones);
      this.emit('update:predictions', this.state.historicalDensity);
      this._evaluateZoneAlert(this.state.zones.find((z) => z.id === 'section_101'), now, true);
    } else if (scenario === 'peak') {
      this.blockedZones.clear();
      this.state.zones.forEach((zone) => {
        zone.density = Math.min(0.95, Number(Math.max(zone.density + 0.25, 0.72).toFixed(3)));
        this._recordZoneDensity(zone);
      });
      this.state.attendance = Math.min(
        this.effectiveCapacity,
        Math.round(this.effectiveCapacity * 0.96)
      );
      this._recordAverageDensity();
      this._logEvent('scenario', 'Peak crowd scenario applied (simulated surge).', 'warning');
      this.emit('update:heatmap', this.state.zones);
      this.emit('update:predictions', this.state.historicalDensity);
      this.emit('alert:structured', {
        zoneId: 'stadium',
        zoneName: 'Stadium-Wide',
        density: 0.85,
        severity: 'HIGH',
        previousSeverity: 'NONE',
        escalated: true,
        message: 'Peak crowd pressure simulated across stadium zones.',
        timestamp: new Date(now).toISOString(),
      });
      this.emit('alert', 'Peak crowd pressure simulated across stadium zones.');
    } else {
      this.blockedZones.clear();
      const baseline = createInitialZones(scale);
      this.state.zones.forEach((zone, idx) => {
        zone.density = baseline[idx].density;
        this._recordZoneDensity(zone);
      });
      this.state.waitTimes = createInitialWaitTimes(scale);
      this.state.attendance = Math.min(this.effectiveCapacity, this.currentVenue.baselineAttendance);
      this._recordAverageDensity();
      this._logEvent('scenario', 'Normal flow scenario restored.', 'info');
      this.emit('update:heatmap', this.state.zones);
      this.emit('update:waitTimes', this.state.waitTimes);
      this.emit('update:predictions', this.state.historicalDensity);
    }

    this.emit('mode:changed', this.mode);
  }

  _recordZoneDensity(zone) {
    if (!this.state.zoneHistories[zone.id]) {
      this.state.zoneHistories[zone.id] = [];
    }
    const history = this.state.zoneHistories[zone.id];
    history.push(Number(zone.density.toFixed(3)));
    if (history.length > MAX_HISTORY_LENGTH) history.shift();
  }

  _recordAverageDensity() {
    const avg =
      this.state.zones.reduce((sum, z) => sum + z.density, 0) /
      (this.state.zones.length || 1);
    this.state.historicalDensity.push(Number(avg.toFixed(3)));
    if (this.state.historicalDensity.length > MAX_HISTORY_LENGTH) {
      this.state.historicalDensity.shift();
    }
  }

  _clearTimers() {
    for (const id of this._intervals) {
      clearInterval(id);
    }
    this._intervals = [];
  }

  /**
   * Executes one deterministic (when seeded=true) simulation tick.
   */
  tick() {
    const now = Date.now();
    this.state.tickCount += 1;

    this.state.zones.forEach((zone) => {
      if (this.blockedZones.has(zone.id) && this.mode === 'gate_closure') {
        this._recordZoneDensity(zone);
        return;
      }
      const delta = (this._rand() - 0.5) * 0.14;
      zone.density = Number(Math.max(0.1, Math.min(1.0, zone.density + delta)).toFixed(3));
      this._recordZoneDensity(zone);
    });

    const avg = this.state.zones.reduce((s, z) => s + z.density, 0) / this.state.zones.length;
    const targetAttendance = Math.round(this.effectiveCapacity * (0.45 + avg * 0.52));
    const step = Math.round((targetAttendance - this.state.attendance) * 0.15);
    this.state.attendance = Math.max(0, Math.min(this.effectiveCapacity, this.state.attendance + step));

    this._recordAverageDensity();
    this.emit('update:heatmap', this.state.zones);
    this.emit('update:predictions', this.state.historicalDensity);

    // Emit hysteresis-protected escalated alerts (WATCH -> HIGH -> CRITICAL)
    this.state.zones.forEach((zone) => {
      this._evaluateZoneAlert(zone, now, false);
    });
  }

  on(event, callback) {
    if (typeof callback !== 'function') return;
    if (!this.listeners[event]) this.listeners[event] = [];
    this.listeners[event].push(callback);
  }

  off(event, callback) {
    if (!this.listeners[event]) return;
    this.listeners[event] = this.listeners[event].filter((cb) => cb !== callback);
  }

  emit(event, data) {
    const handlers = this.listeners[event];
    if (!handlers) return;
    for (const cb of [...handlers]) {
      try {
        cb(data);
      } catch (err) {
        console.error(`[Simulator] Listener error on "${event}":`, err);
      }
    }
  }

  /**
   * Starts (or resumes) the simulation intervals. Idempotent when already running.
   */
  startSimulation() {
    if (this.status === 'running') return;
    const wasPaused = this.status === 'paused';
    this._clearTimers();
    this.status = 'running';

    this._intervals.push(setInterval(() => this.tick(), 3000));
    this._intervals.push(
      setInterval(() => {
        this.state.waitTimes.forEach((item) => {
          const delta = Math.floor((this._rand() - 0.5) * 3);
          item.time = Math.max(1, Math.min(45, item.time + delta));
        });
        this.emit('update:waitTimes', this.state.waitTimes);
      }, 5000)
    );

    this._logEvent(
      'simulation',
      wasPaused
        ? `Simulation resumed (seed ${this.seed}).`
        : `Simulation started (simulated data, seed ${this.seed}).`,
      'info'
    );
    this.emit('simulation:status', this.status);
  }

  pauseSimulation() {
    if (this.status !== 'running') return;
    this._clearTimers();
    this.status = 'paused';
    this._logEvent('simulation', 'Simulation paused — all timers stopped.', 'info');
    this.emit('simulation:status', this.status);
  }

  stopSimulation() {
    this._clearTimers();
    this.status = 'idle';
    this.emit('simulation:status', this.status);
  }

  reset() {
    this._clearTimers();
    this.status = 'idle';
    this.mode = 'normal';
    this.blockedZones.clear();
    this._alertState.clear();
    this._prng = createSeededPrng(this.seed);
    this.state = this._buildInitialState();
    this._logEvent('simulation', `Simulation reset to ${this.currentVenue.name} baseline (seed ${this.seed}).`, 'info');
    this.emit('simulation:status', this.status);
    this.emit('update:heatmap', this.state.zones);
    this.emit('update:waitTimes', this.state.waitTimes);
    this.emit('update:predictions', this.state.historicalDensity);
    this.emit('mode:changed', this.mode);
  }
}

// IMPORTANT: Never auto-start random simulation on page load!
export const simulator = new DataSimulator({ autoStart: false });
export default simulator;
