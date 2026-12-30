import { describe, it, expect, vi, afterEach } from 'vitest';
import { DataSimulator, DATA_SOURCES, VENUES, simulator as defaultSim } from '../src/simulation/simulator.js';

describe('DataSimulator Lifecycle, Manual Controls & Data Source Labels', () => {
  let sim;

  afterEach(() => {
    if (sim) sim.stopSimulation();
    vi.restoreAllMocks();
  });

  it('default singleton NEVER auto-starts on page load', () => {
    expect(defaultSim.status).toBe('idle');
    expect(defaultSim.isRunning).toBe(false);
    expect(defaultSim._intervals).toHaveLength(0);
    expect(defaultSim.dataSource).toBe('demo_simulator');
    expect(defaultSim.state.isSimulated).toBe(true);
  });

  it('exposes honest DATA_SOURCES labels', () => {
    expect(DATA_SOURCES.demo_simulator.label).toBe('Demo Simulator');
    expect(DATA_SOURCES.demo_simulator.badge).toBe('SIMULATED DATA');
    expect(DATA_SOURCES.demo_simulator.available).toBe(true);

    expect(DATA_SOURCES.live_firebase.label).toBe('Live Firebase Data');
    expect(DATA_SOURCES.live_firebase.available).toBe(false);

    expect(DATA_SOURCES.real_sensors.label).toBe('Real Sensor Data');
    expect(DATA_SOURCES.real_sensors.available).toBe(false);
  });

  it('supports start -> pause -> resume -> reset clearing all timers', () => {
    sim = new DataSimulator({ autoStart: false });
    const statuses = [];
    sim.on('simulation:status', (s) => statuses.push(s));

    expect(sim.status).toBe('idle');
    expect(sim._intervals).toHaveLength(0);

    sim.startSimulation();
    expect(sim.status).toBe('running');
    expect(sim.isRunning).toBe(true);
    expect(sim._intervals).toHaveLength(2);

    sim.startSimulation(); // idempotent while running
    expect(sim._intervals).toHaveLength(2);

    sim.pauseSimulation();
    expect(sim.status).toBe('paused');
    expect(sim.isRunning).toBe(false);
    expect(sim._intervals).toHaveLength(0);

    sim.startSimulation(); // resume
    expect(sim.status).toBe('running');
    expect(sim._intervals).toHaveLength(2);

    sim.state.zones[0].density = 0.99;
    sim.state.tickCount = 5;
    sim.reset();

    expect(sim.status).toBe('idle');
    expect(sim.isRunning).toBe(false);
    expect(sim._intervals).toHaveLength(0);
    expect(sim.state.tickCount).toBe(0);
    expect(sim.state.attendance).toBe(54200);
    expect(sim.state.zones[0].density).toBeLessThan(0.5);
    expect(statuses).toEqual(['running', 'paused', 'running', 'idle']);
  });

  it('does not generate alerts while idle or paused', () => {
    vi.useFakeTimers();
    sim = new DataSimulator({ autoStart: false });
    const alertSpy = vi.fn();
    sim.on('alert', alertSpy);

    vi.advanceTimersByTime(30000);
    expect(alertSpy).not.toHaveBeenCalled();

    sim.startSimulation();
    sim.pauseSimulation();
    vi.advanceTimersByTime(30000);
    expect(alertSpy).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('isolates errors thrown by event listeners', () => {
    sim = new DataSimulator({ autoStart: false });
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const goodListener = vi.fn();

    sim.on('alert', () => {
      throw new Error('listener boom');
    });
    sim.on('alert', goodListener);

    expect(() => sim.emit('alert', 'test')).not.toThrow();
    expect(goodListener).toHaveBeenCalledWith('test');
    expect(consoleSpy).toHaveBeenCalled();
  });

  it('supports unsubscribing with off()', () => {
    sim = new DataSimulator({ autoStart: false });
    const cb = vi.fn();
    sim.on('mode:changed', cb);
    sim.off('mode:changed', cb);
    sim.emit('mode:changed', 'peak');
    expect(cb).not.toHaveBeenCalled();
  });

  it('switches venues cleanly, stops active timers, and restores baseline', () => {
    sim = new DataSimulator({ autoStart: false });
    sim.startSimulation();
    const north = VENUES.find((v) => v.id === 'north_arena');
    expect(sim.setVenue('north_arena')).toBe(true);
    expect(sim.status).toBe('idle');
    expect(sim._intervals).toHaveLength(0);
    expect(sim.state.capacity).toBe(north.capacity);
    expect(sim.state.attendance).toBe(north.baselineAttendance);
  });

  it('tracks bounded per-zone history and handles explicit scenario changes', () => {
    sim = new DataSimulator({ autoStart: false });
    sim.simulateScenario('peak');
    expect(sim.mode).toBe('peak');
    expect(sim.blockedZones.size).toBe(0);

    sim.simulateScenario('emergency');
    expect(sim.mode).toBe('emergency');
    expect(sim.blockedZones.has('food_court')).toBe(true);
    expect(sim.blockedZones.has('restroom_north')).toBe(true);

    for (let i = 0; i < 15; i++) {
      sim._recordZoneDensity(sim.state.zones[0]);
    }
    expect(sim.state.zoneHistories[sim.state.zones[0].id].length).toBeLessThanOrEqual(10);

    sim.simulateScenario('normal');
    expect(sim.mode).toBe('normal');
    expect(sim.blockedZones.size).toBe(0);
    expect(sim.eventLog.length).toBeGreaterThan(0);
  });

  it('allows setting data source view cleanly without inventing sensor feeds', () => {
    sim = new DataSimulator({ autoStart: false });
    expect(sim.setDataSource('real_sensors')).toBe(true);
    expect(sim.dataSource).toBe('real_sensors');
    expect(DATA_SOURCES[sim.dataSource].available).toBe(false);
    expect(sim.setDataSource('nonexistent')).toBe(false);
  });
});
