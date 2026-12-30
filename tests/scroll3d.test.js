import { describe, it, expect, beforeEach } from 'vitest';
import { sampleCameraKeyframe, getDensityColor, getDensityLabel } from '../src/stadium/constants.ts';
import { resolveSceneIndex, useScrollStore } from '../src/store/useScrollStore.ts';
import { useCrowdStore } from '../src/store/useCrowdStore.ts';

describe('Scroll Camera Keyframes & Scene Resolution', () => {
  it('maps storyboard scroll percentages to the exact 7 scenes', () => {
    expect(resolveSceneIndex(0.0)).toBe(0);
    expect(resolveSceneIndex(0.08)).toBe(0);
    expect(resolveSceneIndex(0.15)).toBe(1);
    expect(resolveSceneIndex(0.30)).toBe(2);
    expect(resolveSceneIndex(0.45)).toBe(3);
    expect(resolveSceneIndex(0.60)).toBe(4);
    expect(resolveSceneIndex(0.75)).toBe(5);
    expect(resolveSceneIndex(0.92)).toBe(6);
    expect(resolveSceneIndex(1.0)).toBe(6);
  });

  it('interpolates finite camera poses and lifts the roof cleanly in concourse scene', () => {
    const hero = sampleCameraKeyframe(0.0);
    const concourse = sampleCameraKeyframe(0.53);
    expect(hero.roofLift).toBe(0);
    expect(sampleCameraKeyframe(0.48).roofLift).toBeGreaterThan(0.95);
    expect(concourse.roofLift).toBeCloseTo(1, 2);
    for (const p of [0, 0.12, 0.25, 0.4, 0.55, 0.68, 0.85, 1]) {
      const kf = sampleCameraKeyframe(p);
      expect(kf.position.every(Number.isFinite)).toBe(true);
      expect(kf.target.every(Number.isFinite)).toBe(true);
      expect(Number.isFinite(kf.fov)).toBe(true);
    }
  });

  it('maps crowd density colors and labels accurately', () => {
    expect(getDensityColor(0.3)).toBe('#18c98f');
    expect(getDensityLabel(0.3)).toBe('CLEAR');
    expect(getDensityColor(0.6)).toBe('#f5a623');
    expect(getDensityLabel(0.6)).toBe('MODERATE');
    expect(getDensityColor(0.85)).toBe('#f2545b');
    expect(getDensityLabel(0.85)).toBe('CRITICAL');
    expect(getDensityColor(0.9, true)).toBe('#64748b');
    expect(getDensityLabel(0.9, true)).toBe('BLOCKED');
  });
});

describe('Decoupled Scroll Store vs Crowd Operations Store', () => {
  beforeEach(() => {
    useCrowdStore.getState().resetSimulation();
    useScrollStore.getState().setScrollProgress(0);
    useScrollStore.getState().resetLayers();
  });

  it('keeps scrolling and layer toggles completely decoupled from crowd/emergency state', () => {
    const beforeMode = useCrowdStore.getState().mode;
    const beforeStatus = useCrowdStore.getState().status;
    const beforeZones = JSON.stringify(useCrowdStore.getState().zones);

    useScrollStore.getState().setScrollProgress(0.76);
    useScrollStore.getState().toggleLayer('exterior');
    useScrollStore.getState().setExplodeOverride(0.8);
    useScrollStore.getState().toggleTheme();

    expect(useCrowdStore.getState().mode).toBe(beforeMode);
    expect(useCrowdStore.getState().status).toBe(beforeStatus);
    expect(JSON.stringify(useCrowdStore.getState().zones)).toBe(beforeZones);
  });

  it('computes Dijkstra routes via the preserved Routing engine', () => {
    const route = useCrowdStore.getState().plotRoute('section_101', 'gate_a');
    expect(route).not.toBeNull();
    expect(route.pathIds[0]).toBe('section_101');
    expect(route.pathIds[route.pathIds.length - 1]).toBe('gate_a');
    expect(route.entersBlocked).toBe(false);
  });
});
