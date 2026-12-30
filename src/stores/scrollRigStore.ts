import { create } from 'zustand';

/**
 * Decoupled 3D scroll & camera rig store.
 *
 * STRICT DECOUPLING RULE:
 * This store NEVER imports crowdStore, simulator, Routing, or API clients.
 * It owns only scroll progress, active architectural layer, layer crossfade
 * weights, and camera keyframe targets.
 */

export type LayerKey = 'exterior' | 'concourse' | 'gates' | 'overlay';

export const LAYER_ORDER: readonly LayerKey[] = [
  'exterior',
  'concourse',
  'gates',
  'overlay',
];

export const LAYER_META: Record<LayerKey, { label: string; shortLabel: string; range: [number, number]; targetProgress: number }> = {
  exterior: { label: 'L0 Exterior Bowl', shortLabel: 'Bowl', range: [0.0, 0.34], targetProgress: 0.0 },
  concourse: { label: 'L1 Concourse', shortLabel: 'Concourse', range: [0.22, 0.62], targetProgress: 0.42 },
  gates: { label: 'L2 Entry Gates', shortLabel: 'Gates', range: [0.48, 0.84], targetProgress: 0.66 },
  overlay: { label: 'L3 Crowd Overlay', shortLabel: 'Overlay', range: [0.68, 1.0], targetProgress: 1.0 },
};

export const KEYFRAMES: Record<LayerKey, { pos: [number, number, number]; target: [number, number, number] }> = {
  exterior: { pos: [0, 32, 58], target: [0, 0, 0] },
  concourse: { pos: [14, 14, 28], target: [0, 1.5, 0] },
  gates: { pos: [-26, 7.5, 16], target: [-15, 1.5, 0] },
  overlay: { pos: [0, 44, 14], target: [0, 0, 0] },
};

function easeInOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped < 0.5
    ? 4 * clamped * clamped * clamped
    : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
}

/**
 * Computes a smooth trapezoidal crossfade weight in [0, 1] for a layer band.
 * - exterior starts at 1.0 at progress 0.0 and fades out toward 0.34.
 * - overlay fades in from 0.68 and stays at 1.0 through progress 1.0.
 */
export function computeLayerWeight(progress: number, layer: LayerKey): number {
  const p = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;
  const [start, end] = LAYER_META[layer].range;
  const fade = Math.min(0.14, (end - start) * 0.4);

  if (layer === 'exterior') {
    if (p <= end - fade) return 1;
    if (p >= end) return 0;
    return 1 - easeInOutCubic((p - (end - fade)) / fade);
  }

  if (layer === 'overlay') {
    if (p <= start) return 0;
    if (p >= start + fade) return 1;
    return easeInOutCubic((p - start) / fade);
  }

  if (p <= start || p >= end) return 0;
  if (p < start + fade) return easeInOutCubic((p - start) / fade);
  if (p > end - fade) return 1 - easeInOutCubic((p - (end - fade)) / fade);
  return 1;
}

function evaluateProgress(rawProgress: number) {
  const progress = Number.isFinite(rawProgress)
    ? Math.max(0, Math.min(1, rawProgress))
    : 0;

  const layerWeights = {
    exterior: computeLayerWeight(progress, 'exterior'),
    concourse: computeLayerWeight(progress, 'concourse'),
    gates: computeLayerWeight(progress, 'gates'),
    overlay: computeLayerWeight(progress, 'overlay'),
  };

  let activeLayer: LayerKey = 'exterior';
  let top = -1;
  for (const key of LAYER_ORDER) {
    if (layerWeights[key] > top) {
      top = layerWeights[key];
      activeLayer = key;
    }
  }

  return { progress, activeLayer, layerWeights };
}

export interface ScrollRigState {
  progress: number;
  activeLayer: LayerKey;
  layerWeights: Record<LayerKey, number>;
  setProgress: (progress: number) => void;
  setScroll: (scrollY: number, maxScroll: number) => void;
  jumpToLayer: (layer: LayerKey) => void;
  resetRig: () => void;
}

const INITIAL = evaluateProgress(0);

export const useScrollRig = create<ScrollRigState>((set) => ({
  progress: INITIAL.progress,
  activeLayer: INITIAL.activeLayer,
  layerWeights: INITIAL.layerWeights,

  setProgress: (progress) => set(evaluateProgress(progress)),

  // Guard against division by zero when scrollHeight <= clientHeight
  setScroll: (scrollY, maxScroll) => {
    if (!Number.isFinite(maxScroll) || maxScroll <= 0) {
      set(evaluateProgress(0));
      return;
    }
    set(evaluateProgress(scrollY / maxScroll));
  },

  jumpToLayer: (layer) => {
    const meta = LAYER_META[layer];
    if (!meta) return;
    set(evaluateProgress(meta.targetProgress));
  },

  resetRig: () => set(evaluateProgress(0)),
}));
