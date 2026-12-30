import { describe, it, expect, beforeEach } from 'vitest';
import { computeLayerWeight, useScrollRig } from '../src/stores/scrollRigStore';
import { svgToWorld, useCrowdStore } from '../src/stores/crowdStore';
import { simulator } from '../src/simulation/simulator.js';

describe('Decoupled scrollRigStore', () => {
  beforeEach(() => {
    useScrollRig.getState().resetRig();
  });

  it('starts at L0 Exterior Bowl with weight 1.0', () => {
    const state = useScrollRig.getState();
    expect(state.progress).toBe(0);
    expect(state.activeLayer).toBe('exterior');
    expect(state.layerWeights.exterior).toBe(1);
    expect(state.layerWeights.overlay).toBe(0);
  });

  it('guards against maxScroll <= 0 without returning NaN', () => {
    useScrollRig.getState().setScroll(200, 0);
    const s = useScrollRig.getState();
    expect(Number.isFinite(s.progress)).toBe(true);
    expect(s.progress).toBe(0);
    useScrollRig.getState().setScroll(100, -50);
    expect(useScrollRig.getState().progress).toBe(0);
  });

  it('progresses cleanly across all 4 architectural layers', () => {
    useScrollRig.getState().jumpToLayer('exterior');
    expect(useScrollRig.getState().activeLayer).toBe('exterior');

    useScrollRig.getState().jumpToLayer('concourse');
    expect(useScrollRig.getState().activeLayer).toBe('concourse');

    useScrollRig.getState().jumpToLayer('gates');
    expect(useScrollRig.getState().activeLayer).toBe('gates');

    useScrollRig.getState().jumpToLayer('overlay');
    expect(useScrollRig.getState().activeLayer).toBe('overlay');
    expect(useScrollRig.getState().layerWeights.overlay).toBe(1);
  });

  it('keeps layer weights bounded in [0, 1]', () => {
    for (const p of [-0.5, 0, 0.2, 0.4, 0.65, 0.85, 1, 1.5]) {
      for (const layer of ['exterior', 'concourse', 'gates', 'overlay'] as const) {
        const w = computeLayerWeight(p, layer);
        expect(w).toBeGreaterThanOrEqual(0);
        expect(w).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('crowdStore mapping & scroll independence', () => {
  beforeEach(() => {
    simulator.reset();
    useCrowdStore.getState().syncFromSimulator();
    useCrowdStore.getState().clearRoutes();
    useCrowdStore.getState().selectZone(null);
    useScrollRig.getState().resetRig();
  });

  it('maps real simulator zones to 3D world space consistently', () => {
    const [cx, cy, cz] = svgToWorld(500, 300, 1);
    expect(cx).toBe(0);
    expect(cy).toBe(1);
    expect(cz).toBe(0);

    const store = useCrowdStore.getState();
    expect(store.zones).toHaveLength(simulator.state.zones.length);
    expect(store.heatmap.length).toBeGreaterThanOrEqual(store.zones.length);
  });

  it('converts Dijkstra node pathIds into 3D PathfindingRoute waypoints', () => {
    useCrowdStore.getState().setActiveRoute(['gate_a', 'nw_corner', 'section_101'], false);
    const routes = useCrowdStore.getState().routes;
    expect(routes).toHaveLength(1);
    expect(routes[0].waypoints).toHaveLength(3);
    expect(routes[0].waypoints[0].nodeId).toBe('gate_a');
    expect(routes[0].waypoints[2].nodeId).toBe('section_101');
  });

  it('preserves alerts, acknowledgement, routes, and selectedZone across scroll transitions', () => {
    const store = useCrowdStore.getState();
    store.pushAlert('Critical density at Food Court (90%).');
    store.setActiveRoute(['gate_a', 'sw_corner', 'section_205'], false);
    store.selectZone('food_court');

    const alertId = useCrowdStore.getState().alerts[0].id;

    // Scroll across all layers — crowd state must NOT reset
    useScrollRig.getState().jumpToLayer('concourse');
    useScrollRig.getState().jumpToLayer('gates');
    useScrollRig.getState().jumpToLayer('overlay');
    useScrollRig.getState().jumpToLayer('exterior');

    const after = useCrowdStore.getState();
    expect(after.alerts).toHaveLength(1);
    expect(after.routes).toHaveLength(1);
    expect(after.selectedZoneId).toBe('food_court');

    after.acknowledgeAlert(alertId);
    expect(useCrowdStore.getState().alerts[0].acknowledged).toBe(true);
  });
});
