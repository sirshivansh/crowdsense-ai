import { describe, it, expect, beforeEach } from 'vitest';
import {
  DEPARTURE_OFFSETS,
  buildSeatFromSector,
  computeGateLoadBalance,
  computeSeatEdgeWeight,
  computeSeatEgressMeta,
  evaluateDepartureWindows,
  getRouteZoneIds,
  planSeatRoutes,
  waypointIdToNodeId,
} from '../src/algorithms/seatPlanner.ts';
import { DataSimulator } from '../src/simulation/simulator.js';
import { CongestionPredictor } from '../src/ai/predictor.js';
import { createApp } from '../server.js';
import { useCrowdStore } from '../src/store/useCrowdStore.ts';

const BASE_ZONES = [
  { id: 'gate_a', name: 'Gate A', density: 0.32 },
  { id: 'gate_b', name: 'Gate B', density: 0.24 },
  { id: 'section_101', name: 'Section 101', density: 0.58 },
  { id: 'section_205', name: 'Section 205', density: 0.44 },
  { id: 'food_court', name: 'Food Court', density: 0.62 },
  { id: 'restroom_north', name: 'Restrooms N', density: 0.48 },
];

const BASE_WAITS = [
  { id: 'food', name: 'Burger Stand 1', time: 12 },
  { id: 'rest', name: 'Restroom North', time: 5 },
  { id: 'merch', name: 'Merch Tent A', time: 18 },
];

describe('Seat-to-Destination Route Planner', () => {
  it('enforces strictly non-negative edge weights across profiles', () => {
    const densityByZone = new Map(BASE_ZONES.map((z) => [z.id, z.density]));
    const wFast = computeSeatEdgeWeight('NODE_SEC_101', 'NODE_CONCOURSE_N', {
      profile: 'fastest',
      stepFreeOnly: false,
      emergencyMode: false,
      blockedNodes: new Set(),
      densityByZone,
    });
    const wStepPenalty = computeSeatEdgeWeight('NODE_CONCOURSE_N', 'NODE_GATE_A', {
      profile: 'accessible',
      stepFreeOnly: true,
      emergencyMode: false,
      blockedNodes: new Set(),
      densityByZone,
    });
    expect(wFast).toBeGreaterThanOrEqual(0);
    expect(wStepPenalty).toBeGreaterThanOrEqual(500000);
  });

  it('computes fastest, least_crowded, and step-free accessible routes', () => {
    const routes = planSeatRoutes({
      originNodeId: 'NODE_SEC_101',
      destinationId: 'gate_a',
      zones: BASE_ZONES,
      waitTimes: BASE_WAITS,
    });
    expect(routes.fastest).not.toBeNull();
    expect(routes.least_crowded).not.toBeNull();
    expect(routes.accessible).not.toBeNull();
    expect(routes.accessible.stepFree).toBe(true);
    expect(routes.fastest.pathIds[0]).toBe('NODE_SEC_101');
    expect(routes.fastest.pathIds.at(-1)).toBe('NODE_GATE_A');
  });

  it('supports 1-stop waypoint routing and includes facility queue seconds', () => {
    const direct = planSeatRoutes({
      originNodeId: 'NODE_SEC_205',
      destinationId: 'gate_b',
      zones: BASE_ZONES,
      waitTimes: BASE_WAITS,
    });
    const withStop = planSeatRoutes({
      originNodeId: 'NODE_SEC_205',
      destinationId: 'gate_b',
      waypointId: 'food_court',
      zones: BASE_ZONES,
      waitTimes: BASE_WAITS,
    });
    const wpNode = waypointIdToNodeId('food_court');
    expect(withStop.fastest).not.toBeNull();
    expect(withStop.fastest.pathIds).toContain(wpNode);
    expect(withStop.fastest.queueSec).toBeGreaterThan(0);
    expect(withStop.fastest.totalSec).toBeGreaterThan(direct.fastest.totalSec);
  });

  it('overrides destination & stops during Emergency Mode and avoids blocked facilities', () => {
    const evacRoutes = planSeatRoutes({
      originNodeId: 'NODE_SEC_101',
      destinationId: 'food_court',
      waypointId: 'restroom_north',
      emergencyMode: true,
      blockedZones: ['food_court', 'restroom_north'],
      zones: BASE_ZONES,
      waitTimes: BASE_WAITS,
    });
    const r = evacRoutes.fastest;
    expect(r).not.toBeNull();
    expect(r.emergencyRerouted).toBe(true);
    expect(r.waypointId).toBeNull();
    expect(['gate_a', 'gate_b']).toContain(r.destinationId);
    expect(r.entersBlocked).toBe(false);
  });

  it('models row, aisle distance, tier elevation, group size, and wheelchair companion egress accurately', () => {
    const lowerSolo = computeSeatEgressMeta(
      { tier: 'Lower', row: 'B', seat: 1, groupSize: 1, wheelchairCompanion: false },
      false
    );
    const upperGroup = computeSeatEgressMeta(
      { tier: 'Upper', row: 'K', seat: 6, groupSize: 4, wheelchairCompanion: true },
      true
    );
    expect(upperGroup.totalSeatEgressSec).toBeGreaterThan(lowerSolo.totalSeatEgressSec);
    expect(upperGroup.effectiveWalkSpeedMps).toBeLessThan(lowerSolo.effectiveWalkSpeedMps);
    expect(upperGroup.groupBottleneckSec).toBeGreaterThan(0);

    const routeLower = planSeatRoutes({
      originNodeId: 'NODE_SEC_101',
      destinationId: 'gate_a',
      zones: BASE_ZONES,
      waitTimes: BASE_WAITS,
      seat: { tier: 'Lower', row: 'B', seat: 1, groupSize: 1, wheelchairCompanion: false },
    }).fastest;
    const routeUpper = planSeatRoutes({
      originNodeId: 'NODE_SEC_101',
      destinationId: 'gate_a',
      zones: BASE_ZONES,
      waitTimes: BASE_WAITS,
      seat: { tier: 'Upper', row: 'K', seat: 6, groupSize: 4, wheelchairCompanion: true },
    }).fastest;
    expect(routeUpper.totalSec).toBeGreaterThan(routeLower.totalSec);
    expect(routeUpper.stepFree).toBe(true);
  });

  it('computes capacity-aware multi-gate load balancing splits summing to 100%', () => {
    const balanced = computeGateLoadBalance(BASE_ZONES, { gate_a: 3000, gate_b: 3000 }, []);
    expect(balanced).toHaveLength(2);
    expect(balanced[0].sharePct + balanced[1].sharePct).toBe(100);
    // Gate B (24% load) gets a larger recommended share than Gate A (32% load)
    expect(balanced[1].sharePct).toBeGreaterThan(balanced[0].sharePct);

    const closedA = computeGateLoadBalance(BASE_ZONES, { gate_a: 3000, gate_b: 3000 }, ['gate_a']);
    expect(closedA[0].sharePct).toBe(0);
    expect(closedA[0].blocked).toBe(true);
    expect(closedA[1].sharePct).toBe(100);
  });
});

