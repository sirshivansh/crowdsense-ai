import * as THREE from 'three';

/**
 * Single source of truth for stadium 3D geometry dimensions.
 */
export const STADIUM_DIM = Object.freeze({
  pitchLength: 52,
  pitchWidth: 34,
  bowlInnerRx: 31,
  bowlInnerRz: 22.5,
  bowlOuterRx: 52,
  bowlOuterRz: 41,
  facadeRx: 54,
  facadeRz: 43,
  roofInnerRx: 29,
  roofInnerRz: 21,
  roofOuterRx: 56.5,
  roofOuterRz: 45,
  roofHeight: 20.5,
  concourseY: 0.4,
  facadeHeight: 19.5,
  facadeRibCount: 48,
});

/**
 * Maps existing simulator/Routing SVG coordinates (1000 x 600) into 3D stadium space.
 */
export const NODE_POS_3D: Record<string, [number, number, number]> = Object.freeze({
  gate_a: [-56.5, 0.9, 0],
  gate_b: [56.5, 0.9, 0],
  section_101: [0, 8.2, -31.5],
  section_205: [0, 8.2, 31.5],
  food_court: [34, 1.8, 25.5],
  restroom_north: [-34, 1.8, -25.5],
  nw_corner: [-34, 1.6, -21],
  sw_corner: [-34, 1.6, 21],
  ne_corner: [34, 1.6, -21],
  se_corner: [34, 1.6, 21],
});

/**
 * RetroFusion semantic density palette (emerald / aerospace amber / signal coral).
 */
export function getDensityColor(density: number, blocked = false): string {
  if (blocked) return '#64748b';
  if (density >= 0.75) return '#f2545b';
  if (density >= 0.45) return '#f5a623';
  return '#18c98f';
}

export function getDensityLabel(density: number, blocked = false): string {
  if (blocked) return 'BLOCKED';
  if (density >= 0.85) return 'CRITICAL';
  if (density >= 0.75) return 'HIGH';
  if (density >= 0.45) return 'MODERATE';
  return 'CLEAR';
}

export interface CameraKeyframe {
  t: number;
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  roofLift: number;
  roofOpacity: number;
  facadeOpacity: number;
  concourseReveal: number;
  heatmapIntensity: number;
  gateHighlight: number;
}

/**
 * Carefully choreographed 7-scene camera path framing the stadium on the RIGHT side
 * of the viewport during left-docked narrative chapters so typography & 3D ribs
 * never collide. No camera pose passes close to exterior signage.
 */
