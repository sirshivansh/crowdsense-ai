import { create } from 'zustand';

export type ThemeMode = 'dark' | 'light';
export type DashboardTab =
  | 'dashboard'
  | 'twin'
  | 'analytics'
  | 'alerts'
  | 'predictions'
  | 'facilities'
  | 'settings';

export interface LayerVisibility {
  exterior: boolean;   // L0
  bowl: boolean;       // L1
  concourse: boolean;  // L2
  gates: boolean;      // L3
  overlay: boolean;    // L4
}

export interface SceneMeta {
  index: number;
  id: string;
  code: string;
  title: string;
  shortLabel: string;
  range: [number, number];
}

export const SCENES: readonly SceneMeta[] = Object.freeze([
  { index: 0, id: 'scene-hero', code: '01', title: 'The Stadium Reveal', shortLabel: 'Hero', range: [0, 0.12] },
  { index: 1, id: 'scene-approach', code: '02', title: 'Exterior to Bowl', shortLabel: 'Bowl', range: [0.12, 0.25] },
  { index: 2, id: 'scene-crowd', code: '03', title: 'Crowd Intelligence', shortLabel: 'Crowd', range: [0.25, 0.40] },
  { index: 3, id: 'scene-concourse', code: '04', title: 'Concourse & Facilities', shortLabel: 'Concourse', range: [0.40, 0.55] },
  { index: 4, id: 'scene-gates', code: '05', title: 'Entry Gates & Flow', shortLabel: 'Gates', range: [0.55, 0.68] },
  { index: 5, id: 'scene-emergency', code: '06', title: 'AI Prediction & Emergency', shortLabel: 'AI & Evac', range: [0.68, 0.85] },
  { index: 6, id: 'scene-dashboard', code: '07', title: 'Operations Command Center', shortLabel: 'Command', range: [0.85, 1.0] },
]);

export function resolveSceneIndex(progress: number): number {
  const p = Math.max(0, Math.min(1, progress));
  for (let i = SCENES.length - 1; i >= 0; i--) {
    if (p >= SCENES[i].range[0]) return i;
  }
  return 0;
}

function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = window.localStorage.getItem('crowdsense-theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore storage access errors
  }
  return 'dark';
}

export function applyThemeToDom(theme: ThemeMode) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.setAttribute('data-theme', theme);
}

interface ScrollStoreState {
  scrollProgress: number;
  activeScene: number;
  theme: ThemeMode;
  explodeOverride: number | null;
  layers: LayerVisibility;
  freeOrbit: boolean;
  dockExpanded: boolean;
  chatOpen: boolean;
  activeDashTab: DashboardTab;
  reducedMotion: boolean;
  webglError: string | null;

  setScrollProgress: (p: number) => void;
  setActiveScene: (index: number) => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setExplodeOverride: (val: number | null) => void;
  toggleLayer: (key: keyof LayerVisibility) => void;
  resetLayers: () => void;
  setFreeOrbit: (enabled: boolean) => void;
  setDockExpanded: (expanded: boolean) => void;
  setChatOpen: (open: boolean) => void;
  setActiveDashTab: (tab: DashboardTab) => void;
  setReducedMotion: (rm: boolean) => void;
  setWebglError: (err: string | null) => void;
  scrollToScene: (sceneIndex: number) => void;
}

const DEFAULT_LAYERS: LayerVisibility = {
  exterior: true,
  bowl: true,
  concourse: true,
  gates: true,
  overlay: true,
};

export const useScrollStore = create<ScrollStoreState>((set, get) => ({
  scrollProgress: 0,
  activeScene: 0,
  theme: getInitialTheme(),
  explodeOverride: null,
  layers: { ...DEFAULT_LAYERS },
  freeOrbit: false,
  dockExpanded: false,
  chatOpen: false,
  activeDashTab: 'dashboard',
  reducedMotion: false,
  webglError: null,

  setScrollProgress: (p: number) => {
    const clamped = Math.max(0, Math.min(1, p));
    set({ scrollProgress: clamped });
  },

  setActiveScene: (index: number) => {
    const clamped = Math.max(0, Math.min(SCENES.length - 1, index));
    if (get().activeScene !== clamped) set({ activeScene: clamped });
  },

  setTheme: (theme: ThemeMode) => {
    try {
      window.localStorage.setItem('crowdsense-theme', theme);
    } catch {
      // ignore
    }
    applyThemeToDom(theme);
    set({ theme });
  },

  toggleTheme: () => {
    const next: ThemeMode = get().theme === 'dark' ? 'light' : 'dark';
    get().setTheme(next);
  },

  setExplodeOverride: (val) => set({ explodeOverride: val }),

  toggleLayer: (key) =>
    set((state) => ({
      layers: { ...state.layers, [key]: !state.layers[key] },
    })),

  resetLayers: () => set({ layers: { ...DEFAULT_LAYERS }, explodeOverride: null }),

  setFreeOrbit: (enabled) => set({ freeOrbit: enabled }),

  setDockExpanded: (expanded) => set({ dockExpanded: expanded }),

  setChatOpen: (open) => set({ chatOpen: open }),

  setActiveDashTab: (tab) => set({ activeDashTab: tab }),

  setReducedMotion: (rm) => set({ reducedMotion: rm }),

  setWebglError: (err) => set({ webglError: err }),

  scrollToScene: (sceneIndex: number) => {
    const clampedIdx = Math.max(0, Math.min(SCENES.length - 1, sceneIndex));
    const meta = SCENES[clampedIdx];
    const el = typeof document !== 'undefined' ? document.getElementById(meta.id) : null;
    if (el) {
      el.scrollIntoView({ behavior: get().reducedMotion ? 'auto' : 'smooth', block: 'start' });
    } else if (typeof window !== 'undefined') {
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const targetProgress = meta.index === 0 ? 0 : meta.range[0] + 0.01;
      window.scrollTo({
        top: targetProgress * maxScroll,
        behavior: get().reducedMotion ? 'auto' : 'smooth',
      });
    }
  },
}));