describe('Best Time to Leave (Time-Dependent Dijkstra) & Store Integration', () => {
  beforeEach(() => {
    useCrowdStore.getState().resetSimulation();
  });

  it('evaluates all 5 departure offsets with time-dependent arrivals and exactly one BEST window', () => {
    const histories = {
      gate_a: [0.32, 0.35, 0.39],
      gate_b: [0.24, 0.22, 0.20],
      section_101: [0.55, 0.58, 0.62],
      section_205: [0.44, 0.44, 0.44],
      food_court: [0.70, 0.65, 0.58],
      restroom_north: [0.55, 0.49, 0.42],
    };
    const windows = evaluateDepartureWindows({
      originNodeId: 'NODE_SEC_101',
      destinationId: 'gate_a',
      routeProfile: 'fastest',
      zones: BASE_ZONES,
      zoneHistories: histories,
      waitTimes: BASE_WAITS,
    });
    expect(windows.map((w) => w.offsetMin)).toEqual([...DEPARTURE_OFFSETS]);
    expect(windows.filter((w) => w.isBest)).toHaveLength(1);
    expect(windows.every((w) => w.timeDependent === true)).toBe(true);
    expect(windows[2].route?.segments[0]?.arrivalMin).toBeGreaterThanOrEqual(10);
  });

  it('forces NOW (0m) as BEST window during Emergency Evac', () => {
    const histories = Object.fromEntries(BASE_ZONES.map((z) => [z.id, [z.density, z.density, z.density]]));
    const windows = evaluateDepartureWindows({
      originNodeId: 'NODE_SEC_101',
      destinationId: 'gate_a',
      routeProfile: 'fastest',
      emergencyMode: true,
      blockedZones: ['food_court', 'restroom_north'],
      zones: BASE_ZONES,
      zoneHistories: histories,
      waitTimes: BASE_WAITS,
    });
    const best = windows.find((w) => w.isBest);
    expect(best?.offsetMin).toBe(0);
  });

  it('supports closed-loop crowd follow-through shifting density onto routed zones', () => {
    const sim = new DataSimulator({ autoStart: false, seed: 4242, seeded: true });
    const route = planSeatRoutes({
      originNodeId: 'NODE_SEC_101',
      destinationId: 'gate_a',
      zones: sim.state.zones,
      waitTimes: sim.state.waitTimes,
    }).fastest;
    const zoneIds = getRouteZoneIds(route);
    expect(zoneIds).toContain('gate_a');

    const beforeGateA = sim.state.zones.find((z) => z.id === 'gate_a').density;
    sim.applyFollowThrough(zoneIds, 0.08);
    const afterGateA = sim.state.zones.find((z) => z.id === 'gate_a').density;
    expect(afterGateA).toBeGreaterThan(beforeGateA);
  });

  it('produces identical tick sequences with deterministic seeded replay and escalates with hysteresis', () => {
    const simA = new DataSimulator({ autoStart: false, seed: 777, seeded: true });
    const simB = new DataSimulator({ autoStart: false, seed: 777, seeded: true });
    simA.tick();
    simA.tick();
    simB.tick();
    simB.tick();
    expect(simA.state.zones.map((z) => z.density)).toEqual(simB.state.zones.map((z) => z.density));

    // Stress scenario checks
    simA.simulateScenario('gate_closure');
    expect(simA.blockedZones.has('gate_a')).toBe(true);
    simA.simulateScenario('medical_hold');
    expect(simA.blockedZones.has('section_101')).toBe(true);
    simA.simulateScenario('halftime');
    expect(simA.mode).toBe('halftime');
    simA.simulateScenario('ingress');
    expect(simA.mode).toBe('ingress');

    // Hysteresis escalation WATCH -> CRITICAL
    const structured = [];
    const simAlert = new DataSimulator({ autoStart: false, seed: 100, seeded: true });
    simAlert.on('alert:structured', (ev) => structured.push(ev));
    const gateA = simAlert.state.zones.find((z) => z.id === 'gate_a');
    gateA.density = 0.68;
    simAlert._evaluateZoneAlert(gateA, 1000, false);
    // Drop slightly inside hysteresis band (62% > 65% - 6%) -> should NOT flap
    gateA.density = 0.62;
    simAlert._evaluateZoneAlert(gateA, 2000, false);
    // Escalate straight to CRITICAL -> bypasses cooldown for safety
    gateA.density = 0.89;
    simAlert._evaluateZoneAlert(gateA, 3000, false);
    expect(structured.map((e) => e.severity)).toEqual(['WATCH', 'CRITICAL']);
  });

  it('exposes forecast freshness, varianceBandPct, driftStatus, and engine label in CongestionPredictor', () => {
    const res = CongestionPredictor.getTrendAnalysis([0.2, 0.3, 0.45, 0.65, 0.82]);
    expect(res.source).toBe('local_wrc');
    expect(res.engine).toBe('local-wrc');
    expect(typeof res.generatedAt).toBe('string');
    expect(typeof res.varianceBandPct).toBe('number');
    expect(['stable', 'rising', 'volatile', 'drifting']).toContain(res.driftStatus);
  });

  it('updates seat planner state, copilot actions & citations, and exports safe CSV/JSON', () => {
    const beforeStatus = useCrowdStore.getState().status;
    const seat = buildSeatFromSector('main_stadium', 'section_205', 'Mid', 'D', 22, { groupSize: 3 });
    useCrowdStore.getState().selectSeat(seat);
    useCrowdStore.getState().setWaypointId('restroom_north');
    useCrowdStore.getState().sendChatMessage('When is the best time to leave my seat?');

    const st = useCrowdStore.getState();
    expect(st.status).toBe(beforeStatus);
    expect(st.selectedSeat?.sectionId).toBe('section_205');
    expect(st.plannedRoutes.fastest?.waypointId).toBe('restroom_north');

    const lastAi = st.chatMessages.at(-1);
    expect((lastAi?.text || '').toLowerCase()).toContain('forecast');
    expect(lastAi?.citations?.length).toBeGreaterThan(0);
    expect(lastAi?.actions?.length).toBeGreaterThan(0);

    // Executing a Copilot action updates state cleanly
    const stepFreeAction = lastAi?.actions?.find((a) => a.type === 'enable_step_free');
    if (stepFreeAction) {
      useCrowdStore.getState().executeCopilotAction(stepFreeAction);
      expect(useCrowdStore.getState().stepFreeOnly).toBe(true);
    }

    const csv = useCrowdStore.getState().exportAlertsCsv();
    expect(csv.split('\n')[0]).toContain('severity');
    const json = JSON.parse(useCrowdStore.getState().exportAlertsJson());
    expect(json).toHaveProperty('seed');
    expect(json).toHaveProperty('alerts');
  });

  it('validates /api/predict schema strictly and exposes telemetry on /healthz', async () => {
    const app = createApp({});
    const server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
      const addr = server.address();
      const base = `http://127.0.0.1:${addr.port}`;

      // String value inside historicalData must be rejected with 400
      const badRes = await fetch(`${base}/api/predict`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ historicalData: ['not-a-number', 0.4] }),
      });
      expect(badRes.status).toBe(400);

      // Valid payload with unconfigured Vertex returns honest 503 + engine label
      const unconfRes = await fetch(`${base}/api/predict`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ historicalData: [0.3, 0.4, 0.5] }),
      });
      expect(unconfRes.status).toBe(503);
      const unconfBody = await unconfRes.json();
      expect(unconfBody.engine).toBe('local-wrc');

      const healthRes = await fetch(`${base}/healthz`);
      expect(healthRes.status).toBe(200);
      const health = await healthRes.json();
      expect(health.checks.telemetry.predictRequests).toBe(2);
      expect(health.checks.telemetry.invalidRequests).toBe(1);
      expect(health.checks.telemetry.vertexFallbacks).toBe(1);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