export const CAMERA_KEYFRAMES: readonly CameraKeyframe[] = Object.freeze([
  // Scene 01: Hero Reveal — stadium framed cleanly on the right, clear of left hero copy
  {
    t: 0.0,
    position: [74, 56, 128],
    target: [-32, 6, 0],
    fov: 38,
    roofLift: 0,
    roofOpacity: 1,
    facadeOpacity: 0.92,
    concourseReveal: 0.12,
    heatmapIntensity: 0.25,
    gateHighlight: 0.25,
  },
  {
    t: 0.13,
    position: [60, 46, 108],
    target: [-22, 6, 0],
    fov: 38,
    roofLift: 0.08,
    roofOpacity: 0.92,
    facadeOpacity: 0.88,
    concourseReveal: 0.2,
    heatmapIntensity: 0.3,
    gateHighlight: 0.25,
  },
  // Scene 02: Exterior -> Bowl cutaway sweep (high angled arc, zero sign clipping!)
  {
    t: 0.24,
    position: [-26, 52, 76],
    target: [-8, 4, -2],
    fov: 39,
    roofLift: 0.55,
    roofOpacity: 0.36,
    facadeOpacity: 0.68,
    concourseReveal: 0.45,
    heatmapIntensity: 0.5,
    gateHighlight: 0.2,
  },
  // Scene 03: Crowd Intelligence — crisp angled overview inside the open bowl showing pitch & tier sectors
  {
    t: 0.38,
    position: [26, 38, 44],
    target: [-10, 2, -6],
    fov: 40,
    roofLift: 0.95,
    roofOpacity: 0.1,
    facadeOpacity: 0.45,
    concourseReveal: 0.55,
    heatmapIntensity: 0.95,
    gateHighlight: 0.2,
  },
  // Scene 04: Concourse & Facilities — clear elevated cutaway framing Food Court & Merch bays
  {
    t: 0.53,
    position: [66, 34, 58],
    target: [14, 2, 10],
    fov: 40,
    roofLift: 1.0,
    roofOpacity: 0.08,
    facadeOpacity: 0.24,
    concourseReveal: 1.0,
    heatmapIntensity: 0.72,
    gateHighlight: 0.4,
  },
  // Scene 05: Entry Gates & Crowd Flow — crisp west-plaza angled view of Gate A turnstiles & floor chevrons
  {
    t: 0.67,
    position: [-96, 26, 44],
    target: [-46, 3, -2],
    fov: 38,
    roofLift: 0.35,
    roofOpacity: 0.55,
    facadeOpacity: 0.8,
    concourseReveal: 0.65,
    heatmapIntensity: 0.55,
    gateHighlight: 1.0,
  },
  // Scene 06: AI Prediction & Emergency — dramatic high tactical aerial showing full pitch, rings & Dijkstra route
  {
    t: 0.81,
    position: [8, 92, 66],
    target: [-6, 1, 0],
    fov: 37,
    roofLift: 1.0,
    roofOpacity: 0.06,
    facadeOpacity: 0.52,
    concourseReveal: 0.75,
    heatmapIntensity: 1.0,
    gateHighlight: 0.95,
  },
  // Scene 07: Operations Command Center backdrop
  {
    t: 1.0,
    position: [58, 52, 88],
    target: [0, 4, 0],
    fov: 37,
    roofLift: 0.18,
    roofOpacity: 0.78,
    facadeOpacity: 0.9,
    concourseReveal: 0.35,
    heatmapIntensity: 0.72,
    gateHighlight: 0.45,
  },
]);

function smoothstep01(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
}

/**
 * Samples interpolated camera & architectural reveal state for any scroll progress in [0, 1].
 */
export function sampleCameraKeyframe(progress: number): CameraKeyframe {
  const p = Math.max(0, Math.min(1, progress));
  const list = CAMERA_KEYFRAMES;
  if (p <= list[0].t) return list[0];
  if (p >= list[list.length - 1].t) return list[list.length - 1];

  let a = list[0];
  let b = list[list.length - 1];
  for (let i = 0; i < list.length - 1; i++) {
    if (p >= list[i].t && p <= list[i + 1].t) {
      a = list[i];
      b = list[i + 1];
      break;
    }
  }

  const localT = smoothstep01((p - a.t) / Math.max(0.0001, b.t - a.t));
  const lerp = THREE.MathUtils.lerp;

  return {
    t: p,
    position: [
      lerp(a.position[0], b.position[0], localT),
      lerp(a.position[1], b.position[1], localT),
      lerp(a.position[2], b.position[2], localT),
    ],
    target: [
      lerp(a.target[0], b.target[0], localT),
      lerp(a.target[1], b.target[1], localT),
      lerp(a.target[2], b.target[2], localT),
    ],
    fov: lerp(a.fov, b.fov, localT),
    roofLift: lerp(a.roofLift, b.roofLift, localT),
    roofOpacity: lerp(a.roofOpacity, b.roofOpacity, localT),
    facadeOpacity: lerp(a.facadeOpacity, b.facadeOpacity, localT),
    concourseReveal: lerp(a.concourseReveal, b.concourseReveal, localT),
    heatmapIntensity: lerp(a.heatmapIntensity, b.heatmapIntensity, localT),
    gateHighlight: lerp(a.gateHighlight, b.gateHighlight, localT),
  };
}
