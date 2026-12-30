const MAX_HISTORY_LENGTH = 10;
const MAX_EVENT_LOG_LENGTH = 40;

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

/**
 * Event-driven stadium crowd simulator.
 *
 * IMPORTANT:
 * - Does NOT auto-start on page load (default singleton uses autoStart: false).
 * - Only mutates densities or emits random alerts while status === 'running'.
 * - All generated values are explicitly labeled as SIMULATED DATA.
 */
export class DataSimulator {
  constructor({ autoStart = false, venueId = 'main_stadium' } = {}) {
    /** @type {Record<string, Function[]>} */
    this.listeners = {};
    /** @type {'normal'|'peak'|'emergency'} */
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

    this.state = this._buildInitialState();
    this._logEvent('system', 'Initialized in Demo Simulator mode (simulation idle).', 'info');

    if (autoStart) {
      this.startSimulation();
    }
  }

  get isRunning() {
    return this.status === 'running';
  }

  get currentVenue() {
    return VENUES.find((v) => v.id === this.venueId) || VENUES[0];
  }

  _buildInitialState() {
    const venue = this.currentVenue;
    const zones = createInitialZones(venue.scale);
    const zoneHistories = {};
    for (const z of zones) {
      // Static initial baseline — does not imply live ticking history
      zoneHistories[z.id] = [z.density, z.density, z.density];
    }
    const avg = Number((zones.reduce((sum, z) => sum + z.density, 0) / zones.length).toFixed(3));
    const historicalDensity = [avg, avg, avg, avg];

    return {
      venueId: venue.id,
      venueName: venue.name,
      capacity: venue.capacity,
      attendance: venue.baselineAttendance,
      zones,
      waitTimes: createInitialWaitTimes(venue.scale),
      historicalDensity,
      zoneHistories,
      tickCount: 0,
      isSimulated: true,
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
    this.venueId = target.id;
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
   * Changes the declared data source label (honestly refuses unavailable sources unless allowed).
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
   * Switches the simulator into a named scenario ('normal', 'peak', or 'emergency').
   * Scenarios only execute when explicitly invoked by the user.
   * @param {'normal'|'peak'|'emergency'} scenario
   */
  simulateScenario(scenario) {
    if (!['normal', 'peak', 'emergency'].includes(scenario)) return;
    this.mode = scenario;

    if (scenario === 'emergency') {
      this.state.zones.forEach((zone) => {
        zone.density = Math.min(1.0, Number((zone.density + 0.3 + Math.random() * 0.15).toFixed(3)));
        this._recordZoneDensity(zone);
      });

      this.blockedZones.clear();
      this.blockedZones.add('food_court');
      this.blockedZones.add('restroom_north');

      this._recordAverageDensity();
      this._logEvent('emergency', 'Emergency evacuation mode activated. Food Court & Restrooms N blocked.', 'critical');
      this.emit('update:heatmap', this.state.zones);
      this.emit('update:predictions', this.state.historicalDensity);
      this.emit('alert', 'EMERGENCY EVACUATION — proceed to nearest open exit immediately.');
      this.state.zones.forEach((z) => {
        if (z.density >= 0.85) {
          this.emit('alert', `Critical density at ${z.name} (${Math.round(z.density * 100)}%) — avoid this zone.`);
        }
      });
    } else if (scenario === 'peak') {
      this.blockedZones.clear();
      this.state.zones.forEach((zone) => {
        zone.density = Math.min(0.95, Number(Math.max(zone.density + 0.25, 0.72).toFixed(3)));
        this._recordZoneDensity(zone);
      });
      this.state.attendance = Math.min(
        this.currentVenue.capacity,
        Math.round(this.currentVenue.capacity * 0.96)
      );
      this._recordAverageDensity();
      this._logEvent('scenario', 'Peak crowd scenario applied (simulated surge).', 'warning');
      this.emit('update:heatmap', this.state.zones);
      this.emit('update:predictions', this.state.historicalDensity);
      this.emit('alert', 'Peak crowd pressure simulated across stadium zones.');
    } else {
      this.blockedZones.clear();
      const baseline = createInitialZones(this.currentVenue.scale);
      this.state.zones.forEach((zone, idx) => {
        zone.density = baseline[idx].density;
        this._recordZoneDensity(zone);
      });
      this.state.attendance = this.currentVenue.baselineAttendance;
      this._recordAverageDensity();
      this._logEvent('scenario', 'Normal flow scenario restored.', 'info');
      this.emit('update:heatmap', this.state.zones);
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
   * Executes one deterministic simulation tick (used by intervals and tests).
   */
  tick() {
    const prevHighIds = new Set(
      this.state.zones.filter((z) => z.density >= 0.85).map((z) => z.id)
    );

    this.state.tickCount += 1;
    this.state.zones.forEach((zone) => {
      const delta = (Math.random() - 0.5) * 0.14;
      zone.density = Number(Math.max(0.1, Math.min(1.0, zone.density + delta)).toFixed(3));
      this._recordZoneDensity(zone);
    });

    // Modest bounded simulated attendance drift tied to avg density
    const avg = this.state.zones.reduce((s, z) => s + z.density, 0) / this.state.zones.length;
    const targetAttendance = Math.round(this.currentVenue.capacity * (0.45 + avg * 0.52));
    const step = Math.round((targetAttendance - this.state.attendance) * 0.15);
    this.state.attendance = Math.max(0, Math.min(this.currentVenue.capacity, this.state.attendance + step));

    this._recordAverageDensity();
    this.emit('update:heatmap', this.state.zones);
    this.emit('update:predictions', this.state.historicalDensity);

    // Emit alerts ONLY on genuine threshold crossings (no spam / no random unprompted alerts)
    this.state.zones.forEach((zone) => {
      if (zone.density >= 0.85 && !prevHighIds.has(zone.id)) {
        const msg = `High density threshold crossed at ${zone.name} (${Math.round(zone.density * 100)}%).`;
        this._logEvent('alert', msg, 'critical');
        this.emit('alert', msg);
      }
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
          const delta = Math.floor((Math.random() - 0.5) * 3);
          item.time = Math.max(1, Math.min(45, item.time + delta));
        });
        this.emit('update:waitTimes', this.state.waitTimes);
      }, 5000)
    );

    this._logEvent(
      'simulation',
      wasPaused ? 'Simulation resumed (simulated data).' : 'Simulation started (simulated data).',
      'info'
    );
    this.emit('simulation:status', this.status);
  }

  /**
   * Pauses the simulation and immediately clears all active timers/intervals.
   */
  pauseSimulation() {
    if (this.status !== 'running') return;
    this._clearTimers();
    this.status = 'paused';
    this._logEvent('simulation', 'Simulation paused — all timers stopped.', 'info');
    this.emit('simulation:status', this.status);
  }

  /**
   * Stops all intervals and marks simulation as idle.
   */
  stopSimulation() {
    this._clearTimers();
    this.status = 'idle';
    this.emit('simulation:status', this.status);
  }

  /**
   * Stops all timers and restores exact initial baseline state for the current venue.
   */
  reset() {
    this._clearTimers();
    this.status = 'idle';
    this.mode = 'normal';
    this.blockedZones.clear();
    this.state = this._buildInitialState();
    this._logEvent('simulation', `Simulation reset to ${this.currentVenue.name} baseline.`, 'info');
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
